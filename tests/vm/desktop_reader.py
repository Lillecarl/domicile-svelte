"""A screen reader that starts while the desktop runs reads the shell, and so does one that starts with an app in front. Its own keys reach it and nothing else."""

from __future__ import annotations

import re
import signal
from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

LOG = "/home/alice/orca.log"
ASKED = "/home/alice/orca-keys.log"
BUS = {
    "XDG_RUNTIME_DIR": "/run/user/1000",
    "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/1000/bus",
}
SPOKEN = re.compile(r"SPEECH DISPATCHER: Speaking '(?P<text>.*)'")
"""One line of Orca's log for each text it gives to the voice, in SSML: ``Speaking '<speak>Close</speak>'``, not ``Speaking rate``."""

TIME = r"^\d\d:\d\d:\d\d [AP]M$"
"""Orca's answer to Insert+T, such as ``02:01:12 AM``, and not the bar's clock, ``2027-01-02 02:01:12``, which it may read by itself."""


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
        await hears_like(re.escape(text))

    async def hears_like(pattern: str) -> None:
        async def heard() -> bool | None:
            return any(re.search(pattern, line) for line in await said()) or None

        async def evidence() -> str:
            return f"Orca said {await said()}"

        await pc.until(f"Orca says {pattern!r}", heard, 20, 0.5, evidence)

    async def launcher() -> None:
        await pc.screen.send_key("meta_l-d")
        await desk.wait("combobox", "Run an app, or open a file or an address")

    async def asked() -> bool | None:
        return '"SetKeyGrabs"' in await pc.files.read_text(ASKED) or None

    async def typed() -> str:
        return str(await desk.js("document.querySelector('[role=combobox]').value"))

    async def only_x_typed() -> bool | None:
        return await typed() == "x" or None

    async def in_front() -> bool | None:
        rows = await desk.windows()
        return any("letters" in str(r).lower() and r["focused"] for r in rows) or None

    for turn in ("bare", "app"):
        if turn == "app":
            # Orca asks about the active window alone, and here that is not the shell's.
            await launcher()
            await pc.screen.send_chars("Letters\n")
            await pc.until("the app in front", in_front, 20, 0.2)
        for log in (LOG, ASKED):
            if await pc.files.exists(log):
                await pc.files.remove(log)
        watch = "exec busctl --user --json=short monitor org.freedesktop.a11y.Manager"
        await pc.units.run(
            f"orca-keys-{turn}",
            ["/run/current-system/sw/bin/sh", "-c", f"{watch} > {ASKED}"],
            user="alice",
            env=BUS,
        )
        await pc.files.wait(ASKED)
        await pc.units.run(
            f"orca-{turn}",
            ["/run/current-system/sw/bin/orca", "--debug-file", LOG],
            user="alice",
            env={
                **BUS,
                "HOME": "/home/alice",
                "WAYLAND_DISPLAY": "wayland-1",
            },
        )
        # Its own greeting: it listens from here on.
        await hears("Screen reader on")
        await launcher()
        await hears("Run an app, or open a file or an address")
        # Orca listens from its greeting on, and says which keys it takes a
        # second later: until then a key of its own is typed too.
        await pc.until("Orca asks for its keys", asked, 20, 0.2)
        # Its command for the time, in a field that would take the letter.
        before = await said()
        assert not any(re.search(TIME, line) for line in before), before
        await pc.screen.send_key("insert-t")
        await hears_like(TIME)
        await pc.screen.send_chars("x")
        await pc.until(
            "only the letter without Insert is typed", only_x_typed, 10, 0.2, typed
        )
        await pc.screen.send_key("esc")
        if turn == "app":
            await hears("Letters")
        await pc.units.stop(f"orca-{turn}.service", wait=20)
        await pc.units.stop(f"orca-keys-{turn}.service", wait=20)

    (app,) = await pc.proc.find(command="letters-wrapped")
    await pc.proc.signal(app["pid"], signal.SIGTERM)
