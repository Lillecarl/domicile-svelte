"""Calls over IMS, through imsd: they ring, are answered and dialed as the modem's are, and end with it."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Feedback, Ims, Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND = "+46701234567"
SHOP = "505"

ANSWER = (0.65, 0.932)
HANG_UP = (0.5, 0.932)
"""On the locked phone's call card, in parts of the screen, as in calls.py."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, ims, modem, feedback = Phone(vm), Ims(vm), Modem(vm), Feedback(vm)
    await phone.close_all()
    await ims.runs()

    call = await ims.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await feedback.until_rings(True)
    await dialer.tap("Answer")
    await ims.until(call, "active")
    await feedback.until_rings(False)
    await dialer.tap("Keypad")
    await dialer.tap("Hide keypad")
    await dialer.tap("Keypad")
    await ims.hangs_up(call)

    # The call's own page has a Keypad too: Recents says that it is gone.
    await dialer.tap("Recents")
    await dialer.tap("Keypad")
    for digit in SHOP:
        await dialer.tap(digit)
    await dialer.tap("Call")

    async def dialed() -> str | None:
        return next(
            (
                each
                for each, (number, _) in (await ims.calls()).items()
                if number == SHOP
            ),
            None,
        )

    call = await vm.until(f"imsd dials {SHOP}", dialed, 20)
    on_modem = [number for number, _ in (await modem.calls()).values()]
    assert SHOP not in on_modem, "the modem dialed too"
    await ims.picks_up(call)
    # The tones were opened for the call before, not for this one.
    await dialer.shows("Speaker")
    await dialer.tap("Hang up")
    await ims.until(call, None)

    width, height = vm.screen.size
    screen = vm.controls.screen
    # On the host's GPU nothing takes a picture of a locked desk.
    if screen is not None and screen.capture is None:
        await phone.lock()
        call = await ims.rings(FRIEND)
        await phone.desk.shows_status(
            "the call lights the locked phone", lambda s: not s["screens_off"]
        )
        await feedback.until_rings(True)
        await vm.screen.wait("Incoming call")
        await vm.touch.tap(width * ANSWER[0], height * ANSWER[1])
        await ims.until(call, "active")
        await feedback.until_rings(False)
        await vm.touch.tap(width * HANG_UP[0], height * HANG_UP[1])
        await ims.until(call, None)

    # imsd says nothing as it dies: the call it had must not ring on.
    await phone.home()
    await ims.rings(FRIEND)
    await feedback.until_rings(True)
    await ims.runs(False)
    await feedback.until_rings(False)
    await phone.close_all()
