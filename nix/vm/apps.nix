# Two native apps for a desk to open. Notes writes each line it gets to
# ~/notes, so a test reads what the keyboard typed; Clock only shows.
{ lib, pkgs, ... }:
let
  terminalApp =
    name: command:
    pkgs.makeDesktopItem {
      name = "test-${lib.toLower name}";
      desktopName = name;
      exec = "${lib.getExe pkgs.foot} --app-id test-${lib.toLower name} --title ${name} --override locked-title=yes ${command}";
    };
in
{
  environment.systemPackages = [
    (terminalApp "Notes" "${pkgs.coreutils}/bin/tee /home/alice/notes")
    (terminalApp "Clock" "${pkgs.coreutils}/bin/sleep infinity")
  ];
}
