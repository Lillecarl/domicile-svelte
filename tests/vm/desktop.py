"""The desktop shell under a mouse and a keyboard: apps from the launcher, moved
between with a relative mouse, and closed with an absolute one.

Most steps use the absolute one, which is at a place in one call. Domicile
handles the two in different code, so each presses a button here.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machine, Machines

NOTES = "/home/alice/notes"


async def click(desk: Desk, role: str, name: str) -> None:
    x, y = (await desk.wait(role, name)).at
    await desk.vm.screen.click(round(x), round(y))


async def push(desk: Desk, role: str, name: str) -> None:
    """:func:`click` with the relative mouse, from the corner that stops it."""
    x, y = (await desk.wait(role, name)).at
    mouse = desk.vm.mouse
    await mouse.move(-10_000, -10_000)
    await mouse.move(round(x), round(y), seconds=0.3)
    await mouse.click()


async def focused(desk: Desk, titles: list[str], front: str | None) -> None:
    """These windows are open, in any order, and *front* has the keyboard."""

    async def met() -> bool | None:
        windows = await desk.windows()
        return (
            sorted(window["title"] for window in windows) == sorted(titles)
            and [window["title"] for window in windows if window["focused"]]
            == ([front] if front else [])
        ) or None

    async def evidence() -> str:
        return str(await desk.windows())

    await desk.vm.until(
        f"windows {titles}, {front} in front", met, 20, poll=0.2, evidence=evidence
    )


async def launch(desk: Desk, name: str) -> None:
    await desk.vm.screen.send_key("meta_l-d")
    await desk.wait("combobox", "Run an app, or open a file or an address")
    await desk.vm.screen.send_chars(name.lower())
    await desk.wait("option", name, first=True)
    await desk.vm.screen.send_key("ret")


async def test(vms: Machines) -> None:
    pc: Machine = vms.pc
    desk = Desk(pc)
    await desk.ready()

    await launch(desk, "Notes")
    await focused(desk, ["Notes"], "Notes")
    await pc.screen.send_chars("hi there\n")

    async def typed() -> str | None:
        return await pc.files.read_text(NOTES) or None

    text = await pc.until("Notes to get a line", typed, 20)
    assert text == "hi there\n", repr(text)

    # The launcher's calculator copies its result for any app.
    await pc.screen.send_key("meta_l-d")
    await desk.wait("combobox", "Run an app, or open a file or an address")
    await pc.screen.send_chars("6*7+4000")
    await desk.wait("option", "= 4042 Copy the result")
    await pc.screen.screenshot("calculator")
    await pc.screen.send_key("ret")
    await focused(desk, ["Notes"], "Notes")

    async def pasted() -> bool | None:
        await pc.screen.send_key("ctrl-shift-v")
        await pc.screen.send_key("ret")
        return "4042" in await pc.files.read_text(NOTES) or None

    async def notes() -> str:
        return repr(await pc.files.read_text(NOTES))

    await pc.until("the result in Notes", pasted, 20, 1, notes)

    await launch(desk, "Clock")
    await focused(desk, ["Notes", "Clock"], "Clock")
    await push(desk, "button", "The column to the left")
    await focused(desk, ["Notes", "Clock"], "Notes")
    await pc.screen.screenshot("desktop")
    await click(desk, "button", "Close the window")
    await focused(desk, ["Clock"], "Clock")
