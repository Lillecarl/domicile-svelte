"""plugd's wireguard plugin, as a python-dbusmock template: the tunnels that the network panel lists.

A tunnel that is up has shaken hands with its peer. ``Imported`` on the mock's
own interface gives the config a tunnel came from.
"""

from __future__ import annotations

import re
import time
import uuid

import dbus
import dbus.service
from dbusmock import MOCK_IFACE

BUS_NAME = "dev.lillecarl.plugd.Wireguard"
MAIN_OBJ = "/dev/lillecarl/plugd/wireguard"
MAIN_IFACE = "dev.lillecarl.plugd.WireGuard1"
SYSTEM_BUS = True

IFNAME = re.compile(r"[A-Za-z0-9_=+.-]{1,15}")
ENDPOINT = re.compile(r"^Endpoint\s*=\s*(\S+)", re.MULTILINE)
ERROR = "org.freedesktop.DBus.Error"


configs: dict[str, str] = {}
"""Each tunnel's, by its name."""
handshakes: dict[str, int] = {}
"""The newest, in Unix seconds, of each tunnel that is up."""


def _refused(name, message):
    return dbus.exceptions.DBusException(message, name=f"{ERROR}.{name}")


def load(_mock, _parameters):
    """The methods are those of this module."""


@dbus.service.method(MAIN_IFACE, in_signature="", out_signature="a(sbsttti)")
def Tunnels(_self):
    return [
        (
            name,
            name in handshakes,
            # A profile that is down has no state in the kernel.
            found[1]
            if name in handshakes and (found := ENDPOINT.search(config))
            else "",
            handshakes.get(name, 0),
            0,
            0,
            config.count("[Peer]") if name in handshakes else 0,
        )
        for name, config in configs.items()
    ]


@dbus.service.method(MAIN_IFACE, in_signature="sb", out_signature="")
def SetUp(_self, name, up):
    if name not in configs:
        raise _refused("InvalidArgs", f"no WireGuard interface {name}")
    if up:
        handshakes[str(name)] = int(time.time())
    else:
        handshakes.pop(name, None)


@dbus.service.method(MAIN_IFACE, in_signature="ss", out_signature="s")
def Import(_self, name, config):
    if not IFNAME.fullmatch(name):
        raise _refused("InvalidArgs", f"not an interface name: {name}")
    if name in configs:
        raise _refused("InvalidArgs", f"a tunnel {name} exists")
    if "PrivateKey" not in config:
        raise _refused("Failed", "NetworkManager refused the config")
    configs[str(name)] = str(config)
    return str(uuid.uuid4())


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="s")
def Imported(_self, name):
    """The config that tunnel *name* came from; empty for no such tunnel."""
    return configs.get(name, "")
