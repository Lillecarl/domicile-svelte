"""A finger in from each edge does what that edge, as the person sees it, is for: upright, and turned either way."""

from __future__ import annotations

from typing import TYPE_CHECKING, Final

from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

EDGE: Final = 2
"""Pixels from the edge that a finger starts at."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
    await phone.close_all()

    # The one shown last first, as the shell keeps them. With three, left and right lead to different ones.
    order = [(await phone.open_app(name)).window for name in ("Notes", "Clock", "Taps")]
    order.reverse()

    async def leads_to(window: str, edge: str) -> None:
        async def there() -> bool | None:
            rows = await phone.desk.windows()
            return any(row["id"] == window and row["focused"] for row in rows) or None

        async def evidence() -> str:
            return f"the windows are {await phone.desk.windows()}, last shown first {order}"

        await vm.until(f"the next app from the {edge} edge", there, 10, 0.2, evidence)
        order.remove(window)
        order.insert(0, window)

    for position in ("normal", "left-up", "right-up"):
        if position != "normal":
            await phone.turn(position)
        width, height = vm.screen.size
        middle, half = height / 2, width / 2

        await vm.touch.swipe((EDGE, middle), (width * 0.5, middle))
        await leads_to(order[1], f"left {position}")
        await vm.touch.swipe((width - EDGE, middle), (width * 0.5, middle))
        await leads_to(order[-1], f"right {position}")

        await phone.open_shade()
        await phone.close_shade()

        await vm.touch.swipe((half, height - EDGE), (half, height * 0.3))
        await phone.desk.shows(
            f"the apps pulled up {position}", lambda s: s["drawer"] == 1
        )
        await vm.screen.screenshot(f"edges-{position}")
        await phone.press("Back")
        await phone.desk.shows("the apps down again", lambda s: s["drawer"] == 0)

    await phone.turn("normal")
    await phone.close_all()
