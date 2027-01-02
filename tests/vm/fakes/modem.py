"""ModemManager with one modem on a network, as a python-dbusmock template: it rings, takes calls and carries texts.

What the network does is on the mock's own interface: ``Rings``, ``Picks``,
``Ends``, ``Texts``, ``Network``, ``Roams``, ``CarriesData`` and ``AsksPin``.
``Sent`` says which texts the phone sent, ``Held`` which the modem still has, ``SimPin`` what the SIM's PIN is, and
``Asked`` what the last data connection was asked for with.
"""

from __future__ import annotations

import datetime

import dbus
import dbus.service
from dbusmock import MOCK_IFACE, mockobject
from dbusmock.templates import modemmanager as upstream
from gi.repository import GLib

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
SIMPLE_IFACE = "org.freedesktop.ModemManager1.Modem.Simple"
CALL_IFACE = "org.freedesktop.ModemManager1.Call"
SMS_IFACE = "org.freedesktop.ModemManager1.Sms"

# MMModemState, and the MMModemStateChangeReason of one that a client asked for.
LOCKED, DISABLED, ENABLING = 2, 3, 5
REGISTERED, DISCONNECTING, CONNECTING, CONNECTED = 8, 9, 10, 11
UNKNOWN_REASON, USER_REQUESTED = 0, 1
# MMModemLock, which are also the keys of the tries that are left.
NO_LOCK, SIM_PIN, SIM_PUK = 1, 2, 4
PIN_TRIES, PUK_TRIES = 3, 10
# MMModem3gppRegistrationState.
HOME, ROAMING = 1, 5
# MM_MODEM_3GPP_FACILITY_SIM, in EnabledFacilityLocks.
PIN_ON = 1
# How long the network takes over a data connection, in milliseconds.
CONNECTS = 400
# MMCallState, MMCallStateReason and MMCallDirection.
NEW, DIALING, RINGING_OUT, RINGING_IN, ACTIVE, HELD, WAITING, TERMINATED = range(8)
STARTED, INCOMING_NEW, ACCEPTED, OVER, REFUSED = 1, 2, 3, 4, 5
INCOMING, OUTGOING = 1, 2
# MMSmsState and MMSmsPduType.
UNSENT, RECEIVED, SENT = 0, 3, 5
DELIVER, SUBMIT = 1, 2

sent: list[tuple[str, str]] = []
carries_data = True
asked: dict[str, object] = {}
codes = {SIM_PIN: "", SIM_PUK: ""}
tries = {SIM_PIN: PIN_TRIES, SIM_PUK: PUK_TRIES}
messaging: dict[str, object] = {}
"""The texts' interface, which a modem with a locked SIM does not have."""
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


def _in_state(state):
    calls = [mockobject.objects[path] for path in _paths("Call")]
    return [call for call in calls if call.props[CALL_IFACE]["State"] == state]


def _over(call):
    """A call that waited rings once no other is on, as the network has it."""
    _state(call, TERMINATED, OVER)
    if not _in_state(ACTIVE) and not _in_state(HELD):
        for waiting in _in_state(WAITING):
            _state(waiting, RINGING_IN, INCOMING_NEW)


def _hangup(call):
    if call.props[CALL_IFACE]["State"] == TERMINATED:
        raise _wrong_state("going on")
    _over(call)


def _hold_and_accept(_modem_object):
    """The waiting call, or else a held one, takes the place of the active one."""
    next_one = (_in_state(WAITING) or _in_state(HELD))[:1]
    for call in _in_state(ACTIVE):
        _state(call, HELD, 0)
    for call in next_one:
        _state(call, ACTIVE, ACCEPTED)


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


def _modem_state(state, reason=USER_REQUESTED):
    modem = _modem()
    old = modem.props[MODEM_IFACE]["State"]
    if old == state:
        return
    modem.UpdateProperties(MODEM_IFACE, {"State": dbus.Int32(state)})
    modem.EmitSignal(
        MODEM_IFACE,
        "StateChanged",
        "iiu",
        [dbus.Int32(old), dbus.Int32(state), dbus.UInt32(reason)],
    )


def _later(from_state, to_state):
    """The network's answer, unless the modem went elsewhere meanwhile."""

    def settle():
        if _modem().props[MODEM_IFACE]["State"] == from_state:
            _modem_state(to_state())
        return GLib.SOURCE_REMOVE

    GLib.timeout_add(CONNECTS, settle)


def _lock_is(lock):
    _modem().UpdateProperties(
        MODEM_IFACE,
        {
            "UnlockRequired": dbus.UInt32(lock),
            "UnlockRetries": dbus.Dictionary(
                {dbus.UInt32(each): dbus.UInt32(left) for each, left in tries.items()},
                signature="uu",
            ),
        },
    )


def _sim_error(name, text):
    return dbus.exceptions.DBusException(
        f"Couldn't verify PIN: {text}",
        name=f"org.freedesktop.ModemManager1.Error.MobileEquipment.{name}",
    )


def _tell_messaging(on):
    manager = mockobject.objects[MAIN_OBJ]
    if on:
        manager.EmitSignal(
            upstream.OBJECT_MANAGER_IFACE,
            "InterfacesAdded",
            "oa{sa{sv}}",
            [dbus.ObjectPath(MODEM), {MESSAGING_IFACE: messaging}],
        )
    else:
        manager.EmitSignal(
            upstream.OBJECT_MANAGER_IFACE,
            "InterfacesRemoved",
            "oas",
            [dbus.ObjectPath(MODEM), [MESSAGING_IFACE]],
        )


def _unlocked():
    """The modem starts again. Its State says Locked until then, as ``set_lock_status`` in ModemManager has it."""
    tries[SIM_PIN] = PIN_TRIES
    _lock_is(NO_LOCK)

    def started():
        _modem().props[MESSAGING_IFACE] = messaging
        _tell_messaging(True)
        _modem_state(DISABLED, UNKNOWN_REASON)
        # NetworkManager turns it on.
        _modem_state(ENABLING)
        _later(ENABLING, lambda: REGISTERED)
        return GLib.SOURCE_REMOVE

    GLib.timeout_add(CONNECTS, started)


def _asks_for(lock):
    if _modem().props[MODEM_IFACE]["UnlockRequired"] != lock:
        raise dbus.exceptions.DBusException(
            "Cannot send PIN: device is not SIM-PIN locked",
            name="org.freedesktop.ModemManager1.Error.Core.WrongState",
        )


def _try_code(lock, code):
    """One try on the SIM. The last wrong PIN makes it ask for the PUK."""
    if code == codes[lock]:
        return
    tries[lock] -= 1
    if lock == SIM_PIN and tries[lock] == 0:
        _lock_is(SIM_PUK)
        raise _sim_error("SimPuk", "blocked")
    _lock_is(_modem().props[MODEM_IFACE]["UnlockRequired"])
    raise _sim_error("IncorrectPassword", "incorrect")


def _pin_is_on(on):
    _modem().UpdateProperties(
        GPP_IFACE, {"EnabledFacilityLocks": dbus.UInt32(PIN_ON if on else 0)}
    )


def _right_pin(pin):
    _try_code(SIM_PIN, pin)
    tries[SIM_PIN] = PIN_TRIES
    _lock_is(NO_LOCK)


def _enable_pin(_sim, pin, enabled):
    """The SIM stays open: the PIN counts from the next start."""
    _right_pin(pin)
    _pin_is_on(enabled)


def _change_pin(_sim, old, new):
    if not _modem().props[GPP_IFACE]["EnabledFacilityLocks"] & PIN_ON:
        raise _wrong_state("possible: the SIM has no PIN on")
    _right_pin(old)
    codes[SIM_PIN] = str(new)


def _send_pin(_sim, pin):
    _asks_for(SIM_PIN)
    _try_code(SIM_PIN, pin)
    _unlocked()


def _send_puk(_sim, puk, pin):
    _asks_for(SIM_PUK)
    _try_code(SIM_PUK, puk)
    codes[SIM_PIN] = str(pin)
    tries[SIM_PUK] = PUK_TRIES
    _unlocked()


def _barred():
    """Whether the bearer must not be up here, as ``modem_3gpp_registration_state_changed`` in ModemManager has it."""
    return _modem().props[GPP_IFACE]["RegistrationState"] == ROAMING and not asked.get(
        "allow-roaming", True
    )


def _connect(modem, properties):
    """Answers before the network does, unlike ModemManager: a client learns the end from the state."""
    if modem.props[MODEM_IFACE]["State"] != REGISTERED:
        raise _wrong_state("possible: the modem is not registered, or is connected")
    asked.clear()
    asked.update(properties)
    if _barred():
        raise dbus.exceptions.DBusException(
            "Not allowed to connect bearer in 3GPP network: 'Registered in roaming network, and roaming not allowed'",
            name="org.freedesktop.ModemManager1.Error.Core.Unauthorized",
        )
    _modem_state(CONNECTING)
    _later(CONNECTING, lambda: CONNECTED if carries_data else REGISTERED)
    return dbus.ObjectPath(f"{MAIN_OBJ}/Bearer/0")


def _disconnect(modem, _bearer):
    if modem.props[MODEM_IFACE]["State"] in (CONNECTING, CONNECTED):
        _modem_state(DISCONNECTING)
        _later(DISCONNECTING, lambda: REGISTERED)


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
    mockobject.objects[modem.props[MODEM_IFACE]["Sim"]].AddMethods(
        upstream.SIM_IFACE,
        [
            ("SendPin", "s", "", _send_pin),
            ("SendPuk", "ss", "", _send_puk),
            ("EnablePin", "sb", "", _enable_pin),
            ("ChangePin", "ss", "", _change_pin),
        ],
    )
    modem.AddProperty(GPP_IFACE, "EnabledFacilityLocks", dbus.UInt32(0))
    modem.props[GPP_IFACE]["RegistrationState"] = dbus.UInt32(HOME)
    _lock_is(NO_LOCK)
    modem.AddMethods(
        SIMPLE_IFACE,
        [("Connect", "a{sv}", "o", _connect), ("Disconnect", "o", "", _disconnect)],
    )
    modem.AddMethods(
        VOICE_IFACE,
        [
            ("ListCalls", "", "ao", lambda _modem_object: _paths("Call")),
            ("CreateCall", "a{sv}", "o", _create_call),
            ("DeleteCall", "o", "", _delete_call),
            ("HoldAndAccept", "", "", _hold_and_accept),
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
    """*number* calls the phone. Behind a call that is on, it waits."""
    state = WAITING if _in_state(ACTIVE) or _in_state(HELD) else RINGING_IN
    return dbus.ObjectPath(_call(number, state, INCOMING, INCOMING_NEW))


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
    _over(mockobject.objects[path])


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
    now = datetime.datetime.now(datetime.UTC).astimezone().isoformat(timespec="seconds")
    return dbus.ObjectPath(_sms(number, text, RECEIVED, DELIVER, now))


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="as")
def Held(_self):
    """The texts that the modem still has."""
    return dbus.Array(
        [
            str(mockobject.objects[path].props[SMS_IFACE]["Text"])
            for path in _paths("SMS")
        ],
        signature="s",
    )


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="a(ss)")
def Sent(_self):
    """The texts that the phone sent: number and text."""
    return dbus.Array(sent, signature="(ss)")


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="i")
def State(_self):
    """The modem's MMModemState."""
    return _modem().props[MODEM_IFACE]["State"]


@dbus.service.method(MOCK_IFACE, in_signature="iu", out_signature="")
def Network(_self, state, signal):
    """The modem's MMModemState, and its signal in percent."""
    _modem().UpdateProperties(
        MODEM_IFACE,
        {"SignalQuality": dbus.Struct((dbus.UInt32(signal), dbus.Boolean(True)))},
    )
    _modem_state(state, UNKNOWN_REASON)


@dbus.service.method(MOCK_IFACE, in_signature="ss", out_signature="")
def AsksPin(_self, pin, puk):
    """The phone starts with a SIM that asks for this PIN, and this PUK after three wrong ones."""
    global messaging
    codes.update({SIM_PIN: str(pin), SIM_PUK: str(puk)})
    tries.update({SIM_PIN: PIN_TRIES, SIM_PUK: PUK_TRIES})
    messaging = _modem().props.pop(MESSAGING_IFACE)
    _tell_messaging(False)
    _pin_is_on(True)
    _lock_is(SIM_PIN)
    _modem_state(LOCKED, UNKNOWN_REASON)


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="bs")
def SimPin(_self):
    """Whether the SIM asks for its PIN at the next start, and that PIN."""
    locks = _modem().props[GPP_IFACE]["EnabledFacilityLocks"]
    return bool(locks & PIN_ON), codes[SIM_PIN]


@dbus.service.method(MOCK_IFACE, in_signature="b", out_signature="")
def Roams(_self, abroad):
    """The modem registers with another operator, or with its own again."""
    _modem().UpdateProperties(
        GPP_IFACE, {"RegistrationState": dbus.UInt32(ROAMING if abroad else HOME)}
    )
    if _barred() and _modem().props[MODEM_IFACE]["State"] in (CONNECTING, CONNECTED):
        _modem_state(REGISTERED, UNKNOWN_REASON)


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="sb")
def Asked(_self):
    """The access point of the last data connection that was asked for, and whether it might roam."""
    return asked.get("apn", ""), asked.get("allow-roaming", True)


@dbus.service.method(MOCK_IFACE, in_signature="b", out_signature="")
def CarriesData(_self, carries):
    """Whether the network lets the phone connect; a refusal comes after it began."""
    global carries_data
    carries_data = bool(carries)
