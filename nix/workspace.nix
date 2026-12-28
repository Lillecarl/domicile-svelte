# The bun workspace, for derivations that build it: its modules, installed
# from tarballs Nix fetched because a build has no network, the source, and
# `configure`, which puts the modules in place.
#
# Copied from domicile's distro/nix/workspace.nix at 35f84867. Changes: takes
# `root`, reads local tarballs (the forked SDK) from the source, adds `source`,
# drops the shell-builder and turbo parts.
{
  lib,
  stdenvNoCC,
  runCommand,
  linkFarm,
  fetchurl,
  bun,
  darkhttpd,
  root,
}:
let
  lockText = builtins.readFile (root + "/bun.lock");

  # The directories the root `package.json`'s `workspaces` globs name that
  # hold a package. A `*` stands for one directory, as in bun.
  workspaceDirs =
    let
      expand =
        dir: segments:
        if segments == [ ] then
          [ dir ]
        else
          let
            segment = builtins.head segments;
            rest = builtins.tail segments;
            children = builtins.attrNames (
              lib.filterAttrs (_: type: type == "directory") (builtins.readDir dir)
            );
          in
          if segment == "*" then
            lib.concatMap (child: expand (dir + "/${child}") rest) children
          else if builtins.pathExists (dir + "/${segment}") then
            expand (dir + "/${segment}") rest
          else
            [ ];
    in
    builtins.filter (dir: builtins.pathExists (dir + "/package.json")) (
      lib.concatMap (glob: expand root (lib.splitString "/" glob))
        (builtins.fromJSON (builtins.readFile (root + "/package.json"))).workspaces
    );

  # Each package is one line, `"path": ["name@version", "registry", {info},
  # "integrity"],`, with trailing commas that `fromJSON` refuses.
  entries =
    let
      section = lib.last (lib.splitString "\n  \"packages\": {\n" lockText);
      parse =
        line:
        builtins.fromJSON "{${
          lib.removeSuffix "," (builtins.replaceStrings [ ", ]" ", }" ] [ " ]" " }" ] line)
        }}";
    in
    lib.concatMap (line: lib.attrValues (parse line)) (
      lib.filter (lib.hasPrefix "    \"") (lib.splitString "\n" section)
    );

  # A workspace package's entry is only its name and path.
  isFetched = entry: lib.length entry > 1;
  fromRegistry = entry: builtins.isString (lib.elemAt entry 1);
  # A local tarball's entry is `["name@path.tgz", {info}, "integrity"]`; bun
  # reads the file from the source, and checks it against the integrity.
  localTarball =
    entry:
    let
      parts = builtins.match "(.+)@([^@]+\\.tgz)" (lib.head entry);
    in
    if parts != null && builtins.pathExists (root + "/${lib.last parts}") then
      lib.last parts
    else
      throw "bun.lock entry ${lib.head entry} is neither from npm's registry nor a tarball in the source";

  # The manifests, lockfile and local tarballs: all `bun install` reads, so
  # editing source does not refetch the modules.
  manifests = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions (
      [
        (root + "/package.json")
        (root + "/bun.lock")
      ]
      ++ map (path: root + "/${path}") (
        map localTarball (lib.filter (e: !fromRegistry e) (lib.filter isFetched entries))
      )
      ++ map (dir: dir + "/package.json") workspaceDirs
    );
  };

  # The tarball of each npm package in `bun.lock`, laid out as npm's registry
  # serves them. Nix checks each against the lockfile's own integrity hash, so
  # there is no other hash to update when the lockfile changes.
  tarballs =
    let
      # bun skips a package for another platform.
      runsHere =
        entry:
        let
          info = lib.elemAt entry 2;
          inherit (stdenvNoCC.hostPlatform.node) arch platform;
        in
        lib.elem platform (lib.toList (info.os or platform))
        && lib.elem arch (lib.toList (info.cpu or arch));

      tarball =
        entry:
        let
          spec = lib.head entry;
          parts = builtins.match "(.+)@([^@]+)" spec;
          name = lib.head parts;
          path = "${name}/-/${baseNameOf name}-${lib.last parts}.tgz";
        in
        if lib.elemAt entry 1 != "" then
          throw "bun.lock takes ${spec} from a registry other than npm's, which nix/workspace.nix can't fetch"
        else
          lib.nameValuePair path (fetchurl {
            url = "https://registry.npmjs.org/${path}";
            hash = lib.last entry;
          });
    in
    linkFarm "domicile-svelte-npm-tarballs" (
      lib.listToAttrs (
        map tarball (lib.filter runsHere (lib.filter fromRegistry (lib.filter isFetched entries)))
      )
    );

  # Points `bun install` at `tarballs`, served on the build's own loopback.
  serveTarballs = ''
    ${lib.getExe darkhttpd} ${tarballs} --addr 127.0.0.1 --port 4873 --daemon
    export BUN_CONFIG_REGISTRY=http://127.0.0.1:4873/
  '';
in
rec {
  inherit tarballs;

  # bun named `node`, so the tools whose scripts start `#!/usr/bin/env node`
  # (vite, svelte-check, eslint) run on bun. `patchShebangs` points them here.
  bunAsNode = runCommand "bun-as-node" { } ''
    mkdir -p "$out/bin"
    ln -s ${lib.getExe bun} "$out/bin/node"
  '';

  # What `bun install` installs. Install scripts are skipped so the result is
  # reproducible.
  nodeModules = stdenvNoCC.mkDerivation {
    pname = "domicile-svelte-node-modules";
    version = "0.0.0";
    src = manifests;
    nativeBuildInputs = [ bun ];
    dontConfigure = true;
    buildPhase = ''
      runHook preBuild
      export HOME="$TMPDIR"
      ${serveTarballs}
      bun install --frozen-lockfile --ignore-scripts --no-progress
      runHook postBuild
    '';
    # Copy every `node_modules`, root and per package, at its original depth:
    # the relative symlinks inside resolve only at the same depth.
    installPhase = ''
      runHook preInstall
      rm -rf node_modules/.cache
      # `bun install` sometimes links an extra `.bin` entry inside its
      # internal store (domicile measured about one run in six). Nothing uses
      # those directories, so drop them to keep the output reproducible.
      if [ -d node_modules/.bun ]; then
        find node_modules/.bun -mindepth 3 -maxdepth 3 \
          -type d -path '*/node_modules/.bin' -exec rm -rf {} +
      fi
      mkdir -p "$out"
      cp -a node_modules "$out/node_modules"
      find . -path ./node_modules -prune -o -type d -name node_modules -prune -print |
        while IFS= read -r tree; do
          mkdir -p "$out/$(dirname "$tree")"
          cp -a "$tree" "$out/$tree"
        done
      runHook postInstall
    '';
    dontFixup = true;
  };

  # The tree checks and bundles build from. Path-based, not gitTracked: it
  # works without `.git` (a flake input), and sees files jj has not put in
  # the git index. Local secrets and editor files stay out of the store.
  source = lib.cleanSourceWith {
    name = "domicile-svelte-source";
    src = root;
    filter =
      path: _type:
      let
        name = baseNameOf path;
        atRoot = dirOf path == toString root;
      in
      !(
        lib.elem name [
          "node_modules"
          "dist"
          ".git"
          ".jj"
          ".direnv"
          ".ruff_cache"
          "__pycache__"
          # Written by Claude Code on a permission grant; not the project's.
          "settings.local.json"
        ]
        || lib.hasPrefix ".env" name
        || lib.hasSuffix ".swp" name
        || (atRoot && (name == "result" || lib.hasPrefix "result-" name))
      );
  };

  # Puts `nodeModules` in place in a copy of `source`, as `bun install` would:
  # writable modules and patched shebangs. The `configurePhase` of a
  # derivation that builds the workspace; it needs `bunAsNode` among its
  # `nativeBuildInputs`.
  configure = ''
    runHook preConfigure
    cp -a "${nodeModules}/node_modules" node_modules
    mapfile -t trees < <(cd "${nodeModules}" &&
      find . -path ./node_modules -prune -o -type d -name node_modules -prune -print)
    for tree in "''${trees[@]}"; do
      cp -a "${nodeModules}/$tree" "$tree"
    done
    chmod -R u+w node_modules "''${trees[@]}"
    # The sandbox has no `/usr/bin/env`, so `#!/usr/bin/env node` shims fail
    # with `bad interpreter`. Point them at `bunAsNode`.
    patchShebangs node_modules "''${trees[@]}"
    export HOME="$TMPDIR"
    runHook postConfigure
  '';
}
