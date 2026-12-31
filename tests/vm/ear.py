"""A call held to the ear: the screen goes off, a cheek presses nothing, and away from the ear it is back."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_fakes import CallState, Modem
from domicile_phone import ANSWER, HANG_UP, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND = "+46701234567"

GRACE = 1.5
"""Seconds until a touch lights a screen that went off: Domicile takes none in the first."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)

    async def screen(on: bool, why: str) -> None:
        await phone.desk.shows_status(why, lambda s: s["screens_off"] is not on)

    await phone.close_all()
    # Before the call the sensor is nobody's.
    await vm.motion.near()
    call = await modem.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await vm.motion.away()
    await dialer.tap("Answer")
    await modem.until(call, CallState.ACTIVE)

    left, top, right, bottom = await phone.desk.element(dialer.window, "Hang up")
    window = await phone.desk.front()
    hang_up = (window.x + (left + right) / 2, window.y + (top + bottom) / 2)

    await vm.motion.near()
    await screen(False, "dark at the ear")
    # At once, which lights nothing; and later, which lights the screen for a moment.
    await vm.touch.tap(*hang_up)
    for _ in range(2):
        await anyio.sleep(GRACE)
        await vm.touch.tap(*hang_up)
        await vm.touch.tap(*hang_up)
        await screen(False, "dark after a cheek's touches")
    assert (await modem.calls())[call][1] is CallState.ACTIVE, "a cheek hung up"
    await vm.motion.away()
    await screen(True, "lit away from the ear")
    assert not (await phone.desk.status())["locked"], "locked at the ear"

    # On the loudspeaker a hand over the sensor means nothing.
    await dialer.tap("Speaker")
    await vm.motion.near()

    async def dark() -> bool | None:
        return (await phone.desk.status())["screens_off"] or None

    await vm.never("dark on the loudspeaker", dark, 3)
    await dialer.tap("Speaker")
    await screen(False, "dark on the earpiece again")

    # The other end hangs up: the screen says so, and the phone is still open.
    await modem.hangs_up(call)
    await screen(True, "lit after the call")
    assert not (await phone.desk.status())["locked"], "locked after the call"
    await vm.motion.away()

    # The same on the locked phone. On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is not None and device.capture is None:
        width, height = vm.screen.size
        hang_up = (width * HANG_UP[0], height * HANG_UP[1])
        await phone.lock()
        call = await modem.rings(FRIEND)
        await screen(True, "lit by the call")
        await vm.screen.wait("Incoming call")
        await vm.touch.tap(width * ANSWER[0], height * ANSWER[1])
        await modem.until(call, CallState.ACTIVE)
        await vm.motion.near()
        await screen(False, "dark at the ear, locked")
        await anyio.sleep(GRACE)
        await vm.touch.tap(*hang_up)
        await vm.touch.tap(*hang_up)
        await screen(False, "dark after a cheek's touches, locked")
        assert (await modem.calls())[call][1] is CallState.ACTIVE, "a cheek hung up"
        await vm.motion.away()
        await screen(True, "lit away from the ear, locked")
        await vm.touch.tap(*hang_up)
        await modem.until(call, CallState.OVER)
        assert (await phone.desk.status())["locked"], "a call unlocked the phone"
    await phone.close_all()
