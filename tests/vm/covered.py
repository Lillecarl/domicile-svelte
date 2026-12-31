"""An app that Home, Recents or another app covers all but stops, and runs again in front."""

from __future__ import annotations

from typing import TYPE_CHECKING, Final

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

    from vivarium_runner import Machines

BUSY_LOG: Final = "/home/alice/busy.log"
SECONDS: Final = 4
COVERED_MOST: Final = 3
"""Frames a second. The desk still lets a covered window draw one."""
SHOWN_LEAST: Final = 10
"""Frames a second, on the busiest host."""

COUNT_PAGE_FRAMES: Final = """(() => {
  window.testFrames = 0;
  const each = () => { window.testFrames++; requestAnimationFrame(each); };
  each();
})()"""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)

    async def busy_frames() -> int:
        # A client attaches a buffer for each frame.
        done = await vm.execute(f"grep -c 'wl_surface.*attach' {BUSY_LOG}")
        return int(done.stdout)

    nfc = await phone.open_app("NFC")
    await phone.desk.js(COUNT_PAGE_FRAMES, nfc.window)

    async def page_frames() -> int:
        return int(await phone.desk.js("window.testFrames", nfc.window))

    async def rate(count: Callable[[], Awaitable[int]]) -> float:
        first, since = await count(), anyio.current_time()
        await anyio.sleep(SECONDS)
        return (await count() - first) / (anyio.current_time() - since)

    async def covers(what: str) -> None:
        # The page that goes draws until its picture is taken, two seconds at most.
        await anyio.sleep(2.5)
        native, page = await rate(busy_frames), await rate(page_frames)
        print(f"under {what}: the native app {native:.1f}/s, the page {page:.1f}/s")
        assert native <= COVERED_MOST, f"{native} frames a second under {what}"
        assert page <= COVERED_MOST, f"{page} page frames a second under {what}"

    assert (shown := await rate(page_frames)) >= SHOWN_LEAST, shown
    busy = await phone.open_app("Busy")
    assert (shown := await rate(busy_frames)) >= SHOWN_LEAST, shown
    await phone.home()
    await covers("Home")
    await phone.recents()
    await covers("Recents")
    await vm.screen.screenshot("covered-recents")
    await busy.show()
    assert (shown := await rate(busy_frames)) >= SHOWN_LEAST, shown
    await phone.open_app("Clock")
    await covers("another app")
    await phone.close_all()
