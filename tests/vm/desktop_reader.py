"""A screen reader that starts while the desktop runs reads the shell, and so does one that starts with an app in front."""

from __future__ import annotations

import re
import signal
from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

LOG = "/home/alice/orca.log"
SPOKEN = re.compile(r"SPEECH DISPATCHER: Speaking '(?P<text>.*)'")
"""One line of Orca's log for each text it gives to the voice, in SSML: ``Speaking '<speak>Close</speak>'``, not ``Speaking rate``."""


async def test(vms: Machines) -> None:
    pc = vms.pc
    desk = Desk(pc)
    await desk.ready()

    async def said() -> list[str]:
        if not await pc.files.exists(LOG):
            return []
        log = await pc.files.read_text(LOG)
        return [re.sub(r"<[^>]*>", "", text) for text in SPOKEN.findall(log)]

    async def hears(text: str) -> None:
        async def heard() -> bool | None:
            return any(text in line for line in await said()) or None

        async def evidence() -> str:
            return f"Orca said {await said()}"

        await pc.until(f"Orca says {text!r}", heard, 20, 0.5, evidence)

    async def launcher() -> None:
        await pc.screen.send_key("meta_l-d")
        await desk.wait("combobox", "Run an app, or open a file or an address")

    async def in_front() -> bool | None:
        rows = await desk.windows()
        return any("letters" in str(r).lower() and r["focused"] for r in rows) or None

    for turn in ("bare", "app"):
        if turn == "app":
            # Orca asks about the active window alone, and here that is not the shell's.
            await launcher()
            await pc.screen.send_chars("Letters\n")
            await pc.until("the app in front", in_front, 20, 0.2)
        if await pc.files.exists(LOG):
            await pc.files.remove(LOG)
        await pc.units.run(
            f"orca-{turn}",
            ["/run/current-system/sw/bin/orca", "--debug-file", LOG],
            user="alice",
            env={
                "HOME": "/home/alice",
                "XDG_RUNTIME_DIR": "/run/user/1000",
                "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/1000/bus",
                "WAYLAND_DISPLAY": "wayland-1",
            },
        )
        # Its own greeting: it listens from here on.
        await hears("Screen reader on")
        await launcher()
        await hears("Run an app, or open a file or an address")
        await pc.screen.send_key("esc")
        if turn == "app":
            await hears("Letters")
        await pc.units.stop(f"orca-{turn}.service", wait=20)

    (app,) = await pc.proc.find(command="letters-wrapped")
    await pc.proc.signal(app["pid"], signal.SIGTERM)
