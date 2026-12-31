"""An app has one window however often it is tapped, and Recents shows each once, whole."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

APPS = ("Phone", "Clock", "Messages")
"""An app module, a native app, and a module that stays in front."""

PAGES = tuple(f"http://127.0.0.1/{name}" for name in ("one", "two", "three"))
"""The page of the fake way to the internet, at three addresses."""

SHOWN = """({
  cards: [...document.querySelectorAll('.recents .card')].map((card) => card.getAttribute('aria-label')),
  offered: [...document.querySelectorAll('.recents .recent .label')].map((app) => app.textContent.trim()),
  stills: [...document.querySelectorAll('.recents .still')].map((still) => ({
    natural: still.naturalWidth / still.naturalHeight,
    drawn: still.clientWidth / still.clientHeight,
    fit: getComputedStyle(still).objectFit,
  })),
})"""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
    await phone.close_all()
    for name in APPS:
        first = await phone.open_app(name)
        again = await phone.open_app(name)
        assert again.window == first.window, f"{name} opened a second window"

    await phone.recents()

    async def drawn() -> dict[str, Any] | None:
        # A page's still. The guest has no GPU to take a native window's.
        shown: dict[str, Any] = await phone.desk.js(SHOWN)
        return shown if len(shown["stills"]) >= 2 else None

    async def evidence() -> str:
        return f"Recents shows {await phone.desk.js(SHOWN)}"

    shown = await vm.until("two stills", drawn, 10, evidence=evidence)
    assert shown["cards"] == list(reversed(APPS)), shown
    assert not set(shown["offered"]) & set(APPS), shown
    for still in shown["stills"]:
        assert still["fit"] == "fill", shown
        assert abs(still["drawn"] - still["natural"]) < 0.01, shown
    await phone.close_all()

    # Closed, they are what it offers.
    await phone.recents()
    offered = (await phone.desk.js(SHOWN))["offered"]
    assert offered[: len(APPS)] == list(reversed(APPS)), offered
    await phone.home()

    # A page that the next one covers, not Home, leaves its picture as well.
    for page in PAGES:
        await phone.desk.run("open", page)

        async def in_front(url: str = page) -> bool | None:
            rows = await phone.desk.windows()
            return any(r["focused"] and r["title"] in url for r in rows) or None

        await vm.until(f"{page} in front", in_front, 20, 0.2)
        await anyio.sleep(1)
    await phone.recents()

    async def pictured() -> bool | None:
        shown = await phone.desk.js(SHOWN)
        return len(shown["stills"]) == len(shown["cards"]) == len(PAGES) or None

    await vm.until("a picture on each card", pictured, 10, evidence=evidence)
    await phone.close_all()
