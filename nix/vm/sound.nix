# A speaker and a microphone for a guest that has no sound card. The room at
# the microphone holds a tone, and `fake-music` plays another on the speaker,
# as an app does. `domicile_fakes.Sound` (tests/vm/lib) tells them apart in a
# recording.
{ lib, pkgs, ... }:
let
  tones = pkgs.writeShellApplication {
    name = "tones";
    runtimeInputs = [
      pkgs.ffmpeg-headless
      pkgs.pipewire
      pkgs.python3
    ];
    text = ''exec python3 ${../../tests/vm/fakes/tones.py} "$@"'';
  };
  adapter = args: {
    factory = "adapter";
    args = {
      "audio.position" = "FL,FR";
      # Before the stand-in that WirePlumber makes for a desk with no sink.
      "priority.session" = 2000;
    }
    // args;
  };
in
{
  environment.systemPackages = [ tones ];
  services.pipewire.extraConfig.pipewire."90-fake-sound" = {
    "context.spa-libs"."audiotestsrc" = "audiotestsrc/libspa-audiotestsrc";
    "context.objects" = [
      (adapter {
        "factory.name" = "support.null-audio-sink";
        "node.name" = "fake-speaker";
        "node.description" = "Speaker";
        "media.class" = "Audio/Sink";
        "monitor.channel-volumes" = true;
      })
      # A sine of 440 Hz. Not a player into a null source: Domicile takes the
      # sound of every player for the desktop's own.
      (adapter {
        "factory.name" = "audiotestsrc";
        "node.name" = "fake-microphone";
        "node.description" = "Microphone";
        "media.class" = "Audio/Source";
      })
    ];
  };
  systemd.user.services.fake-music = {
    description = "Music on the fake speaker";
    serviceConfig.ExecStart = "${lib.getExe tones} play fake-speaker 1000";
  };
}
