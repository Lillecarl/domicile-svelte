# The tasks that write the working tree: `pynix task NAME [ARGS]`. Each acts
# on the whole repository from any directory in it, with the tools bun.lock
# pins (prettier and its Svelte plugin among them).
{
  lib,
  bun,
  fetchurl,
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

  # Held-out sentences the keyboard is scored on: Universal Dependencies 2.15
  # test sets (CC BY-SA 4.0). Fetched for the evaluation only; never bundled.
  testSentences =
    lib.mapAttrsToList
      (
        repo:
        { file, hash }:
        fetchurl {
          url = "https://raw.githubusercontent.com/UniversalDependencies/${repo}/r2.15/${file}";
          inherit hash;
        }
      )
      {
        UD_Swedish-Talbanken = {
          file = "sv_talbanken-ud-test.conllu";
          hash = "sha256-Vk/C2+4bUuF1IwIfO7iMMlubOEW7+mVwW9WRGao+OYE=";
        };
        UD_English-EWT = {
          file = "en_ewt-ud-test.conllu";
          hash = "sha256-BhLkWRQ1nks20YfvK/6vZvyJMyEJJb6YXF+/ap4xEDY=";
        };
      };
  # The word lists the phone completes from (croshome hosts/fp4/pkgs/next-words),
  # Swedish then English: the order of the next-word tables `--next` gets.
  # A list, not an attrset, which would sort them by name.
  wordLists =
    map
      (
        { language, hash }:
        fetchurl {
          url = "https://raw.githubusercontent.com/hermitdave/FrequencyWords/525f9b560de45753a5ea01069454e72e9aa541c6/content/2018/${language}/${language}_50k.txt";
          inherit hash;
        }
      )
      [
        {
          language = "sv";
          hash = "sha256-Vm0GFKVPPCQ7ykCXybuCTUYnWr/zFYIVfnPBZrcIlQA=";
        }
        {
          language = "en";
          hash = "sha256-U1H/QFsRJu9VV5HdTZeYpI4+mlAan8SBqdqVd1LPtFg=";
        }
      ];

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
  eval-keyboard =
    task "eval-keyboard"
      "Score the keyboard's suggestions on held-out sentences; --next TABLE (repeated) adds next-word tables"
      ''
        exec bun scripts/keyboard-eval.ts ${
          lib.concatMapStringsSep " " (list: "--words ${list}") wordLists
        } --typos scripts/keyboard-typos.tsv "$@" ${lib.escapeShellArgs testSentences}
      '';
  bump-svelte = task "bump-svelte" "Move Svelte and its tooling to their latest releases" ''
    bun update --latest --recursive ${lib.escapeShellArgs sveltePackages}
    bun outdated
  '';
}
