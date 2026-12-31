"""A light on the system bus, as a user of its own. It says whether it is armed, and counts what it is asked."""

from pathlib import Path

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

NAME, IFACE = "net.example.Light", "net.example.Light1"
STATE = Path("/run/light")


class Light(dbus.service.Object):
    asked = 0

    @dbus.service.method(IFACE, in_signature="b", out_signature="s")
    def Set(self, on: bool) -> str:
        Light.asked += 1
        (STATE / "asked").write_text(str(Light.asked))
        self.Turned(on)
        return "on" if on else "off"

    @dbus.service.signal(IFACE, signature="b")
    def Turned(self, on: bool) -> None:
        pass

    @dbus.service.method(IFACE, out_signature="b")
    def Armed(self) -> bool:
        return (STATE / "armed").exists()


dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
bus = dbus.SystemBus()
name = dbus.service.BusName(NAME, bus)
light = Light(bus, "/net/example/Light")
GLib.MainLoop().run()
