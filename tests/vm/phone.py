"""The phone shell under a finger: apps, Home, Recents, the shade and the keyboard.

Every step is a touch on the guest's touchscreen, at the place the shell's
page says the element is. What came of it is read from the shell's state and,
for the keyboard, from what the app got.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machine, Machines

NOTES = "/home/alice/notes"


async def tap(desk: Desk, role: str, name: str, first: bool = False) -> None:
    await desk.vm.touch.tap(*(await desk.wait(role, name, first=first)).at)


async def open_app(desk: Desk, name: str) -> None:
    """From home, through the drawer."""
    count = len((await desk.state())["windows"])
    await tap(desk, "button", "All apps")
    await desk.shows("the drawer open", lambda s: s["drawer"] == 1)
    await tap(desk, "button", name, first=True)
    await desk.shows(
        f"{name} in front",
        lambda s: len(s["windows"]) == count + 1 and not s["home"] and s["drawer"] == 0,
    )


async def go_home(desk: Desk) -> None:
    await tap(desk, "button", "Home, or hold for extensions")
    await desk.shows("home", lambda s: s["home"])


async def shade(desk: Desk) -> None:
    """A finger pulls it down from the top edge, and pushes it up."""
    width, height = desk.vm.screen.size
    await desk.vm.touch.swipe((width / 2, 2), (width / 2, height * 0.7))
    await desk.shows("the shade open", lambda s: s["shade"] == 1)
    await tap(desk, "button", "Close the notification center")
    await desk.shows("the shade shut", lambda s: s["shade"] == 0)


async def keyboard(desk: Desk) -> None:
    """In front: Notes. Its keyboard comes with it."""
    await desk.wait("button", "Hide the keyboard")
    for key in "håj":
        await tap(desk, "button", key)
    await tap(desk, "button", "Return")

    async def typed() -> str | None:
        return await desk.vm.files.read_text(NOTES) or None

    text = await desk.vm.until("Notes to get a line", typed, 20)
    assert text == "håj\n", repr(text)


async def recents(desk: Desk) -> None:
    """Notes comes back from its card, and Clock's card closes it."""
    await tap(desk, "button", "Recents")
    await desk.shows("Recents", lambda s: s["recents"])
    await tap(desk, "button", "Close Clock")
    await desk.shows("one window left", lambda s: len(s["windows"]) == 1)
    await tap(desk, "listitem", "Notes")
    await desk.shows("Notes in front", lambda s: not s["home"] and not s["recents"])


async def test(vms: Machines) -> None:
    phone: Machine = vms.phone
    desk = Desk(phone)
    await desk.ready()
    await desk.shows("home", lambda s: s["home"])
    await shade(desk)
    await open_app(desk, "Notes")
    await keyboard(desk)
    await go_home(desk)
    await open_app(desk, "Clock")
    await recents(desk)
    await phone.screen.screenshot("phone")
