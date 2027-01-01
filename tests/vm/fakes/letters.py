"""A GTK app that writes the width of its text to ``~/letters``, now and each time GTK draws text in another size."""

from __future__ import annotations

from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
from gi.repository import GLib, Gtk


class Letters(Gtk.Application):
    def __init__(self) -> None:
        super().__init__(application_id="test.letters")

    def do_activate(self) -> None:
        window = Gtk.ApplicationWindow(application=self, title="Letters")
        self.label = Gtk.Label(label="Large letters are easier to read")
        window.set_child(self.label)
        window.present()
        settings = Gtk.Settings.get_default()
        settings.connect(
            "notify::gtk-xft-dpi", lambda *_: GLib.timeout_add(200, self.measure)
        )
        self.measure()

    def measure(self) -> bool:
        width = self.label.measure(Gtk.Orientation.HORIZONTAL, -1).natural
        Path("~/letters").expanduser().write_text(str(width))
        return GLib.SOURCE_REMOVE


Letters().run()
