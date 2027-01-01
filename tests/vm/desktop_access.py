"""A screen reader and a tired eye can use the desktop shell: axe-core finds no serious fault on the bar, in the launcher or in a panel."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

PANELS = "[...document.querySelectorAll('button[aria-expanded]')]"


async def test(vms: Machines) -> None:
    pc = vms.pc
    desk = Desk(pc)
    await desk.ready()
    await desk.accessible("the bar")

    await pc.screen.send_key("meta_l-d")
    await desk.wait("combobox", "Run an app, or open a file or an address")
    await desk.accessible("the launcher")
    await pc.screen.send_key("esc")

    async def expanded(at: int) -> str:
        return str(await desk.js(f"{PANELS}[{at}]?.getAttribute('aria-expanded')"))

    count = int(await desk.js(f"{PANELS}.length"))
    assert count > 5, count
    for at in range(count):
        # By its place, not by a click: a narrow bar hides items.
        await desk.js(f"{PANELS}[{at}].click()")

        async def opened(at: int = at) -> bool | None:
            return await expanded(at) == "true" or None

        await pc.until(f"panel {at}", opened, 10, 0.1)
        name = await desk.js(
            f"{PANELS}[{at}].querySelector('[aria-label]')?.getAttribute('aria-label') ?? {PANELS}[{at}].textContent.trim()"
        )
        await desk.accessible(f"the panel of {name!r}")
        await pc.screen.send_key("esc")

        async def shut(at: int = at) -> bool | None:
            return await expanded(at) == "false" or None

        await pc.until(f"panel {at} shut", shut, 10, 0.1)
