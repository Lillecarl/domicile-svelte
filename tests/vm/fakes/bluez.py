"""BlueZ with one adapter, as a python-dbusmock template: it finds devices, pairs, connects and forgets them.

What is in the air is on the mock's own interface: ``Appears``, ``Vanishes``
and ``Devices``. No agent is registered, so a device that shows a code to type
does not pair, as in BlueZ.
"""

from __future__ import annotations

import dbus
import dbus.service
from dbusmock import MOCK_IFACE, OBJECT_MANAGER_IFACE, mockobject

BUS_NAME = "org.bluez"
MAIN_OBJ = "/"
MAIN_IFACE = OBJECT_MANAGER_IFACE
SYSTEM_BUS = True
IS_OBJECT_MANAGER = True

ADAPTER = "/org/bluez/hci0"
ADAPTER_IFACE = "org.bluez.Adapter1"
DEVICE_IFACE = "org.bluez.Device1"
BATTERY_IFACE = "org.bluez.Battery1"

air: dict[str, tuple[str, bool, int]] = {}
"""Who answers now, by address: the name, whether it shows a code to type, and its battery in percent."""


def _refused(name, message):
    return dbus.exceptions.DBusException(message, name=f"{BUS_NAME}.Error.{name}")


def _path(address):
    return f"{ADAPTER}/dev_{address.replace(':', '_')}"


def _adapter():
    return mockobject.objects[ADAPTER]


def _root():
    return mockobject.objects[MAIN_OBJ]


def _on(name):
    return bool(_adapter().props[ADAPTER_IFACE][name])


def _is(device, name):
    return bool(device.props[DEVICE_IFACE][name])


def _update(held, interface, **values):
    held.UpdateProperties(
        interface, {name: dbus.Boolean(value) for name, value in values.items()}
    )


def _powered():
    if not _on("Powered"):
        raise _refused("NotReady", "Resource Not Ready")


def _find():
    """What a scan sees becomes an object, once."""
    for address, (name, _, _) in air.items():
        path = _path(address)
        if path in mockobject.objects:
            continue
        _root().AddObject(
            path,
            DEVICE_IFACE,
            {
                "Adapter": dbus.ObjectPath(ADAPTER),
                "Address": dbus.String(address),
                "Alias": dbus.String(name),
                "Name": dbus.String(name),
                "Connected": dbus.Boolean(False),
                "Paired": dbus.Boolean(False),
                "Trusted": dbus.Boolean(False),
            },
            [
                ("Connect", "", "", _connect),
                ("Disconnect", "", "", _disconnect),
                ("Pair", "", "", _pair),
            ],
        )
        _root().object_manager_emit_added(path)


def _link(device, on):
    """The radio link to *device*. A battery is known only over one."""
    if _is(device, "Connected") == on:
        return
    _update(device, DEVICE_IFACE, Connected=on)
    where = [dbus.ObjectPath(device.path)]
    if on:
        battery = air[device.props[DEVICE_IFACE]["Address"]][2]
        held = {"Percentage": dbus.Byte(battery)}
        device.AddProperties(BATTERY_IFACE, held)
        added = dbus.Dictionary(
            {BATTERY_IFACE: dbus.Dictionary(held, signature="sv")},
            signature="sa{sv}",
        )
        _root().EmitSignal(
            OBJECT_MANAGER_IFACE, "InterfacesAdded", "oa{sa{sv}}", [*where, added]
        )
    else:
        del device.props[BATTERY_IFACE]
        gone = dbus.Array([BATTERY_IFACE], signature="s")
        _root().EmitSignal(
            OBJECT_MANAGER_IFACE, "InterfacesRemoved", "oas", [*where, gone]
        )


def _connect(device):
    _powered()
    if device.props[DEVICE_IFACE]["Address"] not in air:
        raise _refused("Failed", "br-connection-page-timeout")
    _link(device, True)


def _disconnect(device):
    if not _is(device, "Connected"):
        raise _refused("NotConnected", "Not Connected")
    _link(device, False)


def _pair(device):
    if _is(device, "Paired"):
        raise _refused("AlreadyExists", "Already Exists")
    found = air.get(device.props[DEVICE_IFACE]["Address"])
    if found is None:
        raise _refused("ConnectionAttemptFailed", "Page Timeout")
    if found[1]:
        raise _refused("AuthenticationFailed", "Authentication Failed")
    # Pairing leaves the link up; the profiles come with Connect.
    _link(device, True)
    _update(device, DEVICE_IFACE, Paired=True)


def _start(adapter):
    _powered()
    if _on("Discovering"):
        raise _refused("InProgress", "Operation already in progress")
    _update(adapter, ADAPTER_IFACE, Discovering=True)
    _find()


def _stop(adapter):
    _powered()
    if not _on("Discovering"):
        raise _refused("Failed", "No discovery started")
    _update(adapter, ADAPTER_IFACE, Discovering=False)


def _remove(_adapter_object, path):
    if path not in mockobject.objects:
        raise _refused("DoesNotExist", "Does Not Exist")
    _powered()
    _link(mockobject.objects[path], False)
    interfaces = dbus.Array([DEVICE_IFACE], signature="s")
    _root().EmitSignal(
        OBJECT_MANAGER_IFACE,
        "InterfacesRemoved",
        "oas",
        [dbus.ObjectPath(path), interfaces],
    )
    _root().RemoveObject(path)


class Adapter(mockobject.DBusMockObject):
    """Ends each link and the scan when it is turned off."""

    @dbus.service.method(dbus.PROPERTIES_IFACE, in_signature="ssv", out_signature="")
    def Set(self, interface_name, property_name, value, *_, **__):
        super().Set(interface_name, property_name, value)
        if property_name == "Powered" and not value:
            for device in _devices():
                _link(device, False)
            if _on("Discovering"):
                _update(self, ADAPTER_IFACE, Discovering=False)


def _devices():
    return [held for path, held in mockobject.objects.items() if "/dev_" in path]


def load(mock, _parameters):
    mock.AddObject(
        ADAPTER,
        ADAPTER_IFACE,
        {"Discovering": dbus.Boolean(False), "Powered": dbus.Boolean(False)},
        [
            ("StartDiscovery", "", "", _start),
            ("StopDiscovery", "", "", _stop),
            ("RemoveDevice", "o", "", _remove),
        ],
        mock_class=Adapter,
    )


@dbus.service.method(MOCK_IFACE, in_signature="ssbu", out_signature="")
def Appears(_self, address, name, code, battery):
    """The device is near and answers. A scan that goes on finds it."""
    air[str(address)] = (str(name), bool(code), int(battery))
    if _on("Discovering"):
        _find()


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="")
def Vanishes(_self, address):
    """The device is off or away: its link ends."""
    air.pop(str(address), None)
    if (path := _path(address)) in mockobject.objects:
        _link(mockobject.objects[path], False)


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="a(ssbbb)")
def Devices(_self):
    """Address, name, paired, connected and trusted of each device it knows."""
    return dbus.Array(
        [
            (
                held.props[DEVICE_IFACE]["Address"],
                held.props[DEVICE_IFACE]["Alias"],
                _is(held, "Paired"),
                _is(held, "Connected"),
                _is(held, "Trusted"),
            )
            for held in _devices()
        ],
        signature="(ssbbb)",
    )
