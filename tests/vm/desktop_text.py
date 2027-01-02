"""The largest text from the config: the desktop shell and an open GTK app wear it at once, and every word still fits."""

from __future__ import annotations

import json
import signal
from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

CONFIG = "/etc/domicile/vm.json"
LETTERS = "/home/alice/letters"
"""Where the app Letters writes the width of its text."""
PANELS = "[...document.querySelectorAll('button[aria-expanded]')]"


async def test(vms: Machines) -> None:
    pc = vms.pc
    desk = Desk(pc)
    await desk.ready()
    given = await pc.files.resolve(CONFIG)
    config = json.loads(await pc.files.read_text(CONFIG))

    async def wears(scale: str) -> None:
        async def told() -> bool | None:
            return (await desk.tokens())["fonts"]["ui-text-scale"] == scale or None

        async def evidence() -> str:
            return f"the tokens are {(await desk.tokens())['fonts']}"

        await pc.until(f"text times {scale}", told, 20, 0.2, evidence)

    async def launcher() -> None:
        await pc.screen.send_key("meta_l-d")
        await desk.wait("combobox", "Run an app, or open a file or an address")

    async def letters(low: float, high: float) -> float:
        """The width of the app's text, once it is between these."""

        async def width() -> float | None:
            if not await pc.files.exists(LETTERS):
                return None
            now = float(await pc.files.read_text(LETTERS) or 0)
            return now if low < now < high else None

        async def evidence() -> str:
            return (await pc.execute(f"cat {LETTERS}")).stdout

        return await pc.until(f"text of {low} to {high}px", width, 20, 0.2, evidence)

    await wears("1")
    await launcher()
    await pc.screen.send_chars("Letters\n")
    normal = await letters(1, 10_000)
    config["shell_options"]["textScale"] = 1.5
    # A link into the store: removed, not written through.
    await pc.files.remove(CONFIG)
    await pc.files.write_text(CONFIG, json.dumps(config))
    await wears("1.5")
    await letters(1.4 * normal, 1.6 * normal)
    size = await desk.js("getComputedStyle(document.body).fontSize")
    assert size == "19.5px", size
    await desk.text_fits("the bar")

    await launcher()
    await desk.text_fits("the launcher")
    await pc.screen.screenshot("text-launcher")
    await pc.screen.send_key("esc")

    for at in range(int(await desk.js(f"{PANELS}.length"))):
        # By its place, not by a click: a narrow bar hides items.
        await desk.js(f"{PANELS}[{at}].click()")

        async def is_open(want: str, at: int = at) -> None:
            async def so() -> bool | None:
                now = await desk.js(f"{PANELS}[{at}]?.getAttribute('aria-expanded')")
                return now == want or None

            await pc.until(f"panel {at} expanded: {want}", so, 10, 0.1)

        await is_open("true")
        name = await desk.js("document.activeElement?.getAttribute('aria-label')")
        await desk.text_fits(f"panel {at}, {name}")
        await pc.screen.send_key("esc")
        await is_open("false")

    await pc.files.link(CONFIG, given)
    await wears("1")
    await letters(0.9 * normal, 1.1 * normal)
    # Nix wraps the program: the one that runs is `.letters-wrapped`.
    (app,) = await pc.proc.find(command="letters-wrapped")
    await pc.proc.signal(app["pid"], signal.SIGTERM)
    await pc.proc.wait_gone(app["pid"])
