# The bundles `bun run build:<target>` writes. `$out` holds each
# workspace's `dist/` at its path in the repository, e.g.
# `mobile/shell/dist/shell.js`.
{
  stdenvNoCC,
  bun,
  workspace,
  target,
}:
stdenvNoCC.mkDerivation {
  pname = "domicile-svelte-${target}";
  version = "0.0.0";
  src = workspace.source;
  nativeBuildInputs = [
    bun
    workspace.bunAsNode
  ];
  configurePhase = workspace.configure;
  buildPhase = ''
    runHook preBuild
    bun run build:${target}
    runHook postBuild
  '';
  installPhase = ''
    runHook preInstall
    find . -path ./node_modules -prune -o -type d -name node_modules -prune -o \
      -type d -name dist -prune -print |
      while IFS= read -r dist; do
        mkdir -p "$out/$(dirname "$dist")"
        cp -a "$dist" "$out/$dist"
      done
    runHook postInstall
  '';
  dontFixup = true;
}
