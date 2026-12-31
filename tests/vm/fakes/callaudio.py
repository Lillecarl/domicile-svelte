"""callaudiod, as a python-dbusmock template: what a call does with the speaker and the microphone."""

from __future__ import annotations

import dbus

BUS_NAME = "org.mobian_project.CallAudio"
MAIN_OBJ = "/org/mobian_project/CallAudio"
MAIN_IFACE = BUS_NAME
SYSTEM_BUS = False

ON, OFF = 1, 0


def _set(name, value):
    """callaudiod keeps the state as a number, and answers whether it worked."""

    def setter(audio, wanted):
        audio.UpdateProperties(MAIN_IFACE, {name: dbus.UInt32(value(wanted))})
        return True

    return setter


def _mode(audio, wanted):
    """The end of a call opens the microphone, and leaves the loudspeaker."""
    after = (
        {}
        if wanted
        else {"SpeakerState": dbus.UInt32(OFF), "MicState": dbus.UInt32(ON)}
    )
    audio.UpdateProperties(MAIN_IFACE, {"AudioMode": dbus.UInt32(wanted), **after})
    return True


def load(mock, _parameters):
    mock.AddProperties(
        MAIN_IFACE,
        {
            "AudioMode": dbus.UInt32(0),
            "SpeakerState": dbus.UInt32(OFF),
            "MicState": dbus.UInt32(ON),
        },
    )
    mock.AddMethods(
        MAIN_IFACE,
        [
            ("SelectMode", "u", "b", _mode),
            ("EnableSpeaker", "b", "b", _set("SpeakerState", int)),
            ("MuteMic", "b", "b", _set("MicState", lambda mute: OFF if mute else ON)),
        ],
    )
