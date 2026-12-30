# Three native apps for a desk to open. Notes writes each line it gets to
# ~/notes, so a test reads what the keyboard typed; Clock only shows; Taps
# writes each touch to ~/taps, as xterm's mouse reports in pixels (mode 1016).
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
in
{
  environment.systemPackages = [
    (terminalApp "Notes" "${pkgs.coreutils}/bin/tee /home/alice/notes")
    (terminalApp "Clock" "${pkgs.coreutils}/bin/sleep infinity")
    (terminalApp "Taps" "${taps}")
  ];
}
