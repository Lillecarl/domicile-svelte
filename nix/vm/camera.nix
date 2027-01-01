# Two cameras for a guest that has none, as PipeWire gives the phone's to the
# engine: each shows a picture, and the next one as soon as a phase puts it
# there. `domicile_fakes.Camera` (tests/vm/lib) does.
{
  config,
  lib,
  pkgs,
  utils,
  ...
}:
let
  folder = "/run/fake-camera";
  cameras = {
    back = "Built-in Back Camera";
    front = "Built-in Front Camera";
  };
  # In colour and 4:2:0, as Pillow writes one: another kind of JPEG in its place stops the frames.
  grey = pkgs.runCommand "grey.jpg" { nativeBuildInputs = [ pkgs.imagemagick ]; } ''
    magick -size 1280x960 xc:gray50 -type TrueColor -sampling-factor 4:2:0 jpeg:$out
  '';
  # An app that cannot tell back from front films with the one that came first.
  # gst-launch does not say when its node is there, so this looks until it is.
  listed = pkgs.writers.writePython3 "camera-listed" { flakeIgnore = [ "E501" ]; } ''
    import subprocess
    import sys
    import time

    while sys.argv[1] not in subprocess.run(["${lib.getExe' config.services.pipewire.package "pw-dump"}"], capture_output=True, text=True).stdout:
        time.sleep(0.1)
  '';
  gst = pkgs.gst_all_1;
  # It reads the file again for every frame.
  pipeline =
    place: name:
    lib.splitString " " "multifilesrc location=${folder}/${place}.jpg loop=true caps=image/jpeg,framerate=5/1 ! jpegdec ! videoconvert ! video/x-raw,format=BGRA ! pipewiresink mode=provide"
    ++ [
      # Quoted twice: gst-launch splits at a name's spaces once more.
      ''stream-properties="props,media.class=Video/Source,media.role=Camera,node.name=fake-camera-${place},node.description=(string)\"${name}\""''
    ];
in
{
  # Without it the engine opens /dev/video* by itself.
  environment.sessionVariables.DOMICILE_ENGINE_ARGS = "--enable-features=WebRtcPipeWireCamera";
  # The camera portal. Domicile adds itself as its backend.
  xdg.portal.enable = true;

  systemd.tmpfiles.rules = [
    "d ${folder} 0755 root root"
  ]
  ++ map (place: "C ${folder}/${place}.jpg 0644 root root - ${grey}") (lib.attrNames cameras);

  systemd.user.services = lib.mapAttrs' (
    place: name:
    lib.nameValuePair "fake-camera-${place}" {
      description = "Fake ${name}";
      wantedBy = [ "default.target" ];
      requires = [ "pipewire.service" ];
      after = [
        "pipewire.service"
        "wireplumber.service"
      ]
      ++ lib.optional (place == "front") "fake-camera-back.service";
      environment.GST_PLUGIN_SYSTEM_PATH_1_0 = lib.makeSearchPath "lib/gstreamer-1.0" [
        gst.gstreamer.out
        gst.gst-plugins-base
        gst.gst-plugins-good
        config.services.pipewire.package
      ];
      serviceConfig = {
        ExecStart = utils.escapeSystemdExecArgs (
          [ (lib.getExe' gst.gstreamer.bin "gst-launch-1.0") ] ++ pipeline place name
        );
        ExecStartPost = "${listed} fake-camera-${place}";
        TimeoutStartSec = 30;
        Restart = "on-failure";
      };
    }
  ) cameras;
}
