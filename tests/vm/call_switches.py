"""An imsd that mutes and records a call: the Phone app switches it, and the lock screen shows it too."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import ON_EARPIECE, CallSound, Ims
from domicile_phone import ANSWER, HANG_UP, MUTE, STOP_RECORDING, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND = "+46701234567"
RECORDING = "Recording this call"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, ims, sound = Phone(vm), Ims(vm), CallSound(vm)
    await phone.close_all()
    await ims.runs()
    await ims.learns_switches()

    call = await ims.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await dialer.tap("Answer")
    await ims.until(call, "active")
    await dialer.tap("Mute")
    await ims.until_switched(call, muted=True, recording=False)
    # The microphone itself stays open.
    await sound.until("Mute pressed", ON_EARPIECE)

    async def mute_at() -> object:
        return await phone.desk.js(
            "JSON.stringify([...document.querySelectorAll('button')]"
            ".find((each) => each.innerText.trim() === 'Mute').getBoundingClientRect())",
            dialer.window,
        )

    before = await mute_at()
    await dialer.tap("Record")
    await ims.until_switched(call, muted=True, recording=True)
    await dialer.shows(RECORDING)
    assert await mute_at() == before, "the buttons moved as the recording started"
    await vm.screen.screenshot("call-recording")
    await phone.home()
    # In the status bar, which is one button: its icons are no elements of their own.
    assert await phone.desk.js(
        "document.querySelector('[aria-label=\"Recording the call\"]') !== null"
    )

    # On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is not None and device.capture is None:
        width, height = vm.screen.size

        async def touch(key: tuple[float, float]) -> None:
            await vm.touch.tap(width * key[0], height * key[1])

        await phone.lock()
        await phone.wake()
        await vm.screen.wait(RECORDING)
        await vm.screen.screenshot("call-recording-locked")
        # Finds the pad only if the card leaves all its digits free.
        await phone.pin_pad()

        async def shows_open() -> bool | None:
            return "Muted" not in await vm.screen.text() or None

        await vm.screen.wait("Muted")
        await touch(MUTE)
        await ims.until_switched(call, muted=False, recording=True)
        # The button turns round what the card shows, which follows imsd.
        await vm.until("the card of an open call", shows_open, 20)
        await touch(MUTE)
        await ims.until_switched(call, muted=True, recording=True)
        await touch(STOP_RECORDING)
        await ims.until_switched(call, muted=True, recording=False)
        await touch(HANG_UP)
        await ims.until(call, None)

        # The next call starts open.
        call = await ims.rings(FRIEND)
        await vm.screen.wait("Incoming call")
        await touch(ANSWER)
        await ims.until(call, "active")
        await ims.until_switched(call, muted=False, recording=False)
        await phone.home()
    await ims.hangs_up(call)
    await ims.runs(False)
    await phone.close_all()
