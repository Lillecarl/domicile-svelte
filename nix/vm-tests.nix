# VM tests of the shells on vivarium, nixidae's runner. Not in `checks`: they
# need Domicile's engine, a Chromium build of hours where no cache holds it.
#
#   pynix build --file . --attr vmTests.phone            # the verdict
#   vivarium up vmTests.phone --name phone               # a phone to work with
#
# DOMICILE_SVELTE_VIVARIUM, under impure evaluation, names a nixidae checkout
# to use instead of the locked one.
{
  pkgs,
  inputs,
  mobile,
  domicile ? {
    source = inputs.domicile;
    package =
      (import "${inputs.domicile}/nix/native.nix" {
        inherit (pkgs.stdenv.hostPlatform) system;
        inherit (inputs.domicile) rev;
        cached = true;
      }).domicile;
  },
}:
let
  elsewhere = builtins.getEnv "DOMICILE_SVELTE_VIVARIUM";
  vivarium = import (
    if elsewhere != "" then /. + elsewhere + "/vivarium" else "${inputs.nixidae}/vivarium"
  ) { inherit pkgs; };

  desk = import ./vm/desk.nix { inherit domicile; };
  # What a phase imports: `from domicile_desk import Desk`.
  pythonPath = [ ../tests/vm/lib ];
in
{
  /**
    The guest module and the phases' Python, for a test in another
    repository.
  */
  lib = { inherit desk pythonPath; };

  phone = vivarium.lib.mkTest {
    name = "domicile-svelte-phone";
    inherit pythonPath;
    phases.phone = {
      script = ../tests/vm/phone.py;
      after = [ "boot" ];
    };
    nodes.phone = {
      imports = [
        desk
        ./vm/apps.nix
      ];
      # The Fairphone 4's panel, at the scale its desk runs at.
      vivarium.display = {
        width = 1080;
        height = 2340;
        ppi = 410;
        touch = true;
      };
      testDesk = {
        shell = "${mobile}/mobile/shell/dist/shell.js";
        scale = 2.5;
        settings.shell_options = {
          insetsAtScale = 2.5;
          keyboardLanguage = "swedish";
          # The longest it takes: an agent looks at the screen for longer than 30 s.
          screenOffAfterSeconds = 590;
          dimAfterSeconds = 0;
        };
      };
    };
  };
}
