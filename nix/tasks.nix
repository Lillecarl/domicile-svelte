# The repository's common tasks, one command each. Each runs from the
# checkout it is called in, with the tools bun.lock pins (prettier and
# prettier-plugin-svelte among them), so a task formats and checks exactly
# as `bun run` does.
{
  lib,
  bun,
  git,
  symlinkJoin,
  writeShellApplication,
}:
let
  task =
    name: description: command:
    writeShellApplication {
      name = "ds-${name}";
      runtimeInputs = [
        bun
        git
      ];
      text = ''
        cd "$(git rev-parse --show-toplevel)"
        bun install --frozen-lockfile --silent
        exec ${command} "$@"
      '';
      meta.description = description;
    };

  tasks = {
    format =
      task "format" "Format the tree with prettier and its Svelte plugin"
        "bun x prettier --write .";
    check = task "check" "Check formatting, then type-check every workspace" "bun run check";
    test = task "test" "Run every unit test" "bun test";
    build = task "build" "Build the desktop and mobile bundles" "bun run build";
    build-desktop = task "build-desktop" "Build the desktop shell and greeter" "bun run build:desktop";
    build-mobile = task "build-mobile" "Build the phone shell, greeter and apps" "bun run build:mobile";
  };
in
tasks
// {
  all = symlinkJoin {
    name = "domicile-svelte-tasks";
    paths = lib.attrValues tasks;
  };
}
