"""The phone turned in the hand: the screen turns with it, and stays usable on its side."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

NOTES = "/home/alice/notes"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)

    await phone.close_all()
    notes = await phone.open_app("Notes")
    for position, word in (("left-up", "left"), ("right-up", "right")):
        await phone.turn(position)
        # A finger on each key: the touchscreen turned with the picture.
        await phone.type_text(f"{word}\n")

        async def written(line: str = f"{word}\n") -> bool | None:
            return (await vm.files.read_text(NOTES)).endswith(line) or None

        await vm.until(f"{word!r} in {NOTES}", written, 20)
        # What the panel shows, not the page: a frame that came out sideways has no text to read.
        await vm.screen.wait("space")
        await vm.screen.screenshot(f"notes-{position}")
        await phone.recents()
        await vm.screen.screenshot(f"recents-{position}")
        await notes.show()

    await phone.auto_rotate(False)
    await phone.turn("normal", follows=False)
    assert await phone.desk.transform() == "rotate-270"

    # On the host's GPU nothing takes a picture of a locked desk, so nothing finds the PIN pad.
    screen = vm.controls.screen
    if screen is not None and screen.capture is None:
        await phone.lock()
        await phone.home()
        assert await phone.desk.transform() == "rotate-270"

    # Held as the screen is, so that the toggle turns nothing under the finger.
    await phone.turn("right-up", follows=False)
    await phone.auto_rotate(True)
    await phone.turn("normal")
    await vm.screen.screenshot("upright")

    # Lillecarl/domicile#101: a frame of the old shape, refused, ended the GPU process 15 s after
    # the turn. The desk comes back by itself, so only its log tells.
    await vm.fail(
        "journalctl --boot --identifier=domicile-engine --grep 'Crashing GPU process'"
    )
