"""The PIN pad counts every key, however a finger presses it: a digit that is lost keeps the phone locked."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines


async def test(vms: Machines) -> None:
    vm = vms.phone
    screen = vm.controls.screen
    if screen is None or screen.capture is not None:
        # On the host's GPU nothing takes a picture of a locked desk.
        return
    phone = Phone(vm)

    async def locked_pad() -> dict[str, tuple[float, float]]:
        await phone.lock()
        await phone.wake()
        keys = await phone.pin_pad()
        await phone.lit()
        return keys

    async def unlocked(how: str) -> None:
        await phone.desk.shows_status(f"unlocked, {how}", lambda s: not s["locked"])

    first, second, third, last = tuple(phone.pin)

    keys = await locked_pad()
    for digit in (first, second, third):
        await vm.touch.tap(*keys[digit])
    await vm.touch.long_press(*keys[last], seconds=0.8)
    await unlocked("the last key held")

    keys = await locked_pad()
    for digit in (first, second):
        await vm.touch.tap(*keys[digit])
    async with vm.touch.hand() as hand:
        (left,) = await hand.place(keys[third])
        await anyio.sleep(0.05)
        (right,) = await hand.place(keys[last])
        await hand.lift(left)
        await hand.lift(right)
    await unlocked("the last two keys under two thumbs")
