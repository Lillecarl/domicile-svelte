"""A screen recording takes the sound and the microphone, each by its own switch, and keeps the switches."""

from __future__ import annotations

from typing import TYPE_CHECKING, Final

from domicile_fakes import MUSIC, VOICE, Sound
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machine, Machines

FOLDER: Final = "/home/alice/Videos/Screen recordings"

TAKES: Final[list[tuple[str | None, set[int] | None]]] = [
    (None, {MUSIC}),
    ("Microphone", {MUSIC, VOICE}),
    ("Sound", {VOICE}),
    ("Microphone", None),
]
"""The switch pressed before each recording, and what is heard in it."""


async def recorded(vm: Machine, phone: Phone, switch: str | None) -> str:
    """Records for a few seconds, with *switch* turned over first. The file."""
    before = await files(vm)
    await phone.open_shade()
    await phone.press("Record the screen")
    await phone.desk.wait("button", "Record")
    if switch is not None:
        await phone.press(switch, role="switch")
    await vm.screen.screenshot(f"record-{len(before)}")
    await phone.press("Record")
    await phone.open_shade()
    await phone.shows("0:04")
    await phone.press("Stop")
    await phone.shows("Recording ·", shown=False)
    (new,) = await files(vm) - before
    return new


async def files(vm: Machine) -> set[str]:
    if not await vm.files.exists(FOLDER):
        return set()
    return {f"{FOLDER}/{name}" for name in await vm.files.names(FOLDER)}


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, sound = Phone(vm), Sound(vm)
    await phone.close_all()
    await sound.plays()
    for switch, heard in TAKES:
        file = await recorded(vm, phone, switch)
        assert await sound.heard(file) == heard, f"{switch=}, {file}"
    await sound.plays(on=False)
