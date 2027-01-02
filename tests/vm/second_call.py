"""A second call beside the first: it buzzes, and is declined, answered or left to ring; the first waits on hold."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import CallState, Feedback, Ims, Modem
from domicile_phone import DECLINE, HANG_UP, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FIRST, SECOND, THIRD = "+46701111111", "+46702222222", "+46703333333"
RING = "phone-incoming-call"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem, ims, feedback = Phone(vm), Modem(vm), Ims(vm), Feedback(vm)

    async def buzzed(before: int) -> None:
        async def once_more() -> bool | None:
            return (await feedback.heard()).count(RING) > before or None

        await vm.until("a buzz for the second call", once_more, 20, 0.2)
        await feedback.until_rings(False)

    await phone.close_all()
    first = await modem.rings(FIRST)
    dialer = await phone.opened("Phone")
    await dialer.tap("Answer")
    await modem.until(first, CallState.ACTIVE)
    await feedback.until_rings(False)

    rings = (await feedback.heard()).count(RING)
    second = await modem.rings(SECOND)
    await dialer.shows("Call waiting")
    await buzzed(rings)
    await dialer.tap("Decline")
    await modem.until(second, CallState.OVER)
    await modem.until(first, CallState.ACTIVE)

    second = await modem.rings(SECOND)
    await dialer.shows("Call waiting")
    await dialer.tap("Answer")
    await modem.until(second, CallState.ACTIVE)
    await modem.until(first, CallState.HELD)
    await dialer.tap("Swap")
    await modem.until(first, CallState.ACTIVE)
    await modem.until(second, CallState.HELD)
    await dialer.tap("Hang up")
    await modem.until(first, CallState.OVER)
    await dialer.tap("Resume")
    await modem.until(second, CallState.ACTIVE)

    # The first ends by itself: the one that waited rings.
    third = await modem.rings(THIRD)
    await dialer.shows("Call waiting")
    await modem.hangs_up(second)
    await feedback.until_rings(True)
    await dialer.tap("Answer")
    await modem.until(third, CallState.ACTIVE)
    await feedback.until_rings(False)
    await dialer.tap("Hang up")
    await modem.until(third, CallState.OVER)

    # One on the modem in a call over IMS.
    await ims.runs()
    call = await ims.rings(FIRST)
    await dialer.tap("Answer")
    await ims.until(call, "active")
    rings = (await feedback.heard()).count(RING)
    second = await modem.rings(SECOND)
    await dialer.shows("Incoming call")
    await buzzed(rings)
    await dialer.tap("Decline")
    await modem.until(second, CallState.OVER)
    await ims.until(call, "active")

    # Two over IMS: the second waits; Answer holds the first.
    rings = (await feedback.heard()).count(RING)
    second = await ims.rings(SECOND)
    await dialer.shows("Call waiting")
    await buzzed(rings)
    await dialer.tap("Decline")
    await ims.until(second, None)
    await ims.until(call, "active")
    second = await ims.rings(SECOND)
    await dialer.shows("Call waiting")
    await dialer.tap("Answer")
    await ims.until(second, "active")
    await ims.until(call, "held")
    await dialer.tap("Swap")
    await ims.until(call, "active")
    await ims.until(second, "held")
    # The one on ends: the held one stays held until Resume.
    await dialer.tap("Hang up")
    await ims.until(call, None)
    await ims.until(second, "held")
    await dialer.tap("Resume")
    await ims.until(second, "active")
    # The one on ends by itself: the one that waited rings.
    third = await ims.rings(THIRD)
    await dialer.shows("Call waiting")
    await ims.hangs_up(second)
    await ims.until(third, "incoming")
    await feedback.until_rings(True)
    await dialer.tap("Answer")
    await ims.until(third, "active")
    await feedback.until_rings(False)
    await dialer.tap("Hang up")
    await ims.until(third, None)
    await ims.runs(False)
    await phone.close_all()

    # On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is None or device.capture is not None:
        return
    width, height = vm.screen.size
    first = await modem.rings(FIRST)
    dialer = await phone.opened("Phone")
    await dialer.tap("Answer")
    await modem.until(first, CallState.ACTIVE)
    await phone.lock()
    await phone.wake()
    second = await modem.rings(SECOND)
    await vm.screen.wait("Incoming call")
    await vm.touch.tap(width * DECLINE[0], height * DECLINE[1])
    await modem.until(second, CallState.OVER)
    await modem.until(first, CallState.ACTIVE)
    await vm.screen.wait("On a call")
    await vm.touch.tap(width * HANG_UP[0], height * HANG_UP[1])
    await modem.until(first, CallState.OVER)
    await phone.home()
    await phone.close_all()
