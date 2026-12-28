# The tasks that write the working tree: `pynix task NAME [ARGS]`. Each acts
# on the whole repository from any directory in it, with the tools bun.lock
# pins (prettier and its Svelte plugin among them).
{
  lib,
  bun,
  git,
  gnutar,
  nixfmt,
  python3,
  writeShellApplication,
}:
let
  task =
    name: description: text:
    writeShellApplication {
      name = "domicile-svelte-${name}";
      runtimeInputs = [
        bun
        git
        gnutar
        nixfmt
      ];
      text = ''
        cd "$(git rev-parse --show-toplevel)"
        bun install --frozen-lockfile --silent
        ${text}
      '';
      meta.description = description;
    };

  # What `bump-svelte` moves to its latest release.
  sveltePackages = [
    "svelte"
    "svelte-check"
    "@sveltejs/vite-plugin-svelte"
    "prettier-plugin-svelte"
    "eslint-plugin-svelte"
    "vite"
  ];
in
{
  fmt = task "fmt" "Format the tree: prettier, then nixfmt" ''
    bun x prettier --write --log-level warn .
    git ls-files --cached --others --exclude-standard -z '*.nix' | xargs -0 nixfmt
  '';
  lint =
    task "lint" "ESLint the tree; arguments pass through, e.g. --fix"
      ''exec bun x eslint . "$@"'';
  check = task "check" "Prettier, ESLint and svelte-check in the tree" "exec bun run check";
  test =
    task "test" "Run the unit tests in the tree; arguments pass to bun test"
      ''exec bun test "$@"'';
  build = task "build" "Build the desktop and mobile bundles into each dist/" "exec bun run build";
  sdk =
    task "sdk" "Rebuild .fork-sdk/sdk.tgz from the domicile checkout at REF (default octopus)"
      ''exec ${lib.getExe python3} ${./sdk.py} "$@"'';
  bump-svelte = task "bump-svelte" "Move Svelte and its tooling to their latest releases" ''
    bun update --latest --recursive ${lib.escapeShellArgs sveltePackages}
    bun outdated
  '';
}
