# A sound card with the profiles of a Fairphone 4's, on ALSA's dummy driver:
# the earpiece and the loudspeaker share one PCM, so UCM lists them as
# conflicting and PipeWire gives each its own profile. The sink and the source
# of ./sound.nix stay the defaults, by their priority. The phone's own UCM
# files: `devices/fairphone-fp4/ucm` in Mobile NixOS.
{ pkgs, ... }:
let
  output = name: other: priority: ''
    SectionDevice."${name}" {
      Comment "${name}"
      ConflictingDevice [ "${other}" ]
      Value {
        PlaybackPCM "hw:''${CardId},0"
        PlaybackPriority "${priority}"
      }
    }
  '';
  verb = name: ''
    SectionVerb {
      Value.TQ "${name}"
    }
    ${output "Speaker" "Earpiece" "200"}
    ${output "Earpiece" "Speaker" "100"}
    SectionDevice."Mic" {
      Comment "Built-in microphone"
      Value {
        CapturePCM "hw:''${CardId},0"
        CapturePriority "100"
      }
    }
  '';
  profiles = pkgs.runCommand "fake-phone-ucm" { } ''
    cp --recursive ${pkgs.alsa-ucm-conf}/share/alsa/ucm2 $out
    chmod --recursive u+w $out
    mkdir --parents $out/conf.d/Dummy
    cp ${pkgs.writeText "Dummy.conf" ''
      Syntax 3
      SectionUseCase."HiFi" {
        File "HiFi.conf"
        Comment "HiFi quality Music."
      }
      SectionUseCase."Voice Call" {
        File "VoiceCall.conf"
        Comment "Phone call quality."
      }
    ''} $out/conf.d/Dummy/Dummy.conf
    cp ${pkgs.writeText "HiFi.conf" (verb "HiFi")} $out/conf.d/Dummy/HiFi.conf
    cp ${pkgs.writeText "VoiceCall.conf" (verb "Voice Call")} $out/conf.d/Dummy/VoiceCall.conf
  '';
  environment.ALSA_CONFIG_UCM2 = "${profiles}";
in
{
  boot.kernelModules = [ "snd-dummy" ];
  # The phases read the card with `pactl`; the desk has its own.
  environment.systemPackages = [ pkgs.pulseaudio ];
  systemd.user.services = {
    pipewire = { inherit environment; };
    wireplumber = { inherit environment; };
  };
}
