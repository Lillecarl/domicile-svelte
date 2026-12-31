"""NetworkManager with one Wi-Fi radio, as a python-dbusmock template: it finds networks, joins them and keeps profiles.

What is in the air is on the mock's own interface: ``Appears``, ``Vanishes``
and ``Connectivity``. No packet moves: the guest's own network stays.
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
SETTINGS = f"{MAIN_OBJ}/Settings"
SETTINGS_IFACE = f"{BUS_NAME}.Settings"
PROFILE_IFACE = f"{BUS_NAME}.Settings.Connection"
IP4 = f"{MAIN_OBJ}/IP4Config/1"
IP4_IFACE = f"{BUS_NAME}.IP4Config"

NONE = "/"
WIFI = 2
# NMDeviceState and the NMDeviceStateReason of a wrong password.
DISCONNECTED, PREPARE, NEED_AUTH, ACTIVATED, FAILED = 30, 40, 60, 100, 120
NO_SECRETS = 7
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


def _state(state, reason=0):
    device = _object(DEVICE)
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
    _update(
        _object(MAIN_OBJ),
        MAIN_IFACE,
        {
            "PrimaryConnection": dbus.ObjectPath(active),
            "ActiveConnections": _paths([] if active == NONE else [active]),
            "Connectivity": dbus.UInt32(NO_NETWORK if active == NONE else connectivity),
        },
    )


def _leave():
    active = _object(MAIN_OBJ).props[MAIN_IFACE]["PrimaryConnection"]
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
    active = _object(MAIN_OBJ).props[MAIN_IFACE]["PrimaryConnection"]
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
    mock.AddProperties(
        MAIN_IFACE,
        {
            "Version": dbus.String("1.56.0"),
            "WirelessEnabled": dbus.Boolean(True),
            "Connectivity": dbus.UInt32(NO_NETWORK),
            "PrimaryConnection": dbus.ObjectPath(NONE),
            "ActiveConnections": _paths([]),
            "Devices": _paths([DEVICE]),
        },
    )
    mock.AddMethods(
        MAIN_IFACE,
        [
            ("GetDevices", "", "ao", lambda _manager: _paths([DEVICE])),
            ("AddAndActivateConnection", "a{sa{sv}}oo", "oo", _add_and_activate),
            (
                "ActivateConnection",
                "ooo",
                "o",
                lambda _manager, profile, _device, _point: _join(profile),
            ),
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
        SETTINGS,
        SETTINGS_IFACE,
        {},
        [("ListConnections", "", "ao", lambda _settings: _paths(profiles))],
    )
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


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="s")
def Joined(_self):
    """The network that the phone is on; empty for none."""
    point = _object(DEVICE).props[WIRELESS_IFACE]["ActiveAccessPoint"]
    return "" if point == NONE else _name(_object(point).props[POINT_IFACE]["Ssid"])


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="as")
def Saved(_self):
    """The networks that the phone has a profile for."""
    return dbus.Array([_ssid_of(profile) for profile in profiles], signature="s")
