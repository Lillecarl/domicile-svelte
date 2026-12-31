"""A button counts one press of a finger, however long it stays and whatever another finger does."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

TOGGLES = ("Rotate the screen with the phone", "Do not disturb")
"""Two of the shade's, on or off at once."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)

    async def states() -> list[bool]:
        return [
            await phone.desk.js(
                f"document.querySelector('[aria-label=\"{name}\"]').ariaPressed === 'true'"
            )
            for name in TOGGLES
        ]

    async def turned(what: str, wanted: list[bool]) -> None:
        async def check() -> bool | None:
            return await states() == wanted or None

        async def evidence() -> str:
            return f"{TOGGLES} are {await states()}, not {wanted}"

        await vm.until(what, check, 10, evidence=evidence)
        # A second click would turn it back.
        await anyio.sleep(0.5)
        if await states() != wanted:
            raise AssertionError(f"{what}: pressed twice")

    await phone.open_shade()
    one, two = [(await phone.desk.wait("button", name)).at for name in TOGGLES]
    first, second = await states()

    await vm.touch.tap(*one)
    await turned("a tap", [not first, second])

    await vm.touch.long_press(*one, seconds=0.8)
    await turned("a hold", [first, second])

    async with vm.touch.hand() as hand:
        (left,) = await hand.place(one)
        await anyio.sleep(0.05)
        (right,) = await hand.place(two)
        await hand.lift(left)
        await hand.lift(right)
    await turned("two thumbs", [not first, not second])

    async with vm.touch.hand() as hand:
        (left,) = await hand.place(one)
        await anyio.sleep(0.05)
        (right,) = await hand.place(two)
        await hand.lift(right)
        await hand.lift(left)
    await turned("two thumbs, the last one up first", [first, second])
    await phone.close_shade()
