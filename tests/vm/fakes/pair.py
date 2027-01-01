"""One app with two windows, as Waydroid has one for each Android app. On SIGUSR1 it raises the one that is not active."""

from __future__ import annotations

import signal

import gi

gi.require_version("Gtk", "4.0")
from gi.repository import Gio, GLib, Gtk

TITLES = ("Other half", "Pair")
"""In the order they open: each once the one before is active, so the shell shows the last."""


class Pair(Gtk.Application):
    def __init__(self) -> None:
        super().__init__(
            application_id="test.pair", flags=Gio.ApplicationFlags.NON_UNIQUE
        )
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGUSR1, self.swap)

        self.titles = iter(TITLES)

    def do_activate(self) -> None:
        self.open_next()

    def open_next(self, *_: object) -> None:
        if (title := next(self.titles, None)) is not None:
            window = Gtk.ApplicationWindow(application=self, title=title)
            window.set_child(Gtk.Label(label=title))
            window.connect("notify::is-active", self.open_next)
            window.present()

    def swap(self) -> bool:
        hidden = next(
            (each for each in self.get_windows() if not each.is_active()), None
        )
        if hidden is not None:
            hidden.present()
        return GLib.SOURCE_CONTINUE


Pair().run()
