"""A button counts one press of a finger, however long it stays and whatever another finger does."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

TOGGLES = ("Rotate the screen with the phone", "Do not disturb")
"""Two of the shade's, on or off at once."""

DRAGGED = """
window.dragged = 0;
addEventListener("dragstart", () => window.dragged++, true);
for (const image of document.querySelectorAll("button img")) {
  image.style.setProperty("-webkit-user-drag", "element");
}
"""
"""Lets a finger drag the icons, as it does an image in a page."""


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

    async def drawer() -> None:
        await phone.home()
        await phone.press("All apps")
        await phone.desk.shows("the drawer open", lambda s: s["drawer"] == 1)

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

    # A quick pull leaves no unseen glide that takes the next tap for its stop.
    await phone.home()
    home = await phone.desk.wait("button", "Home, or hold for extensions")
    width, height = vm.screen.size
    for pull in range(3):
        await vm.touch.swipe((width / 2, height * 0.6), (width / 2, height * 0.1))
        await phone.desk.shows("the drawer pulled up", lambda s: s["drawer"] == 1)
        await vm.touch.tap(*home.at)
        await phone.desk.shows(
            f"the drawer shut by the tap after pull {pull}",
            lambda s: s["drawer"] == 0,
            timeout=3,
        )

    # An icon is an image, which a finger that rests on it could drag instead.
    await phone.close_all()
    await drawer()
    history = await phone.desk.wait("button", "History", first=True)
    await vm.touch.long_press(*history.at, seconds=0.8)
    await phone.opened("History")
    await phone.close_all()

    # A drag that a finger starts once ended the whole desk, at the first or a later one.
    await drawer()
    history = await phone.desk.wait("button", "History", first=True)
    await phone.desk.js(DRAGGED)
    for count in range(1, 6):
        await vm.touch.long_press(*history.at, seconds=0.8)
        await anyio.sleep(0.2)
        assert (dragged := await phone.desk.js("window.dragged")) == count, dragged
    await phone.home()
