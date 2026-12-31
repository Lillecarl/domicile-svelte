"""plugd's NFC plugin, as a python-dbusmock template: a reader that a test holds a tag to.

A tag is an NFC Forum Type 4 one, whose files answer APDUs. ``Holds`` on the
mock's own interface brings one, and ``Takes`` takes it away.
"""

from __future__ import annotations

import time

import dbus
import dbus.service
from dbusmock import MOCK_IFACE
from gi.repository import GLib

BUS_NAME = "dev.lillecarl.plugd.Nfc"
MAIN_OBJ = "/dev/lillecarl/plugd/nfc"
MAIN_IFACE = "dev.lillecarl.plugd.Nfc1"
SYSTEM_BUS = True

NDEF_APP = bytes.fromhex("d2760000850101")
CC_FILE, NDEF_FILE = 0xE103, 0xE104
MAX_READ = 0x3B
OK, NOT_FOUND, UNSUPPORTED = b"\x90\x00", b"\x6a\x82", b"\x6d\x00"
ISO_DEP, TYPE_A = 4, 0


class Tag:
    def __init__(self, uid: bytes, ndef: bytes) -> None:
        self.uid = uid
        self.files = {
            CC_FILE: bytes.fromhex(f"000f2000{MAX_READ:02x}00340406e1040fff00ff"),
            NDEF_FILE: len(ndef).to_bytes(2) + ndef,
        }
        self.selected: bytes | None = None

    def answer(self, apdu: bytes) -> bytes:
        match apdu[:4]:
            case b"\x00\xa4\x04\x00" if apdu[5 : 5 + apdu[4]] == NDEF_APP:
                self.selected = b""
                return OK
            case b"\x00\xa4\x00\x0c" if self.selected is not None:
                self.selected = self.files.get(int.from_bytes(apdu[5:7]))
                return NOT_FOUND if self.selected is None else OK
            case bytes((0x00, 0xB0, high, low)) if self.selected:
                start = high << 8 | low
                return (
                    self.selected[start : start + min(apdu[4] or 256, MAX_READ)] + OK
                )
        return NOT_FOUND if apdu[1] == 0xA4 else UNSUPPORTED


tag: Tag | None = None
holder = False


def _refused(name, message):
    return dbus.exceptions.DBusException(message, name=f"{MAIN_IFACE}.Error.{name}")


def _hold(on):
    global holder
    holder = on


def _poll(_reader, seconds):
    """Waits for a tag, and answers the test meanwhile."""
    if not holder:
        raise _refused("NotHolder", "acquire the reader first")
    until = time.monotonic() + seconds
    while tag is None and time.monotonic() < until:
        GLib.MainContext.default().iteration(False)
        time.sleep(0.02)
    if tag is None:
        raise _refused("NoTag", "no tag came")
    return dbus.Dictionary(
        {
            "uid": dbus.ByteArray(tag.uid, variant_level=1),
            "protocol": dbus.UInt32(ISO_DEP),
            "technology": dbus.UInt32(TYPE_A),
        },
        signature="sv",
    )


def _transceive(_reader, apdu):
    if not holder or tag is None:
        raise _refused("TagLost", "the tag is gone")
    return dbus.ByteArray(tag.answer(bytes(apdu)))


def load(mock, _parameters):
    mock.AddMethods(
        MAIN_IFACE,
        [
            ("Acquire", "", "", lambda _reader: _hold(True)),
            ("Release", "", "", lambda _reader: _hold(False)),
            ("Poll", "d", "a{sv}", _poll),
            ("Transceive", "ay", "ay", _transceive),
        ],
    )


@dbus.service.method(MOCK_IFACE, in_signature="ss", out_signature="")
def Holds(_self, uid, ndef):
    """A tag comes to the phone's back: its UID and its NDEF message, both in hex."""
    global tag
    tag = Tag(bytes.fromhex(uid), bytes.fromhex(ndef))


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="")
def Takes(_self):
    """The tag goes away."""
    global tag
    tag = None


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="b")
def Held(_self):
    """Whether an app holds the reader."""
    return holder
