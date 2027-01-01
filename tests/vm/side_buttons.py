"""The mouse's back and forward buttons go through a browser window's history, unless its page keeps them."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

FIRST = "http://127.0.0.1:8000/first.html"


async def test(vms: Machines) -> None:
    pc = vms.pc
    desk = Desk(pc)
    await desk.ready()
    await pc.net.wait_listening(8000)

    async def pages() -> dict[str, str]:
        return {
            str(row["title"]): str(row["id"])
            for row in await desk.windows()
            if str(row["url"]).startswith("http://127.0.0.1:8000/")
        }

    async def shows(title: str) -> str:
        """Until the one page is *title*; its window."""

        async def there() -> str | None:
            return (await pages()).get(title)

        async def evidence() -> str:
            return f"the pages are {await pages()}"

        return await pc.until(f"the page {title!r}", there, 20, 0.2, evidence)

    async def place(window: str, name: str) -> tuple[int, int]:
        left, top, right, bottom = await desk.element(window, name)
        at = await desk.front()
        return round(at.x + (left + right) / 2), round(at.y + (top + bottom) / 2)

    async def follow(window: str, link: str) -> None:
        # By hand: Chromium's back step leaves out a page that nobody touched.
        await pc.screen.click(*await place(window, link))

    async def press(button: str) -> None:
        at = await desk.front()
        await desk.run("pointer", f"{round(at.x) + 400},{round(at.y) + 400}", button)

    await desk.run("open", FIRST)
    window = await shows("First")
    await follow(window, "To the second")
    await shows("Second")
    await press("back-click")
    await shows("First")
    await press("forward-click")
    await shows("Second")

    await follow(window, "To the last")
    await shows("Keeps 0")
    await press("back-click")
    await shows("Keeps 1")
    await press("forward-click")
    await shows("Keeps 2")
    await desk.run("close-window", "--window", window)
