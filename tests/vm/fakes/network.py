"""NetworkManager with a Wi-Fi radio and a modem, as a python-dbusmock template.

It finds networks, joins them and keeps profiles, and connects the modem that
``modem.py`` has.

What is in the air is on the mock's own interface: ``Appears`` and
``Vanishes``; ``Subscribed`` gives or takes the profile for mobile data, and
``Declared`` writes it again as a boot of NixOS does. No packet moves: the
guest's own network stays.
"""

from __future__ import annotations

import dbus
import dbus.service
from dbusmock import MOCK_IFACE, mockobject
from gi.repository import GLib

BUS_NAME = "org.freedesktop.NetworkManager"
MAIN_OBJ = "/org/freedesktop/NetworkManager"
MAIN_IFACE = BUS_NAME
SYSTEM_BUS = True

DEVICE = f"{MAIN_OBJ}/Devices/1"
DEVICE_IFACE = f"{BUS_NAME}.Device"
WIRELESS_IFACE = f"{BUS_NAME}.Device.Wireless"
POINT_IFACE = f"{BUS_NAME}.AccessPoint"
ACTIVE_IFACE = f"{BUS_NAME}.Connection.Active"
MODEM_DEVICE = f"{MAIN_OBJ}/Devices/2"
SETTINGS = f"{MAIN_OBJ}/Settings"
SETTINGS_IFACE = f"{BUS_NAME}.Settings"
PROFILE_IFACE = f"{BUS_NAME}.Settings.Connection"
MODEM_PROFILE = f"{SETTINGS}/modem"
IP4 = f"{MAIN_OBJ}/IP4Config/1"
IP4_IFACE = f"{BUS_NAME}.IP4Config"

NONE = "/"
WIFI, MODEM = 2, 8
MM = "org.freedesktop.ModemManager1"
MM_MODEM = "/org/freedesktop/ModemManager1/Modem/0"
# MMModemState.
MODEM_REGISTERED, MODEM_CONNECTING, MODEM_CONNECTED = 8, 10, 11
# NMDeviceState and the NMDeviceStateReason of a wrong password, and of a modem without a carrier.
DISCONNECTED, PREPARE, NEED_AUTH, ACTIVATED, FAILED = 30, 40, 60, 100, 120
NO_SECRETS, NO_CARRIER = 7, 25
# NMConnectivityState.
NO_NETWORK, FULL = 1, 4
# WPA2 with a password: pairwise and group CCMP, and PSK.
RSN_PSK = 0x188
# How long a join takes, in milliseconds.
JOINING = 400

passwords: dict[str, str] = {}
"""The networks in the air by name, with the password of each; empty for an open one."""
profiles: dict[str, dbus.Dictionary] = {}
connectivity = FULL
subscription: dbus.Dictionary | None = None
"""The profile for mobile data."""
waiting: list[str] = []
"""The modem's connection that begins once the one before it is down."""
pending: list[str] = []
"""The modem's connection while it is on its way up."""
count = 0


def _object(path):
    return mockobject.objects[path]


def _new(kind):
    global count
    count += 1
    return f"{MAIN_OBJ}/{kind}/{count}"


def _paths(paths):
    return dbus.Array([dbus.ObjectPath(path) for path in paths], signature="o")


def _update(held, interface, values):
    """dbusmock's UpdateProperties fails on an object path."""
    held.props[interface].update(values)
    held.EmitSignal(
        dbus.PROPERTIES_IFACE,
        "PropertiesChanged",
        "sa{sv}as",
        [
            interface,
            dbus.Dictionary(values, signature="sv"),
            dbus.Array([], signature="s"),
        ],
    )


def _name(ssid):
    return bytes(ssid).decode()


def _points():
    """Each access point's path, by the name of its network."""
    return {
        _name(held.props[POINT_IFACE]["Ssid"]): path
        for path, held in mockobject.objects.items()
        if "/AccessPoint/" in path
    }


def _ssid_of(profile):
    return _name(profiles[profile]["802-11-wireless"]["ssid"])


def _refresh():
    """What the device can see and use now."""
    on = bool(_object(MAIN_OBJ).props[MAIN_IFACE]["WirelessEnabled"])
    seen = _points() if on else {}
    device = _object(DEVICE)
    _update(device, WIRELESS_IFACE, {"AccessPoints": _paths(seen.values())})
    _update(
        device,
        DEVICE_IFACE,
        {
            "AvailableConnections": _paths(
                path for path in profiles if _ssid_of(path) in seen
            )
        },
    )


def _state(state, reason=0, of=DEVICE):
    device = _object(of)
    old = device.props[DEVICE_IFACE]["State"]
    _update(device, DEVICE_IFACE, {"State": dbus.UInt32(state)})
    device.EmitSignal(
        DEVICE_IFACE,
        "StateChanged",
        "uuu",
        [dbus.UInt32(state), old, dbus.UInt32(reason)],
    )


def _link(active, point, state):
    device = _object(DEVICE)
    _update(
        device,
        WIRELESS_IFACE,
        {
            "ActiveAccessPoint": dbus.ObjectPath(point),
            "Bitrate": dbus.UInt32(0 if point == NONE else 433_300),
        },
    )
    _update(
        device,
        DEVICE_IFACE,
        {
            "ActiveConnection": dbus.ObjectPath(active),
            "Ip4Config": dbus.ObjectPath(NONE if point == NONE else IP4),
        },
    )
    _state(state)
    _tell_active()


def _active(device):
    return _object(device).props[DEVICE_IFACE]["ActiveConnection"]


def _tell_active():
    """The connections in use; Wi-Fi goes before the modem, by its route metric."""
    active = [path for path in map(_active, (DEVICE, MODEM_DEVICE)) if path != NONE]
    # One on its way is in the list from its start, and is no primary one yet.
    starting = [path for path in [*waiting, *pending] if path in mockobject.objects]
    _update(
        _object(MAIN_OBJ),
        MAIN_IFACE,
        {
            "PrimaryConnection": dbus.ObjectPath(active[0] if active else NONE),
            "ActiveConnections": _paths([*active, *starting]),
            "Connectivity": dbus.UInt32(connectivity if active else NO_NETWORK),
        },
    )


def _modem_link(active, state, reason=0):
    device = _object(MODEM_DEVICE)
    old = _active(MODEM_DEVICE)
    _update(device, DEVICE_IFACE, {"ActiveConnection": dbus.ObjectPath(active)})
    _state(state, reason, of=MODEM_DEVICE)
    _tell_active()
    if old not in (NONE, active):
        _object(MAIN_OBJ).RemoveObject(old)


def _ask_modem(method, signature, *arguments):
    """Asks ModemManager, and does not wait: how it ends is the modem's state."""
    dbus.SystemBus().call_async(
        MM,
        MM_MODEM,
        f"{MM}.Modem.Simple",
        method,
        signature,
        arguments,
        lambda *_: None,
        lambda _error: _fail_modem(),
    )


def _connect_modem():
    """One that is up goes down first, as for ``nmcli connection up`` of the profile in use."""
    if subscription is None:
        raise dbus.exceptions.DBusException(
            "The device 'wwan0' has no connections available for activation.",
            name=f"{MAIN_IFACE}.UnknownConnection",
        )
    active = _new("ActiveConnection")
    _object(MAIN_OBJ).AddObject(
        active,
        ACTIVE_IFACE,
        {
            "Id": subscription["connection"]["id"],
            "Type": dbus.String("gsm"),
            "SpecificObject": dbus.ObjectPath(NONE),
            "Connection": dbus.ObjectPath(MODEM_PROFILE),
            "Devices": _paths([MODEM_DEVICE]),
            "State": dbus.UInt32(1),
        },
        [],
    )
    while waiting:
        _object(MAIN_OBJ).RemoveObject(waiting.pop())
    if pending or _active(MODEM_DEVICE) != NONE:
        while pending:
            _object(MAIN_OBJ).RemoveObject(pending.pop())
        _modem_link(NONE, DISCONNECTED)
        waiting.append(active)
        _ask_modem("Disconnect", "o", dbus.ObjectPath(NONE))
    else:
        _begin(active)
    _tell_active()
    return dbus.ObjectPath(active)


def _begin(active):
    """What ``create_gsm_connect_properties`` in NetworkManager gives the modem."""
    gsm = subscription["gsm"]
    asked = {"apn": dbus.String(gsm.get("apn", ""))}
    if gsm.get("home-only", False):
        asked["allow-roaming"] = dbus.Boolean(False)
    pending.append(active)
    _state(PREPARE, of=MODEM_DEVICE)
    _ask_modem("Connect", "a{sv}", dbus.Dictionary(asked, signature="sv"))


def _fail_modem():
    while pending:
        _object(MAIN_OBJ).RemoveObject(pending.pop())
    _state(FAILED, NO_CARRIER, of=MODEM_DEVICE)
    _modem_link(NONE, DISCONNECTED)


def _disconnect_modem(device):
    if device.props[DEVICE_IFACE]["State"] <= DISCONNECTED:
        raise dbus.exceptions.DBusException(
            "This device is not active", name=f"{DEVICE_IFACE}.NotActive"
        )
    _ask_modem("Disconnect", "o", dbus.ObjectPath(NONE))
    _modem_link(NONE, DISCONNECTED)


def _follow_modem(old, new, _reason):
    """What the modem did, as ``modem_state_cb`` in NetworkManager takes it."""
    if new == MODEM_REGISTERED and waiting:
        _begin(waiting.pop())
    elif new == MODEM_CONNECTED and pending:
        active = pending.pop()
        _update(_object(active), ACTIVE_IFACE, {"State": dbus.UInt32(2)})
        _modem_link(active, ACTIVATED)
    elif new < MODEM_CONNECTING <= old and (pending or _active(MODEM_DEVICE) != NONE):
        _fail_modem()


def _activate(_manager, profile, device, _specific):
    if device == MODEM_DEVICE:
        return _connect_modem()
    return _join(profile)


def _leave():
    active = _active(DEVICE)
    _link(NONE, NONE, DISCONNECTED)
    if active != NONE:
        _object(MAIN_OBJ).RemoveObject(active)


def _join(profile):
    """Starts to join the network of *profile*, as NetworkManager does: the caller has its answer first.

    A wrong password fails later, as a state of the device, and the profile
    stays.
    """
    name = _ssid_of(profile)
    if name not in passwords:
        raise dbus.exceptions.DBusException(
            f"no network {name!r} in range", name=f"{MAIN_IFACE}.ConnectionNotAvailable"
        )
    _leave()
    active = _new("ActiveConnection")
    point = _points()[name]
    _object(MAIN_OBJ).AddObject(
        active,
        ACTIVE_IFACE,
        {
            "Id": dbus.String(name),
            "Type": dbus.String("802-11-wireless"),
            "SpecificObject": dbus.ObjectPath(point),
            "Connection": dbus.ObjectPath(profile),
            "Devices": _paths([DEVICE]),
            "State": dbus.UInt32(2),
        },
        [],
    )
    given = profiles[profile].get("802-11-wireless-security", {}).get("psk", "")

    def settle():
        if active in mockobject.objects:
            if given == passwords.get(name):
                _link(active, point, ACTIVATED)
            else:
                _state(NEED_AUTH)
                _object(MAIN_OBJ).RemoveObject(active)
                _state(FAILED, NO_SECRETS)
                _state(DISCONNECTED)
        return GLib.SOURCE_REMOVE

    _state(PREPARE)
    GLib.timeout_add(JOINING, settle)
    return dbus.ObjectPath(active)


def _sections(settings):
    return dbus.Dictionary(
        {
            name: dbus.Dictionary(section, signature="sv")
            for name, section in settings.items()
        },
        signature="sa{sv}",
    )


def _add_profile(settings, point):
    path = _new("Settings")
    ssid = _object(point).props[POINT_IFACE]["Ssid"]
    settings = _sections(settings)
    settings.setdefault("connection", dbus.Dictionary({}, signature="sv"))
    settings["connection"].update(
        {"id": _name(ssid), "type": "802-11-wireless", "uuid": f"fake-{count}"}
    )
    settings["802-11-wireless"] = dbus.Dictionary(
        {"ssid": ssid, "mode": "infrastructure"}, signature="sv"
    )
    profiles[path] = settings
    _object(MAIN_OBJ).AddObject(
        path,
        PROFILE_IFACE,
        {"Unsaved": dbus.Boolean(False)},
        [
            ("GetSettings", "", "a{sa{sv}}", _get_settings),
            ("Update", "a{sa{sv}}", "", _update_profile),
            ("Delete", "", "", _delete_profile),
        ],
    )
    _object(SETTINGS).EmitSignal(
        SETTINGS_IFACE, "NewConnection", "o", [dbus.ObjectPath(path)]
    )
    _refresh()
    return dbus.ObjectPath(path)


def _get_settings(profile):
    """Without the password, as NetworkManager's."""
    return _sections(
        {
            name: {key: value for key, value in section.items() if key != "psk"}
            for name, section in profiles[profile.path].items()
        }
    )


def _update_profile(profile, settings):
    held = profiles[profile.path].get("802-11-wireless-security", {}).get("psk")
    profiles[profile.path] = _sections(settings)
    security = profiles[profile.path].get("802-11-wireless-security")
    if security is not None and held is not None:
        security.setdefault("psk", held)
    profile.EmitSignal(PROFILE_IFACE, "Updated", "", [])


def _delete_profile(profile):
    active = _active(DEVICE)
    if (
        active != NONE
        and _object(active).props[ACTIVE_IFACE]["Connection"] == profile.path
    ):
        _leave()
    del profiles[profile.path]
    _object(MAIN_OBJ).RemoveObject(profile.path)
    _object(SETTINGS).EmitSignal(
        SETTINGS_IFACE, "ConnectionRemoved", "o", [dbus.ObjectPath(profile.path)]
    )
    _refresh()


def _update_subscription(profile, settings, _flags, _arguments):
    """Whole, as the caller has it: what it leaves out is gone."""
    global subscription
    subscription = _sections(settings)
    profile.EmitSignal(PROFILE_IFACE, "Updated", "", [])
    return dbus.Dictionary({}, signature="sv")


def _subscribe(name):
    """The profile that the system declares, with nothing changed in it."""
    global subscription
    subscription = _sections(
        {
            "connection": {
                "id": name,
                "type": "gsm",
                "uuid": "fake-modem",
                "timestamp": dbus.UInt64(1),
            },
            "gsm": {"apn": "own.example", "auto-config": False},
            "ipv4": {"method": "auto", "addresses": dbus.Array([], signature="au")},
        }
    )
    if MODEM_PROFILE in mockobject.objects:
        _object(MODEM_PROFILE).EmitSignal(PROFILE_IFACE, "Updated", "", [])
        return
    _object(MAIN_OBJ).AddObject(
        MODEM_PROFILE,
        PROFILE_IFACE,
        {"Unsaved": dbus.Boolean(False)},
        [
            ("GetSettings", "", "a{sa{sv}}", lambda _profile: subscription),
            ("Update2", "a{sa{sv}}ua{sv}", "a{sv}", _update_subscription),
        ],
    )
    _object(SETTINGS).EmitSignal(
        SETTINGS_IFACE, "NewConnection", "o", [dbus.ObjectPath(MODEM_PROFILE)]
    )


def _unsubscribe():
    global subscription
    subscription = None
    _object(MAIN_OBJ).RemoveObject(MODEM_PROFILE)
    _object(SETTINGS).EmitSignal(
        SETTINGS_IFACE, "ConnectionRemoved", "o", [dbus.ObjectPath(MODEM_PROFILE)]
    )


def _add_and_activate(_manager, settings, _device, point):
    profile = _add_profile(settings, point)
    return (profile, _join(profile))


def _follow_radio(manager):
    """A client turns the radio off with a plain property, which dbusmock only stores and tells."""
    tell = manager.EmitSignal

    def told(interface, name, signature, arguments):
        tell(interface, name, signature, arguments)
        if name == "PropertiesChanged" and "WirelessEnabled" in arguments[1]:
            if not arguments[1]["WirelessEnabled"]:
                _leave()
            _refresh()

    manager.EmitSignal = told


def load(mock, _parameters):
    # dbusmock lists the main object only once its template is loaded.
    mockobject.objects[MAIN_OBJ] = mock
    mock.AddProperties(
        MAIN_IFACE,
        {
            "Version": dbus.String("1.56.0"),
            "WirelessEnabled": dbus.Boolean(True),
            "Connectivity": dbus.UInt32(NO_NETWORK),
            "PrimaryConnection": dbus.ObjectPath(NONE),
            "ActiveConnections": _paths([]),
            "Devices": _paths([DEVICE, MODEM_DEVICE]),
        },
    )
    mock.AddMethods(
        MAIN_IFACE,
        [
            ("GetDevices", "", "ao", lambda _manager: _paths([DEVICE, MODEM_DEVICE])),
            ("AddAndActivateConnection", "a{sa{sv}}oo", "oo", _add_and_activate),
            ("ActivateConnection", "ooo", "o", _activate),
            ("DeactivateConnection", "o", "", lambda _manager, _active: _leave()),
        ],
    )
    mock.AddObject(
        DEVICE,
        DEVICE_IFACE,
        {
            "DeviceType": dbus.UInt32(WIFI),
            "Interface": dbus.String("wlan0"),
            "HwAddress": dbus.String("02:00:00:00:00:01"),
            "State": dbus.UInt32(DISCONNECTED),
            "Ip4Config": dbus.ObjectPath(NONE),
            "ActiveConnection": dbus.ObjectPath(NONE),
            "AvailableConnections": _paths([]),
        },
        [("Disconnect", "", "", lambda _device: _leave())],
    )
    device = _object(DEVICE)
    device.AddProperties(
        WIRELESS_IFACE,
        {
            "AccessPoints": _paths([]),
            "ActiveAccessPoint": dbus.ObjectPath(NONE),
            "Bitrate": dbus.UInt32(0),
        },
    )
    device.AddMethods(WIRELESS_IFACE, [("RequestScan", "a{sv}", "", "")])
    mock.AddObject(
        MODEM_DEVICE,
        DEVICE_IFACE,
        {
            "DeviceType": dbus.UInt32(MODEM),
            "Interface": dbus.String("wwan0"),
            "HwAddress": dbus.String(""),
            "State": dbus.UInt32(DISCONNECTED),
            "Ip4Config": dbus.ObjectPath(NONE),
            "ActiveConnection": dbus.ObjectPath(NONE),
            "AvailableConnections": _paths([]),
        },
        [("Disconnect", "", "", _disconnect_modem)],
    )
    dbus.SystemBus().add_signal_receiver(
        _follow_modem, "StateChanged", f"{MM}.Modem", MM, MM_MODEM
    )
    mock.AddObject(
        SETTINGS,
        SETTINGS_IFACE,
        {},
        [
            (
                "ListConnections",
                "",
                "ao",
                lambda _settings: _paths(
                    [*profiles, *([] if subscription is None else [MODEM_PROFILE])]
                ),
            )
        ],
    )
    _subscribe("Mobile")
    mock.AddObject(
        IP4,
        IP4_IFACE,
        {
            "AddressData": dbus.Array(
                [
                    dbus.Dictionary(
                        {"address": "192.0.2.17", "prefix": dbus.UInt32(24)},
                        signature="sv",
                    )
                ],
                signature="a{sv}",
            ),
            "Gateway": dbus.String("192.0.2.1"),
            "NameserverData": dbus.Array(
                [dbus.Dictionary({"address": "192.0.2.1"}, signature="sv")],
                signature="a{sv}",
            ),
        },
        [],
    )
    _follow_radio(mock)


@dbus.service.method(MOCK_IFACE, in_signature="sys", out_signature="")
def Appears(self, name, strength, password):
    """A network in the air, or its new strength. No *password* is an open one."""
    passwords[str(name)] = str(password)
    point = _points().get(name)
    if point is not None:
        _update(_object(point), POINT_IFACE, {"Strength": dbus.Byte(strength)})
        return
    path = _new("AccessPoint")
    secured = password != ""
    self.AddObject(
        path,
        POINT_IFACE,
        {
            "Ssid": dbus.ByteArray(name.encode()),
            "Strength": dbus.Byte(strength),
            "Frequency": dbus.UInt32(5180),
            "Flags": dbus.UInt32(1 if secured else 0),
            "WpaFlags": dbus.UInt32(0),
            "RsnFlags": dbus.UInt32(RSN_PSK if secured else 0),
        },
        [],
    )
    _refresh()
    _object(DEVICE).EmitSignal(
        WIRELESS_IFACE, "AccessPointAdded", "o", [dbus.ObjectPath(path)]
    )


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="")
def Vanishes(self, name):
    """The network goes out of range, and the phone leaves it."""
    del passwords[str(name)]
    point = _points()[name]
    if _object(DEVICE).props[WIRELESS_IFACE]["ActiveAccessPoint"] == point:
        _leave()
    self.RemoveObject(point)
    _refresh()
    _object(DEVICE).EmitSignal(
        WIRELESS_IFACE, "AccessPointRemoved", "o", [dbus.ObjectPath(point)]
    )


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="")
def Subscribed(_self, name):
    """The profile for mobile data has this name; none, for an empty one."""
    if name:
        _subscribe(str(name))
    else:
        _unsubscribe()


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="")
def Declared(_self):
    """The system writes its profile for mobile data again, over what changed in it."""
    _subscribe("Mobile")


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="sbas")
def Subscription(_self):
    """The access point of the profile for mobile data, whether it may roam, and its sections."""
    gsm = subscription["gsm"]
    return (
        gsm.get("apn", ""),
        not gsm.get("home-only", False),
        dbus.Array(sorted(subscription), signature="s"),
    )


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="s")
def Joined(_self):
    """The network that the phone is on; empty for none."""
    point = _object(DEVICE).props[WIRELESS_IFACE]["ActiveAccessPoint"]
    return "" if point == NONE else _name(_object(point).props[POINT_IFACE]["Ssid"])


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="as")
def Saved(_self):
    """The networks that the phone has a profile for."""
    return dbus.Array([_ssid_of(profile) for profile in profiles], signature="s")
