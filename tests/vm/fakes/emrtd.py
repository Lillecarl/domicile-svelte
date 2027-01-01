"""plugd's eMRTD plugin, as a python-dbusmock template: an ID document whose chip a CAN or an MRZ opens.

A test brings a document with ``Holds`` on the mock's own interface, and takes
it away with ``Takes``. It reads the photo that ``Photo`` gives, and ``Finds``
says what is on it. The answers and the errors are those of the plugin.
"""

from __future__ import annotations

import base64
import json

import dbus
import dbus.service
from dbusmock import MOCK_IFACE
from gi.repository import GLib

BUS_NAME = "dev.lillecarl.plugd.Emrtd"
MAIN_OBJ = "/dev/lillecarl/plugd/emrtd"
MAIN_IFACE = "dev.lillecarl.plugd.Emrtd1"
SYSTEM_BUS = True

POLL_MS = 15_000
NO_CARD = "nfc Poll: dev.lillecarl.plugd.Nfc1.Error.NoTag: no card within 15.0 s"
BYTES = ("face", "signature")

document: dict | None = None
waiting: list = []
photo: tuple | None = None
"""The one whose CAN is being looked for, and how to answer."""


def _refused(name, message):
    # plugd's own errors lead with their name in what the shell shows.
    return dbus.exceptions.DBusException(message, name=f"{MAIN_IFACE}.Error.{name}")


def _when_present(read, answer, refuse):
    """Answers with *read* of the document, once one is there, as the plugin's poll does.

    Asynchronous: a call that blocks keeps the test's own from this program.
    """

    def come():
        GLib.source_remove(limit)
        waiting.remove(come)
        try:
            answer(read(document))
        except dbus.exceptions.DBusException as refusal:
            refuse(refusal)

    def late():
        waiting.remove(come)
        refuse(_refused("Failed", NO_CARD))
        return False

    limit = GLib.timeout_add(POLL_MS, late)
    waiting.append(come)
    if document is not None:
        come()


def _answer(chip, opened):
    holder = {
        key: dbus.ByteArray(bytes.fromhex(value), variant_level=1)
        if key in BYTES
        else dbus.String(value, variant_level=1)
        for key, value in chip["holder"].items()
    }
    checks = [dbus.Struct(check, signature="sss") for check in chip["checks"]]
    verdict = {
        "result": dbus.String(chip["result"], variant_level=1),
        "checks": dbus.Array(checks, signature="(sss)", variant_level=1),
        "signer": dbus.String("CN=Signer 7,C=UT", variant_level=1),
        "issuer": dbus.String("CN=Utopia CA,C=UT", variant_level=1),
    }
    files = {"EF.COM": dbus.ByteArray(b"\x60\x00"), "DG1": dbus.ByteArray(b"\x61\x00")}
    return dbus.Dictionary(
        {
            **opened,
            "files": dbus.Dictionary(files, signature="say", variant_level=1),
            "verdict": dbus.Dictionary(verdict, signature="sv", variant_level=1),
            "holder": dbus.Dictionary(holder, signature="sv", variant_level=1),
        },
        signature="sv",
    )


def load(_mock, _parameters):
    """The reads are methods of this module, for ``async_callbacks``."""


@dbus.service.method(
    MAIN_IFACE,
    in_signature="as",
    out_signature="a{sv}",
    async_callbacks=("answer", "refuse"),
)
def ReadDocument(_self, cans, answer, refuse):
    def read(chip):
        if chip["can"] not in cans:
            raise _refused("WrongCan", "no candidate opened the chip")
        return _answer(chip, {"can": dbus.String(chip["can"], variant_level=1)})

    _when_present(read, answer, refuse)


@dbus.service.method(
    MAIN_IFACE,
    in_signature="a(sss)",
    out_signature="a{sv}",
    async_callbacks=("answer", "refuse"),
)
def ReadDocumentMrz(_self, candidates, answer, refuse):
    def read(chip):
        if chip["mrz"] not in [[str(field) for field in each] for each in candidates]:
            raise _refused("WrongMrz", "no candidate opened the chip")
        opened = dbus.Struct(chip["mrz"], signature="sss", variant_level=1)
        return _answer(chip, {"mrz": opened})

    _when_present(read, answer, refuse)


@dbus.service.method(
    MAIN_IFACE,
    in_signature="ay",
    out_signature="as",
    async_callbacks=("answer", "_refuse"),
    byte_arrays=True,
)
def FindCan(_self, image, answer, _refuse):
    global photo
    photo = (bytes(image), answer)


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="s")
def Photo(_self):
    """The photo whose CAN is being looked for, in base64; empty for none."""
    return base64.b64encode(photo[0]).decode() if photo else ""


@dbus.service.method(MOCK_IFACE, in_signature="as", out_signature="")
def Finds(_self, cans):
    """What the photo shows that can be a CAN."""
    global photo
    _, answer = photo
    photo = None
    answer(cans)


@dbus.service.method(MOCK_IFACE, in_signature="s", out_signature="")
def Holds(_self, chip):
    """A document comes to the phone's back: its can, mrz, holder, result and checks, as JSON."""
    global document
    document = json.loads(chip)
    while waiting:
        waiting[0]()


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="")
def Takes(_self):
    """The document goes away."""
    global document
    document = None


@dbus.service.method(MOCK_IFACE, in_signature="", out_signature="b")
def Waits(_self):
    """Whether a read waits for a document."""
    return bool(waiting)
