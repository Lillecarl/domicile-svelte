"""Texts and calls reach the person: with Messages and Phone closed, and on the locked phone."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import CallState, Feedback, Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND = "+46701234567"

ANSWER = (0.65, 0.932)
HANG_UP = (0.5, 0.932)
"""On the locked phone's call card, in parts of the screen: OCR does not read dark text on a bright button."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem, feedback = Phone(vm), Modem(vm), Feedback(vm)
    await phone.close_all()

    await modem.texts(FRIEND, "are you there")
    # Not found by OCR: a toast is gone before it has read the screen.
    await phone.press(f"Messages · now {FRIEND} are you there")
    messages = await phone.opened("Messages")
    await messages.shows("are you there")
    await messages.tap("Text message")
    await phone.type_text("yes")
    await messages.tap("Send")
    await messages.shows("yes")

    async def sent() -> bool | None:
        return await modem.sent() == [(FRIEND, "yes")] or None

    await vm.until("the reply on the network", sent, 20)

    await phone.home()
    call = await modem.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await feedback.until_rings(True)
    await vm.screen.screenshot("rings")
    await dialer.tap("Answer")
    await modem.until(call, CallState.ACTIVE)
    await feedback.until_rings(False)
    await modem.hangs_up(call)
    # The app forgets a call that is over, and logs it.
    await dialer.tap("Recents")
    await dialer.shows(FRIEND)

    # On the host's GPU nothing takes a picture of a locked desk.
    width, height = vm.screen.size

    async def card(button: tuple[float, float]) -> None:
        await vm.touch.tap(width * button[0], height * button[1])

    screen = vm.controls.screen
    if screen is not None and screen.capture is None:
        await phone.lock()
        call = await modem.rings(FRIEND)
        await phone.desk.shows_status(
            "the call lights the locked phone", lambda s: not s["screens_off"]
        )
        await feedback.until_rings(True)
        await vm.screen.wait("Incoming call")
        await vm.screen.screenshot("rings-locked")
        await card(ANSWER)
        await modem.until(call, CallState.ACTIVE)
        await feedback.until_rings(False)
        await vm.screen.screenshot("talks-locked")
        await card(HANG_UP)
        await modem.until(call, CallState.OVER)
        assert (await phone.desk.status())["locked"]
    await phone.close_all()
