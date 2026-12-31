"""feedbackd, as a python-dbusmock template: which events ring or shake the phone now, and which did."""

from __future__ import annotations

import dbus
import dbus.service
from dbusmock import MOCK_IFACE

BUS_NAME = "org.sigxcpu.Feedback"
MAIN_OBJ = "/org/sigxcpu/Feedback"
MAIN_IFACE = BUS_NAME
SYSTEM_BUS = False

heard: list[str] = []
playing: dict[int, str] = {}


def _trigger(_daemon, _app, event, _hints, timeout):
    """Timeout 0 repeats an event until it is ended; every other one ends by itself."""
    heard.append(str(event))
    if timeout == 0:
        playing[len(heard)] = str(event)
    return dbus.UInt32(len(heard))


def _end(daemon, event):
    if playing.pop(int(event), None) is not None:
        daemon.EmitSignal(MAIN_IFACE, "FeedbackEnded", "uu", [event, dbus.UInt32(0)])


def load(mock, _parameters):
    mock.AddProperty(MAIN_IFACE, "Profile", dbus.String("full"))
    mock.AddMethods(
        MAIN_IFACE,
        [
            ("TriggerFeedback", "ssa{sv}i", "u", _trigger),
            ("EndFeedback", "u", "", _end),
        ],
    )


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="as")
def Playing(_self):
    """The events that repeat now."""
    return dbus.Array(list(playing.values()), signature="s")


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="as")
def Heard(_self):
    """Every event so far, in order."""
    return dbus.Array(heard, signature="s")
