# The phone's services that a guest has no hardware for, on the guest's own
# buses: python-dbusmock with a template of ../../tests/vm/fakes each. They
# behave as the real ones do, and a phase says what the world does to them
# with `domicile_fakes` (tests/vm/lib).
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.testDesk.fakes;
  python = pkgs.python3.withPackages (ps: [
    ps.python-dbusmock
    ps.pygobject3
  ]);
  fakes = {
    bluez = "org.bluez";
    emrtd = "dev.lillecarl.plugd.Emrtd";
    imsd = "net.catcrafts.IMS1";
    modem = "org.freedesktop.ModemManager1";
    network = "org.freedesktop.NetworkManager";
    nfc = "dev.lillecarl.plugd.Nfc";
    power = "dev.lillecarl.plugd.Power";
    wireguard = "dev.lillecarl.plugd.Wireguard";
  };
  # On the session's bus, which asks for no policy.
  sessionFakes = {
    callaudio = "org.mobian_project.CallAudio";
    feedback = "org.sigxcpu.Feedback";
  };
  service = template: name: {
    description = "Fake ${name}";
    serviceConfig = {
      Type = "dbus";
      BusName = name;
      ExecStart = "${lib.getExe python} ${../../tests/vm/fakes}/serve.py --template ${../../tests/vm/fakes}/${template}.py";
    };
  };
  # The system bus gives a name, and lets others call it, only by policy.
  policy = pkgs.writeTextDir "share/dbus-1/system.d/domicile-fakes.conf" ''
    <!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
      "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
    <busconfig>
      ${lib.concatMapStrings (name: ''
        <policy user="root"><allow own="${name}"/></policy>
        <policy context="default"><allow send_destination="${name}"/></policy>
      '') (lib.attrValues fakes)}
    </busconfig>
  '';
in
{
  options.testDesk.fakes = lib.mkEnableOption "the phone's services, faked on the guest's buses";

  config = lib.mkIf cfg {
    services.dbus.packages = [ policy ];
    # Where the shell asks whether a captive portal holds the network, and the portal.
    networking.hosts."127.0.0.1" = [
      "www.gstatic.com"
      "portal.test"
    ];
    systemd.services =
      lib.mapAttrs' (
        template: name:
        lib.nameValuePair "fake-${template}" (
          service template name
          // {
            # Not every phone has imsd: `domicile_fakes.Ims` starts it.
            wantedBy = lib.optional (template != "imsd") "multi-user.target";
            # The desk finds them there when it starts, as on the phone.
            before = [ "greetd.service" ];
          }
        )
      ) fakes
      // {
        fake-internet = {
          description = "Fake internet, or a captive portal before it";
          wantedBy = [ "multi-user.target" ];
          serviceConfig = {
            RuntimeDirectory = "fake-internet";
            ExecStartPre = "${pkgs.coreutils}/bin/touch /run/fake-internet/open";
            ExecStart = "${lib.getExe python} ${../../tests/vm/fakes}/internet.py /run/fake-internet/open";
          };
        };
      };
    systemd.user.services = lib.mapAttrs' (
      template: name:
      lib.nameValuePair "fake-${template}" (service template name // { wantedBy = [ "default.target" ]; })
    ) sessionFakes;
  };
}
