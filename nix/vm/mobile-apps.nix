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
  /**
    The origin of the app module that `app` names `name`: Domicile makes it of
    the SHA-256 of the app's root in alice's state directory.
  */
  originOf =
    name:
    "domicile://app-"
    + builtins.substring 0 32 (
      builtins.hashString "sha256" "/home/alice/.local/state/domicile/app-roots/${name}"
    );
in
{
  # As on the phone, NFC has the camera with no prompt. Camera asks.
  testDesk.settings.shell_options.allow = [ "${originOf "nfc"} camera" ];
  environment.systemPackages = [
    (app "camera" "Camera")
    (app "phone" "Phone")
    (app "messages" "Messages")
    (app "nfc" "NFC")
  ];
}
