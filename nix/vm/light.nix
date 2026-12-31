# A service on the system bus, as a user of its own, and a lock screen that
# calls it over and over.
{ pkgs, lib, ... }:
let
  python = pkgs.python3.withPackages (ps: [
    ps.dbus-python
    ps.pygobject3
  ]);
in
{
  testDesk.shell = "${../../tests/vm/lock-rules/shell.js}";
  vivarium.display = {
    width = 1280;
    height = 800;
  };
  users.users = {
    alice.password = "opensesame";
    # Not named in the rules' `users`.
    bob.isNormalUser = true;
    light = {
      isSystemUser = true;
      group = "light";
    };
  };
  users.groups.light = { };
  services.dbus.packages = [
    (pkgs.writeTextDir "share/dbus-1/system.d/light.conf" ''
      <!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
        "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
      <busconfig>
        <policy user="light"><allow own="net.example.Light"/></policy>
        <policy context="default"><allow send_destination="net.example.Light"/></policy>
      </busconfig>
    '')
  ];
  systemd.services.light = {
    wantedBy = [ "multi-user.target" ];
    before = [ "greetd.service" ];
    serviceConfig = {
      Type = "dbus";
      BusName = "net.example.Light";
      User = "light";
      RuntimeDirectory = "light";
      ExecStart = "${lib.getExe python} ${../../tests/vm/fakes/light.py}";
    };
  };
}
