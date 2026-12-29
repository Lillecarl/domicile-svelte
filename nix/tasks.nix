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
        # Not --silent: it also hides why the install failed, such as a stale lockfile.
        bun install --frozen-lockfile --no-summary --no-progress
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
    find . -name node_modules -prune -o -name '*.nix' -print0 | xargs -0 nixfmt
  '';
  lint =
    task "lint" "ESLint the whole tree; arguments (e.g. --fix) pass through, paths from the root"
      ''exec bun x eslint . "$@"'';
  check = task "check" "Prettier, ESLint and svelte-check in the tree" "exec bun run check";
  test =
    task "test" "Run the unit tests in the tree; arguments pass to bun test, paths from the root"
      ''exec bun run test "$@"'';
  build = task "build" "Build the desktop and mobile bundles into each dist/" "exec bun run build";
  sdk =
    task "sdk" "Rebuild .fork-sdk/sdk.tgz from the domicile checkout at REF (default octopus)"
      ''exec ${lib.getExe python3} ${./sdk.py} "$@"'';
  bump-svelte = task "bump-svelte" "Move Svelte and its tooling to their latest releases" ''
    bun update --latest --recursive ${lib.escapeShellArgs sveltePackages}
    bun outdated
  '';
}
