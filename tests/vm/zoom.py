"""Two fingers magnify no app until Zoom mode says so, and always magnify a web page."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_desk import SHELL
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

PAGE = "http://127.0.0.1/one"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
    ratio = await phone.desk.js("devicePixelRatio")

    async def scale(window: str) -> float:
        found: float = await phone.desk.js("visualViewport.scale", window)
        return found

    async def pinch(window: str, start: float, end: float) -> float:
        """The page's scale after two fingers went from *start* to *end* page pixels apart."""
        size = await phone.desk.js("[innerWidth, innerHeight]")
        middle = (size[0] * ratio / 2, size[1] * ratio / 2)
        await vm.touch.pinch(middle, start * ratio, end * ratio, angle=90)
        await anyio.sleep(0.5)
        assert (shell := await scale(SHELL)) == 1, (
            f"the shell is magnified {shell} times"
        )
        return await scale(window)

    await phone.close_all()
    app = await phone.open_app("Messages")
    assert (now := await pinch(app.window, 100, 300)) == 1, f"off, yet {now}"

    await phone.zoom_mode(True)
    assert (now := await pinch(app.window, 100, 300)) > 1.5, f"on, yet {now}"

    # Turned off over a magnified app, which must not stay so for good.
    await phone.zoom_mode(False)
    assert (now := await pinch(app.window, 350, 60)) == 1, f"pinched back, yet {now}"
    assert (now := await pinch(app.window, 100, 300)) == 1, f"off again, yet {now}"
    await phone.close_all()

    await phone.desk.run("open", PAGE)

    async def in_front() -> str | None:
        rows = await phone.desk.windows()
        return next(
            (r["id"] for r in rows if r["focused"] and r["title"] in PAGE), None
        )

    page = await vm.until("the page in front", in_front, 20)
    await anyio.sleep(1)
    assert (now := await pinch(page, 100, 300)) > 1.5, f"a web page, yet {now}"
    await phone.close_all()
