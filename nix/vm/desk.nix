# A vivarium guest whose screen shows a Domicile desk: greetd starts it as
# alice with the shell under test. Phone or desktop is a matter of the
# guest's `vivarium.display` and `testDesk.settings`, not of this module.
#
# Phases drive it with `domicile_desk` (tests/vm/lib).
{ domicile }:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.testDesk;
  json = pkgs.formats.json { };
  domicileExe = lib.getExe' config.programs.domicile.package "domicile";

  axe = pkgs.fetchzip {
    url = "https://registry.npmjs.org/axe-core/-/axe-core-4.14.1.tgz";
    hash = "sha256-tQAUrNS7wjTaawUcHiSxFmRl7GkJ9vr2740iiTtdIBk=";
  };

  # The desk's own picture of its screens, as root: QEMU reads no frame that
  # the host's GPU drew.
  takeScreen = pkgs.writeShellApplication {
    name = "take-screen";
    runtimeInputs = [
      pkgs.imagemagick
      pkgs.util-linux
    ];
    text = ''
      work=$(mktemp -d)
      trap 'rm -rf "$work"' EXIT
      chown alice "$work"
      runuser -u alice -- env XDG_RUNTIME_DIR=/run/user/1000 ${domicileExe} screenshot "$work/screen.png"
      magick "$work/screen.png" -alpha off -depth 8 "ppm:$1"
    '';
  };
in
{
  imports = [
    (import "${domicile.source}/distro/nix/nixos.nix" { domicilePackages.domicile = domicile.package; })
  ];

  options.testDesk = {
    shell = lib.mkOption {
      type = lib.types.path;
      description = "The shell's bundle, such as `mobile/shell/dist/shell.js`.";
    };
    scale = lib.mkOption {
      type = lib.types.number;
      default = 1;
      description = "Screen pixels per CSS pixel.";
    };
    settings = lib.mkOption {
      inherit (json) type;
      default = { };
      description = "Domicile's config, as `domicile.json` takes it.";
    };
  };

  config = {
    vivarium = {
      backend = "qemu";
      display = {
        enable = true;
        capture = lib.mkIf config.vivarium.display.gpu [ (lib.getExe takeScreen) ];
      };
      memory = lib.mkDefault "4096M";
      cpus = lib.mkDefault 4;
    };

    testDesk.settings = {
      # `domicile debug-pipe`, the whole DevTools Protocol, for a script in the guest.
      agents.debugging = lib.mkDefault true;
      output.profiles = lib.mkDefault [
        {
          name = "vm";
          displays = [
            {
              display = "Virtual-1";
              inherit (cfg) scale;
            }
          ];
        }
      ];
    };

    users.users.alice = {
      isNormalUser = true;
      uid = 1000;
      extraGroups = [ "domicile" ];
    };

    programs.domicile = {
      enable = true;
      miracast = false;
    };
    environment.etc."domicile/vm.json".source = json.generate "domicile-vm.json" cfg.settings;
    # For `Desk.accessible`, which runs it in the shell's page.
    environment.etc."axe.min.js".source = "${axe}/axe.min.js";
    services.greetd = {
      enable = true;
      settings.default_session = {
        user = "alice";
        # Nobody sits at this desk to answer the dialog an agent opens.
        # In the journal, which a run keeps: greetd's own terminal keeps nothing of a crash.
        command = "${lib.getExe' pkgs.systemd "systemd-cat"} --identifier=desk ${domicileExe} --agents-full-control ${cfg.shell} --config /etc/domicile/vm.json";
      };
    };
    fonts.enableDefaultPackages = true;
    # The shells' icons.
    fonts.packages = [ pkgs.nerd-fonts.hack ];
  };
}
