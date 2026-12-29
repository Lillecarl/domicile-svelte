# Offline checks over the source, one derivation each, so a failure names
# its tool.
{
  stdenvNoCC,
  bun,
  nixfmt,
  workspace,
  desktop,
  mobile,
}:
let
  check =
    name: command:
    stdenvNoCC.mkDerivation {
      name = "domicile-svelte-check-${name}";
      src = workspace.source;
      nativeBuildInputs = [
        bun
        workspace.bunAsNode
      ];
      configurePhase = workspace.configure;
      buildPhase = ''
        runHook preBuild
        ${command}
        runHook postBuild
      '';
      installPhase = "touch $out";
      dontFixup = true;
    };
in
{
  inherit desktop mobile;
  inherit (workspace) nodeModules;
  test = check "test" "bun run test";
  # bun elides --filter output to 10 lines per package even in a build, whatever its help says.
  types = check "types" "bun run --elide-lines=0 --filter '*' check";
  lint = check "lint" "bun x eslint .";
  format = check "format" "bun x prettier --check --log-level warn .";
  nix-format = stdenvNoCC.mkDerivation {
    name = "domicile-svelte-check-nix-format";
    src = workspace.source;
    nativeBuildInputs = [ nixfmt ];
    dontConfigure = true;
    buildPhase = ''
      find . -name '*.nix' -print0 | xargs -0 nixfmt --check
    '';
    installPhase = "touch $out";
    dontFixup = true;
  };
}
