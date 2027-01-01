"""The largest text from the config: the desktop shell wears it at once, and every word still fits."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

CONFIG = "/etc/domicile/vm.json"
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

    await wears("1")
    config["shell_options"]["textScale"] = 1.5
    # A link into the store: removed, not written through.
    await pc.files.remove(CONFIG)
    await pc.files.write_text(CONFIG, json.dumps(config))
    await wears("1.5")
    size = await desk.js("getComputedStyle(document.body).fontSize")
    assert size == "19.5px", size
    await desk.text_fits("the bar")

    await pc.screen.send_key("meta_l-d")
    await desk.wait("combobox", "Run an app, or open a file or an address")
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
