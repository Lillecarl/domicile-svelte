# The phone's services that a guest has no hardware for, on the guest's system
# bus: python-dbusmock with a template of ../../tests/vm/fakes each. They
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
    modem = "org.freedesktop.ModemManager1";
    network = "org.freedesktop.NetworkManager";
    nfc = "dev.lillecarl.plugd.Nfc";
    power = "dev.lillecarl.plugd.Power";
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
  options.testDesk.fakes = lib.mkEnableOption "the phone's services, faked on the system bus";

  config = lib.mkIf cfg {
    services.dbus.packages = [ policy ];
    systemd.services = lib.mapAttrs' (
      template: name:
      lib.nameValuePair "fake-${template}" {
        description = "Fake ${name}";
        wantedBy = [ "multi-user.target" ];
        # The desk finds them there when it starts, as on the phone.
        before = [ "greetd.service" ];
        serviceConfig = {
          Type = "dbus";
          BusName = name;
          ExecStart = "${lib.getExe python} -m dbusmock --template ${../../tests/vm/fakes + "/${template}.py"}";
        };
      }
    ) fakes;
  };
}
