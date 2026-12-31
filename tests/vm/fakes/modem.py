"""ModemManager with one modem on a network, as a python-dbusmock template: it rings, takes calls and carries texts.

What the network does is on the mock's own interface: ``Rings``, ``Picks``,
``Ends``, ``Texts`` and ``Set``. ``Sent`` says which texts the phone sent.
"""

from __future__ import annotations

import datetime

import dbus
import dbus.service
from dbusmock import MOCK_IFACE, mockobject
from dbusmock.templates import modemmanager as upstream

BUS_NAME = upstream.BUS_NAME
MAIN_OBJ = upstream.MAIN_OBJ
MAIN_IFACE = upstream.MAIN_IFACE
SYSTEM_BUS = True
IS_OBJECT_MANAGER = False

# ModemManager's own path, which a locked desk may read; dbusmock's is another.
MODEM = f"{MAIN_OBJ}/Modem/0"
upstream.SIMPLE_MODEM_PATH = MODEM
MODEM_IFACE = upstream.MODEM_IFACE
GPP_IFACE = upstream.MODEM_3GPP_IFACE
VOICE_IFACE = upstream.MODEM_VOICE_IFACE
MESSAGING_IFACE = "org.freedesktop.ModemManager1.Modem.Messaging"
CALL_IFACE = "org.freedesktop.ModemManager1.Call"
SMS_IFACE = "org.freedesktop.ModemManager1.Sms"

REGISTERED = 8
# MMCallState, MMCallStateReason and MMCallDirection.
NEW, DIALING, RINGING_OUT, RINGING_IN, ACTIVE, TERMINATED = 0, 1, 2, 3, 4, 7
STARTED, INCOMING_NEW, ACCEPTED, OVER, REFUSED = 1, 2, 3, 4, 5
INCOMING, OUTGOING = 1, 2
# MMSmsState and MMSmsPduType.
UNSENT, RECEIVED, SENT = 0, 3, 5
DELIVER, SUBMIT = 1, 2

sent: list[tuple[str, str]] = []
count = 0


def _new(kind):
    """A path that no object had before, as ModemManager's."""
    global count
    count += 1
    return f"/org/freedesktop/ModemManager1/{kind}/{count}"


def _paths(kind):
    return dbus.Array(
        [dbus.ObjectPath(path) for path in mockobject.objects if f"/{kind}/" in path],
        signature="o",
    )


def _modem():
    return mockobject.objects[MODEM]


def _wrong_state(what):
    return dbus.exceptions.DBusException(
        f"the call is not {what}",
        name="org.freedesktop.ModemManager1.Error.Core.WrongState",
    )


def _call(number, state, direction, reason):
    path = _new("Call")
    _modem().AddObject(
        path,
        CALL_IFACE,
        {
            "State": dbus.Int32(state),
            "StateReason": dbus.Int32(reason),
            "Direction": dbus.Int32(direction),
            "Number": dbus.String(number),
            "Multiparty": dbus.Boolean(False),
        },
        [
            ("Start", "", "", _start),
            ("Accept", "", "", _accept),
            ("Hangup", "", "", _hangup),
            ("SendDtmf", "s", "", _tones),
        ],
    )
    _list_calls()
    _modem().EmitSignal(VOICE_IFACE, "CallAdded", "o", [dbus.ObjectPath(path)])
    return path


def _list_calls():
    _modem().UpdateProperties(VOICE_IFACE, {"Calls": _paths("Call")})


def _state(call, state, reason):
    old = call.props[CALL_IFACE]["State"]
    call.UpdateProperties(
        CALL_IFACE, {"State": dbus.Int32(state), "StateReason": dbus.Int32(reason)}
    )
    call.EmitSignal(
        CALL_IFACE, "StateChanged", "iiu", [old, state, dbus.UInt32(reason)]
    )


def _start(call):
    if call.props[CALL_IFACE]["State"] != NEW:
        raise _wrong_state("new")
    _state(call, DIALING, STARTED)
    _state(call, RINGING_OUT, STARTED)


def _accept(call):
    if call.props[CALL_IFACE]["State"] != RINGING_IN:
        raise _wrong_state("ringing in")
    _state(call, ACTIVE, ACCEPTED)


def _hangup(call):
    if call.props[CALL_IFACE]["State"] == TERMINATED:
        raise _wrong_state("going on")
    _state(call, TERMINATED, OVER)


def _tones(call, _tones):
    if call.props[CALL_IFACE]["State"] != ACTIVE:
        raise _wrong_state("active")


def _create_call(_modem_object, properties):
    return dbus.ObjectPath(_call(properties["number"], NEW, OUTGOING, 0))


def _delete_call(modem, path):
    modem.RemoveObject(path)
    _list_calls()
    modem.EmitSignal(VOICE_IFACE, "CallDeleted", "o", [path])


def _sms(number, text, state, pdu, timestamp):
    path = _new("SMS")
    _modem().AddObject(
        path,
        SMS_IFACE,
        {
            "State": dbus.UInt32(state),
            "PduType": dbus.UInt32(pdu),
            "Number": dbus.String(number),
            "Text": dbus.String(text),
            "Timestamp": dbus.String(timestamp),
        },
        [("Send", "", "", _send)],
    )
    _modem().UpdateProperties(MESSAGING_IFACE, {"Messages": _paths("SMS")})
    _modem().EmitSignal(
        MESSAGING_IFACE, "Added", "ob", [dbus.ObjectPath(path), state == RECEIVED]
    )
    return path


def _send(sms):
    held = sms.props[SMS_IFACE]
    sent.append((str(held["Number"]), str(held["Text"])))
    sms.UpdateProperties(SMS_IFACE, {"State": dbus.UInt32(SENT)})


def _create_sms(_modem_object, properties):
    return dbus.ObjectPath(
        _sms(properties["number"], properties["text"], UNSENT, SUBMIT, "")
    )


def _delete_sms(modem, path):
    modem.RemoveObject(path)
    modem.UpdateProperties(MESSAGING_IFACE, {"Messages": _paths("SMS")})
    modem.EmitSignal(MESSAGING_IFACE, "Deleted", "o", [path])


def _set_modes(modem, modes):
    modem.UpdateProperties(MODEM_IFACE, {"CurrentModes": modes})


def load(mock, parameters):
    # dbusmock lists the main object only once its template is loaded.
    mockobject.objects[MAIN_OBJ] = mock
    upstream.load(mock, parameters)
    mock.AddMethod(
        "org.freedesktop.DBus.ObjectManager",
        "GetManagedObjects",
        "",
        "a{oa{sa{sv}}}",
        lambda _manager: {dbus.ObjectPath(MODEM): _modem().props},
    )
    upstream.AddSimpleModem(mock)
    modem = _modem()
    modem.UpdateProperties(MODEM_IFACE, {"State": dbus.Int32(REGISTERED)})
    modem.AddProperty(
        MODEM_IFACE, "OwnNumbers", dbus.Array(["+46700000000"], signature="s")
    )
    modem.AddMethods(MODEM_IFACE, [("SetCurrentModes", "(uu)", "", _set_modes)])
    modem.AddMethods(
        VOICE_IFACE,
        [
            ("ListCalls", "", "ao", lambda _modem_object: _paths("Call")),
            ("CreateCall", "a{sv}", "o", _create_call),
            ("DeleteCall", "o", "", _delete_call),
        ],
    )
    modem.AddProperties(
        MESSAGING_IFACE,
        {
            "Messages": dbus.Array([], signature="o"),
            "SupportedStorages": dbus.Array([dbus.UInt32(2)], signature="u"),
            "DefaultStorage": dbus.UInt32(2),
        },
    )
    modem.AddMethods(
        MESSAGING_IFACE,
        [
            ("List", "", "ao", lambda _modem_object: _paths("SMS")),
            ("Create", "a{sv}", "o", _create_sms),
            ("Delete", "o", "", _delete_sms),
        ],
    )


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="o")
def Rings(_self, number):
    """*number* calls the phone."""
    return dbus.ObjectPath(_call(number, RINGING_IN, INCOMING, INCOMING_NEW))


@dbus.service.method(MOCK_IFACE, in_signature="o", out_signature="")
def Picks(_self, path):
    """Whom the phone calls picks up."""
    call = mockobject.objects[path]
    if call.props[CALL_IFACE]["State"] != RINGING_OUT:
        raise _wrong_state("ringing out")
    _state(call, ACTIVE, ACCEPTED)


@dbus.service.method(MOCK_IFACE, in_signature="o", out_signature="")
def Ends(_self, path):
    """The other end hangs up, or stops waiting for an answer."""
    _state(mockobject.objects[path], TERMINATED, OVER)


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="a(osii)")
def Calls(_self):
    """Every call there is: its path, number, state and direction."""
    held = [
        (path, mockobject.objects[path].props[CALL_IFACE]) for path in _paths("Call")
    ]
    return dbus.Array(
        [
            (path, props["Number"], props["State"], props["Direction"])
            for path, props in held
        ],
        signature="(osii)",
    )


@dbus.service.method(MOCK_IFACE, in_signature="ss", out_signature="o")
def Texts(_self, number, text):
    """A text from *number* comes in."""
    now = (
        datetime.datetime.now(datetime.timezone.utc)
        .astimezone()
        .isoformat(timespec="seconds")
    )
    return dbus.ObjectPath(_sms(number, text, RECEIVED, DELIVER, now))


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="a(ss)")
def Sent(_self):
    """The texts that the phone sent: number and text."""
    return dbus.Array(sent, signature="(ss)")


@dbus.service.method(MOCK_IFACE, in_signature="iu", out_signature="")
def Network(_self, state, signal):
    """The modem's MMModemState, and its signal in percent."""
    _modem().UpdateProperties(
        MODEM_IFACE,
        {
            "State": dbus.Int32(state),
            "SignalQuality": dbus.Struct((dbus.UInt32(signal), dbus.Boolean(True))),
        },
    )
