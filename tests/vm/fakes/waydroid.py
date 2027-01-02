"""Waydroid's command as far as the shell uses it, and nothing of Android.

``session start`` has the session's name on the bus until something ends it,
as the real one. ``prop set`` needs a session, and says so with exit code 0
where there is none. What was set is in :data:`PROPERTIES`, a line each.
"""

from __future__ import annotations

import sys
from pathlib import Path

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

SESSION = "id.waydro.Session"
PROPERTIES = Path.home() / "waydroid.properties"


def main(words: list[str]) -> None:
    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    bus = dbus.SessionBus()
    match words:
        case ["session", "start"]:
            name = dbus.service.BusName(SESSION, bus, do_not_queue=True)
            GLib.MainLoop().run()
            del name
        case ["prop", "set", key, value]:
            if not bus.name_has_owner(SESSION):
                print("WayDroid session is stopped", file=sys.stderr)
                return
            with PROPERTIES.open("a") as properties:
                properties.write(f"{key}={value}\n")
        case _:
            sys.exit(f"no fake of waydroid {' '.join(words)}")


main(sys.argv[1:])
