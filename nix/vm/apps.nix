# Native apps for a desk to open. Notes writes each line it gets to
# ~/notes, so a test reads what the keyboard typed; Clock only shows; Taps
# writes each touch to ~/taps, as xterm's mouse reports in pixels (mode 1016);
# Busy draws as often as the desk lets it, and logs its Wayland calls to
# ~/busy.log, so a test counts its frames; Droid has the name and the window
# of a Waydroid app, and adds a line to ~/droid.starts each time it starts.
{ lib, pkgs, ... }:
let
  terminalApp =
    name: command:
    pkgs.makeDesktopItem {
      name = "test-${lib.toLower name}";
      desktopName = name;
      exec = "${lib.getExe pkgs.foot} --app-id test-${lib.toLower name} --title ${name} --override locked-title=yes ${command}";
    };

  taps = pkgs.writeShellScript "taps" ''
    stty raw -echo
    printf '\e[?1000h\e[?1016h'
    exec cat > /home/alice/taps
  '';

  count = pkgs.writeShellScript "count" ''
    i=0
    while :; do
      i=$((i + 1))
      printf '\r%s' "$i"
      sleep 0.01
    done
  '';

  busy = pkgs.makeDesktopItem {
    name = "test-busy";
    desktopName = "Busy";
    exec = "${pkgs.writeShellScript "busy" ''
      export WAYLAND_DEBUG=client
      exec ${lib.getExe pkgs.foot} --app-id test-busy --title Busy --override locked-title=yes ${count} 2> /home/alice/busy.log
    ''}";
  };

  droid = pkgs.makeDesktopItem {
    name = "waydroid.test.droid";
    desktopName = "Droid";
    exec = "${pkgs.writeShellScript "droid" ''
      echo started >> /home/alice/droid.starts
      exec ${lib.getExe pkgs.foot} --app-id waydroid.test.droid --title Droid --override locked-title=yes ${pkgs.coreutils}/bin/sleep infinity
    ''}";
  };
in
{
  environment.systemPackages = [
    (terminalApp "Notes" "${pkgs.coreutils}/bin/tee /home/alice/notes")
    (terminalApp "Clock" "${pkgs.coreutils}/bin/sleep infinity")
    (terminalApp "Taps" "${taps}")
    busy
    droid
  ];
}
