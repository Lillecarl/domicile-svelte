"""plugd's power plugin, as a python-dbusmock template: the battery and the charger that the phone shell shows.

A test sets both with ``Battery`` on the mock's own interface.
"""

from __future__ import annotations

import dbus
import dbus.service
from dbusmock import MOCK_IFACE, mockobject

BUS_NAME = "dev.lillecarl.plugd.Power"
MAIN_OBJ = "/dev/lillecarl/plugd/power"
MAIN_IFACE = "dev.lillecarl.plugd.Power1"
SYSTEM_BUS = True

FULL_UAH = 3_905_000


def _details(percent, mode, charger):
    return dbus.Dictionary(
        {
            "battery_mode": dbus.String(mode),
            "charger_online": dbus.Boolean(charger),
            "battery_current_ua": dbus.Int32(
                {"charging": 974_121, "resting": 0}.get(mode, -310_000)
            ),
            "battery_voltage_uv": dbus.Int32(3_900_000),
            "battery_temp_dc": dbus.Int32(307),
            "charge_uah": dbus.Int32(int(FULL_UAH * percent / 100)),
            "charge_full_uah": dbus.Int32(FULL_UAH),
        },
        signature="sv",
    )


def _port(mode):
    held = mockobject.objects[MAIN_OBJ]
    held.UpdateProperties(
        MAIN_IFACE,
        {"PortMode": dbus.String(mode), "PowerBank": dbus.Boolean(mode == "source")},
    )


def load(mock, _parameters):
    mock.AddProperties(
        MAIN_IFACE,
        {
            "Percentage": dbus.Double(80),
            "PowerBank": dbus.Boolean(False),
            "PortMode": dbus.String("sink"),
            "Replugging": dbus.Boolean(False),
            "Details": _details(80, "discharging", False),
        },
    )
    mock.AddMethods(
        MAIN_IFACE,
        [
            ("StartPowerBank", "", "", lambda _self: _port("source")),
            ("StopPowerBank", "", "", lambda _self: _port("sink")),
            ("SetPortMode", "s", "", lambda _self, mode: _port(mode)),
            ("ShipMode", "", "", ""),
        ],
    )


@dbus.service.method(MOCK_IFACE, in_signature="dsb", out_signature="")
def Battery(self, percent, mode, charger):
    """*mode* is plugd's battery_mode: charging, discharging, resting, draining or supplying."""
    self.UpdateProperties(
        MAIN_IFACE,
        {
            "Percentage": dbus.Double(percent),
            "Details": _details(percent, mode, charger),
        },
    )
