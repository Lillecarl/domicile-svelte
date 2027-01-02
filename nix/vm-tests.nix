# VM tests of the shells on vivarium, nixidae's runner. Not in `checks`: they
# need Domicile's engine, a Chromium build of hours where no cache holds it.
#
#   pynix build --file . --attr vmTests.phone            # the verdict
#   vivarium up vmTests.phone --name phone               # a phone to work with
#
# DOMICILE_SVELTE_VIVARIUM, under impure evaluation, names a nixidae checkout
# to use instead of the locked one. DOMICILE_SVELTE_DOMICILE names a Domicile
# checkout, and DOMICILE_SVELTE_DOMICILE_REV a full commit in it, pushed or not.
{
  pkgs,
  inputs,
  desktop,
  mobile,
  domicile ?
    let
      checkout = builtins.getEnv "DOMICILE_SVELTE_DOMICILE";
      source =
        if checkout == "" then
          inputs.domicile
        else
          builtins.fetchTree {
            type = "git";
            url = "file://${checkout}";
            rev = builtins.getEnv "DOMICILE_SVELTE_DOMICILE_REV";
            allRefs = true;
          };
    in
    {
      inherit source;
      package =
        (import "${source}/nix/native.nix" {
          inherit (pkgs.stdenv.hostPlatform) system;
          inherit (source) rev;
        }).domicile;
    },
}:
let
  elsewhere = builtins.getEnv "DOMICILE_SVELTE_VIVARIUM";
  vivarium = import (
    if elsewhere != "" then /. + elsewhere + "/vivarium" else "${inputs.nixidae}/vivarium"
  ) { inherit pkgs; };

  desk = import ./vm/desk.nix { inherit domicile; };
  # What a phase imports: `from domicile_phone import Phone`, `from domicile_desk import Desk`.
  pythonPath = [ ../tests/vm/lib ];
  # To look at pictures of the screen and read them, which `domicile_phone` does.
  pythonPackages = [
    pkgs.python3Packages.pillow
    pkgs.python3Packages.pytesseract
    # A QR code for the camera.
    pkgs.python3Packages.segno
  ];
  # Not in the set below: its own `desktop` is the test.
  desktopShell = "${desktop}/desktop/shell/dist/shell.js";
in
rec {
  /**
    The guest module and the phases' Python, for a test in another
    repository.
  */
  lib = { inherit desk pythonPath pythonPackages; };

  phone = vivarium.lib.mkTest {
    name = "domicile-svelte-phone";
    inherit pythonPath;
    python.packages = pythonPackages;
    phases.phone = {
      script = ../tests/vm/phone.py;
      after = [ "boot" ];
    };
    phases.recents = {
      script = ../tests/vm/recents.py;
      after = [ "phone" ];
    };
    phases.phone_access = {
      script = ../tests/vm/phone_access.py;
      after = [ "recents" ];
    };
    phases.covered = {
      script = ../tests/vm/covered.py;
      after = [ "text_size" ];
    };
    phases.text_size = {
      script = ../tests/vm/text_size.py;
      after = [ "phone_access" ];
    };
    phases.android_open = {
      script = ../tests/vm/android_open.py;
      after = [ "covered" ];
    };
    phases.handover = {
      script = ../tests/vm/handover.py;
      after = [ "android_open" ];
    };
    phases.zoom = {
      script = ../tests/vm/zoom.py;
      after = [ "handover" ];
    };
    phases.rotation = {
      script = ../tests/vm/rotation.py;
      after = [ "zoom" ];
    };
    phases.turned_edges = {
      script = ../tests/vm/turned_edges.py;
      after = [ "rotation" ];
    };
    phases.calls = {
      script = ../tests/vm/calls.py;
      after = [ "turned_edges" ];
    };
    phases.requests = {
      script = ../tests/vm/requests.py;
      after = [ "calls" ];
    };
    phases.copy = {
      script = ../tests/vm/copy.py;
      after = [ "stored_texts" ];
    };
    phases.stored_texts = {
      script = ../tests/vm/stored_texts.py;
      after = [ "requests" ];
    };
    phases.call_screen = {
      script = ../tests/vm/call_screen.py;
      after = [ "copy" ];
    };
    phases.lock = {
      script = ../tests/vm/lock.py;
      after = [ "locked_calls" ];
    };
    phases.locked_calls = {
      script = ../tests/vm/locked_calls.py;
      after = [ "ear" ];
    };
    phases.ear = {
      script = ../tests/vm/ear.py;
      after = [ "call_screen" ];
    };
    phases.ims = {
      script = ../tests/vm/ims.py;
      after = [ "presses" ];
    };
    phases.locked_ims = {
      script = ../tests/vm/locked_ims.py;
      after = [ "ims" ];
    };
    phases.locked_quiet = {
      script = ../tests/vm/locked_quiet.py;
      after = [ "locked_ims" ];
    };
    phases.charger = {
      script = ../tests/vm/charger.py;
      after = [ "locked_quiet" ];
    };
    phases.unreachable = {
      script = ../tests/vm/unreachable.py;
      after = [ "charger" ];
    };
    phases.call_sound = {
      script = ../tests/vm/call_sound.py;
      after = [ "unreachable" ];
    };
    phases.call_switches = {
      script = ../tests/vm/call_switches.py;
      after = [ "call_sound" ];
    };
    phases.second_call = {
      script = ../tests/vm/second_call.py;
      after = [ "call_switches" ];
    };
    phases.locked_delays = {
      script = ../tests/vm/locked_delays.py;
      after = [ "second_call" ];
    };
    phases.restart = {
      script = ../tests/vm/restart.py;
      after = [ "locked_delays" ];
    };
    phases.presses = {
      script = ../tests/vm/presses.py;
      after = [ "recording" ];
    };
    phases.wifi = {
      script = ../tests/vm/wifi.py;
      after = [ "bluetooth" ];
    };
    phases.bluetooth = {
      script = ../tests/vm/bluetooth.py;
      after = [ "nfc" ];
    };
    phases.dark = {
      script = ../tests/vm/dark.py;
      after = [ "lock" ];
    };
    phases.lock_notices = {
      script = ../tests/vm/lock_notices.py;
      after = [ "dark" ];
    };
    phases.nfc = {
      script = ../tests/vm/nfc.py;
      after = [ "lock_notices" ];
    };
    phases.passport = {
      script = ../tests/vm/passport.py;
      after = [ "nfc" ];
    };
    phases.card_photo = {
      script = ../tests/vm/card_photo.py;
      after = [ "passport" ];
    };
    phases.camera = {
      script = ../tests/vm/camera.py;
      after = [ "card_photo" ];
    };
    phases.data = {
      script = ../tests/vm/data.py;
      after = [ "wifi" ];
    };
    phases.sim = {
      script = ../tests/vm/sim.py;
      after = [ "data" ];
    };
    phases.recording = {
      script = ../tests/vm/recording.py;
      after = [ "sim" ];
    };
    nodes.phone = {
      imports = [
        desk
        ./vm/apps.nix
        ./vm/fakes.nix
        ./vm/sound.nix
        ./vm/camera.nix
        ./vm/call-card.nix
        (import ./vm/mobile-apps.nix { inherit mobile; })
      ];
      # As on the phone: the shell acts on the power key.
      services.logind.settings.Login.HandlePowerKey = "ignore";
      # The PIN.
      users.users.alice.password = "1350";
      programs.domicile.lockRules = {
        users = [ "alice" ];
        phone = {
          calls = true;
          callAudio = true;
          sensors = true;
          feedbackApps = [ "org.domicile.Phone" ];
        };
        script = builtins.readFile ../mobile/shell/lock.rules;
      };
      # The Fairphone 4's panel, at the scale its desk runs at.
      vivarium.display = {
        width = 1080;
        height = 2340;
        ppi = 410;
        touch = true;
      };
      vivarium.sensors = {
        accelerometer = true;
        proximity = true;
      };
      testDesk = {
        fakes = true;
        shell = "${mobile}/mobile/shell/dist/shell.js";
        scale = 2.5;
        settings.shell_options = {
          insetsAtScale = 2.5;
          # The camera notch of the same phone.
          notchWidth = 72;
          keyboardLanguage = "swedish";
          pinPad = true;
          pinLength = 4;
          # The longest they take: an agent looks at the screen for longer than 30 s.
          screenOffAfterSeconds = 590;
          lockedScreenOffAfterSeconds = 60;
          dimAfterSeconds = 0;
          # As on the phone: its own Settings is the only one, and power is on the power key.
          omitApps = [
            "domicile-settings.desktop"
            "domicile-logout.desktop"
            "domicile-reboot.desktop"
            "domicile-shutdown.desktop"
          ];
        };
      };
    };
  };

  /**
    `phone` on the host's GPU, for WebGL and what else needs one. By hand
    only: a build sandbox has no GPU. The guest draws in the host's QEMU.
  */
  phone-gpu = phone.extend { modules = [ { nodes.phone.vivarium.display.gpu = true; } ]; };

  /**
    The desktop shell on a 1920x1080 screen, under a mouse and a keyboard.
  */
  desktop = vivarium.lib.mkTest {
    name = "domicile-svelte-desktop";
    inherit pythonPath;
    python.packages = pythonPackages;
    phases.desktop = {
      script = ../tests/vm/desktop.py;
      after = [ "boot" ];
    };
    phases.desktop_dark = {
      script = ../tests/vm/desktop_dark.py;
      after = [ "desktop_text" ];
    };
    # Last: the engine stays on the accessibility bus once it has joined.
    phases.desktop_reader = {
      script = ../tests/vm/desktop_reader.py;
      after = [ "desktop_dark" ];
    };
    phases.desktop_text = {
      script = ../tests/vm/desktop_text.py;
      after = [ "desktop_access" ];
    };
    phases.side_buttons = {
      script = ../tests/vm/side_buttons.py;
      after = [ "desktop" ];
    };
    phases.desktop_access = {
      script = ../tests/vm/desktop_access.py;
      after = [ "desktop_look" ];
    };
    phases.desktop_look = {
      script = ../tests/vm/desktop_look.py;
      after = [ "side_buttons" ];
    };
    nodes.pc = {
      imports = [
        desk
        ./vm/apps.nix
        ./vm/pages.nix
      ];
      users.users.alice.password = "opensesame";
      services.orca.enable = true;
      services.speechd.enable = true;
      # GTK reads the desk's settings through it.
      xdg.portal.enable = true;
      vivarium.display = {
        width = 1920;
        height = 1080;
        mouse = true;
      };
      testDesk = {
        shell = desktopShell;
        # A distance of the relative mouse is then as many pixels.
        settings.input.mouse.accel_profile = "flat";
        # The config file's own token, which the shell publishes with its own.
        settings.shell_options.theme.colors.vm-mark = "from the config file";
        settings.accessibility.screen_reader_keys = true;
      };
    };
  };

  /**
    Domicile's `programs.domicile.lockRules`: a polkit rule lets a locked
    desk make a D-Bus call. On a page of its own, not one of the shells.
  */
  lock-rules = vivarium.lib.mkTest {
    name = "domicile-svelte-lock-rules";
    inherit pythonPath;
    phases.lock_rules = {
      script = ../tests/vm/lock_rules.py;
      after = [ "boot" ];
    };
    phases.lock_without_rules = {
      script = ../tests/vm/lock_without_rules.py;
      after = [ "boot" ];
    };
    nodes.ruled = {
      imports = [
        desk
        ./vm/light.nix
      ];
      programs.domicile.lockRules = {
        users = [ "alice" ];
        script = builtins.readFile ../tests/vm/lock-rules/light.rules;
      };
    };
    nodes.unruled.imports = [
      desk
      ./vm/light.nix
    ];
  };
}
