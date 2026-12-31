# The phone's own apps, installed as on the phone: each an app module in a
# directory of its own, with a desktop entry that opens it.
{ mobile }:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  app =
    name: label:
    pkgs.runCommand "domicile-${name}" { } ''
      install -Dm644 ${mobile}/mobile/apps/${name}/dist/${name}.js $out/share/domicile-${name}/${name}.js
      install -Dm644 /dev/stdin $out/share/applications/domicile-${name}.desktop <<EOF
      [Desktop Entry]
      Type=Application
      Name=${label}
      Exec=${lib.getExe' config.programs.domicile.package "domicile"} open --app --name ${name} $out/share/domicile-${name}/${name}.js
      EOF
    '';
in
{
  environment.systemPackages = [
    (app "phone" "Phone")
    (app "messages" "Messages")
    (app "nfc" "NFC")
  ];
}
