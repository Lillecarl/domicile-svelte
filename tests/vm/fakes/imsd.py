"""imsd, which runs a phone's calls over IMS, as a python-dbusmock template: its calls, their states and signals.

The interface is that of imsd 1.2.7 on a Fairphone 4, seen with ``busctl``.
The network and whoever is at the other end are on the mock's own interface:
``Registers``, ``Rings``, ``Picks`` and ``Ends``.

``SetMuted`` and ``SetRecording`` are as agreed on for the next imsd. 1.2.7
has neither, so its calls say nothing of them until ``Learns``.

A call that rings while another is up or held waits, as croshome's
imsd-call-waiting patches have it: ``HoldAndAccept`` holds the call that is
up and answers it (or resumes the held call; with one held call alone, it
resumes that), ``HangupAndAccept`` ends the call that is up and answers it,
``Accept`` leaves it waiting, and when the call that is up ends by any path
it rings as a plain incoming call. A third call, or one while no call is up
yet, gets busy and never shows.
"""

from __future__ import annotations

import time

import dbus
import dbus.service
from dbusmock import MOCK_IFACE, mockobject

BUS_NAME = "net.catcrafts.IMS1"
MAIN_OBJ = "/net/catcrafts/IMS1"
MAIN_IFACE = BUS_NAME
SYSTEM_BUS = True

calls: dict[str, dict[str, object]] = {}
count = 0
registered = False
switches = False


def _tell(signal, signature, *arguments):
    mockobject.objects[MAIN_OBJ].EmitSignal(
        MAIN_IFACE, signal, signature, list(arguments)
    )


def _wire(call):
    return dbus.Dictionary(call, signature="sv")


def _add(number, state, reason, direction):
    global count
    count += 1
    uni = f"ims-call-{count}"
    calls[uni] = {
        "uni": dbus.String(uni),
        "number": dbus.String(number),
        "state": dbus.String(state),
        "reason": dbus.String(reason),
        "startedAt": dbus.Int64(int(time.time())),
        "answeredAt": dbus.Int64(0),
        "direction": dbus.String(direction),
    }
    if switches:
        calls[uni] |= {"muted": dbus.Boolean(False), "recording": dbus.Boolean(False)}
    _tell("CallAdded", "sa{sv}", uni, _wire(calls[uni]))
    return uni


def _held(uni):
    if uni not in calls:
        raise dbus.exceptions.DBusException(
            f"no call {uni!r}", name=f"{BUS_NAME}.Error.NoSuchCall"
        )
    return calls[uni]


def _waiting():
    return next((uni for uni, call in calls.items() if call["state"] == "waiting"), None)


def _state(uni, state, reason):
    call = _held(uni)
    call["state"], call["reason"] = dbus.String(state), dbus.String(reason)
    if state == "active":
        call["answeredAt"] = dbus.Int64(int(time.time()))
    _tell("CallStateChanged", "sss", uni, state, reason)
    if state == "terminated":
        del calls[uni]
        _tell("CallDeleted", "s", uni)
        waiting = _waiting()
        if waiting is not None and all(call["state"] == "waiting" for call in calls.values()):
            _state(waiting, "incoming", "incoming")


def _accept(uni):
    if _held(uni)["state"] != "waiting":
        _state(uni, "active", "accepted")


def _hangup_and_accept():
    waiting = _waiting()
    if waiting is None:
        return
    for uni in [uni for uni, call in calls.items() if call["state"] != "waiting"]:
        _state(uni, "terminated", "local-hangup")
    _state(waiting, "active", "accepted")


def _hold_and_accept():
    def first(state):
        return next((uni for uni, call in calls.items() if call["state"] == state), None)

    taken = first("waiting") or first("held")
    on = first("active")
    if taken is None:
        return
    answer = calls[taken]["state"] == "waiting"
    if on is not None:
        _state(on, "held", "held")
    _state(taken, "active", "accepted" if answer else "resumed")


def _switch(uni, name, on, signal):
    call = _held(uni)
    if name not in call:
        raise dbus.exceptions.DBusException(
            "imsd 1.2.7 has no such method",
            name="org.freedesktop.DBus.Error.UnknownMethod",
        )
    if bool(call[name]) != bool(on):
        call[name] = dbus.Boolean(on)
        _tell(signal, "sb", uni, call[name])


def load(mock, _parameters):
    mock.AddMethods(
        MAIN_IFACE,
        [
            (
                "Dial",
                "s",
                "s",
                lambda _imsd, number: _add(number, "dialing", "outgoing", "outgoing"),
            ),
            (
                "Accept",
                "s",
                "",
                lambda _imsd, uni: _accept(uni),
            ),
            ("HangupAndAccept", "", "", lambda _imsd: _hangup_and_accept()),
            ("HoldAndAccept", "", "", lambda _imsd: _hold_and_accept()),
            (
                "HangUp",
                "s",
                "",
                lambda _imsd, uni: _state(uni, "terminated", "local-hangup"),
            ),
            ("SendDtmf", "ss", "", ""),
            (
                "SetMuted",
                "sb",
                "",
                lambda _imsd, uni, on: _switch(uni, "muted", on, "CallMutedChanged"),
            ),
            (
                "SetRecording",
                "sb",
                "",
                lambda _imsd, uni, on: _switch(
                    uni, "recording", on, "CallRecordingChanged"
                ),
            ),
            # The real one also tells the phone's own numbers.
            (
                "GetStatus",
                "",
                "a{sv}",
                lambda _imsd: dbus.Dictionary(
                    {"registered": dbus.Boolean(registered)}, signature="sv"
                ),
            ),
            (
                "GetCalls",
                "",
                "aa{sv}",
                lambda _imsd: dbus.Array(
                    [_wire(call) for call in calls.values()], signature="a{sv}"
                ),
            ),
        ],
    )


@dbus.service.method(MOCK_IFACE, in_signature="b", out_signature="")
def Registers(_self, on):
    """The network takes the phone for calls over IMS, or drops it."""
    global registered
    registered = bool(on)
    _tell("RegistrationChanged", "b", registered)


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="")
def Learns(_self):
    """From the next call on this imsd mutes and records."""
    global switches
    switches = True


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="s")
def Rings(_self, number):
    """*number* calls. The call's name, or an empty one when it gets busy."""
    states = [call["state"] for call in calls.values()]
    if not states:
        # The fields are from imsd's main.cpp: no incoming call was captured yet.
        return _add(number, "incoming", "incoming", "incoming")
    if states in (["active"], ["held"]):
        return _add(number, "waiting", "incoming", "incoming")
    return ""


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="")
def Picks(_self, uni):
    """Whom the phone calls answers."""
    _state(uni, "active", "accepted")


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="")
def Ends(_self, uni):
    """The other end ends the call, or gives up before an answer."""
    _state(uni, "terminated", "remote-hangup")


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="bb")
def Switches(_self, uni):
    """Whether a call is muted, and whether it is recorded."""
    call = _held(uni)
    return call["muted"], call["recording"]


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="a(sss)")
def Calls(_self):
    """Each call's name, number and state."""
    return dbus.Array(
        [(uni, call["number"], call["state"]) for uni, call in calls.items()],
        signature="(sss)",
    )
