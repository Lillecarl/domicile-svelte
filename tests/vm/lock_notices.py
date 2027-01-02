"""The locked phone shows as much of a notification as Settings lets it, buzzes once for a text, and the PIN pad stays where it is."""

from __future__ import annotations

import re
import shlex
from typing import TYPE_CHECKING

import anyio
from domicile_fakes import Feedback, Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

LOCK_SCREEN = "Lock screen Lock delay, PIN pad, calls and notifications while locked"
WHILE_LOCKED = (
    "Notifications while locked How much shows on the lock screen, and per app"
)
REST, NOTHING = "As the rest: App", "Nothing"
TITLE, TEXT = "App and title", "App, title, and text on a tap"
LINES = {
    REST: "",
    NOTHING: " The lock screen says nothing of it",
    TITLE: " Often who wrote, or the subject",
    TEXT: " Whoever holds the phone can read it",
}
"""What each choice says under its name."""
FRIEND = "+46701234567"
PIXELS = 3
"""How far OCR may put a key from where it had it before."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    device = vm.controls.screen
    if device is None or device.capture is not None:
        # On the host's GPU nothing takes a picture of a locked desk.
        return
    phone, modem, feedback = Phone(vm), Modem(vm), Feedback(vm)

    async def buzzes() -> int:
        return (await feedback.heard()).count("message-new-instant")

    async def notify(app: str, title: str, text: str) -> None:
        words = [app, "0", "", title, text, "0", "0", "-1"]
        await vm.succeed(
            f"busctl --user --machine={phone.desk.user}@.host -- call org.freedesktop.Notifications"
            " /org/freedesktop/Notifications org.freedesktop.Notifications Notify"
            f" 'susssasa{{sv}}i' {shlex.join(words)}"
        )

    async def shows(
        *wanted: str, hidden: tuple[str, ...]
    ) -> dict[str, tuple[float, float]]:
        """One picture with every one of *wanted* in it and none of *hidden*."""
        read = ""

        async def all_there() -> dict[str, tuple[float, float]] | None:
            nonlocal read
            lines = await phone.locked_lines()
            read = "\n".join(lines)
            return lines if all(re.search(each, read) for each in wanted) else None

        async def evidence() -> str:
            return f"{await vm.screen.screenshot()}, where OCR read:\n{read}"

        lines = await vm.until(
            f"{wanted} on the lock screen", all_there, 20, evidence=evidence
        )
        for each in hidden:
            assert not re.search(each, read), (
                f"{each!r} on the lock screen: {await evidence()}"
            )
        return lines

    async def choose(*choices: tuple[str, str, str]) -> None:
        """For each app: what its row says now, and what it says next."""
        # Settings opens again where it was left.
        await phone.close_all()
        await phone.open_settings(LOCK_SCREEN)
        await phone.press(WHILE_LOCKED)
        for app, now, choice in choices:
            await phone.press(f"{app} {now}")
            await phone.press(f"{choice}{LINES[choice]}", role="radio")
            await phone.desk.wait("button", f"{app} {choice}")
        await vm.screen.screenshot("lock-notices-settings")
        await phone.close_all()

    await phone.close_all()
    await phone.lock()
    await phone.wake()
    empty = await phone.pin_pad()
    await phone.home()

    # Its app alone, until something else is chosen.
    await phone.lock()
    await notify("Mail", "Lunch with Ann", "noon by the gate")
    await notify("Mail", "Dinner with Bob", "seven at home")
    await notify("Bank", "Card used", "in Lisbon")
    before = await buzzes()
    await modem.texts(FRIEND, "are you there")

    async def buzzed() -> bool | None:
        return await buzzes() > before or None

    await vm.until("a buzz for the text, while locked", buzzed, 10)
    await phone.wake()
    await shows(
        r"Mail.*2 new",
        "Bank",
        "Messages",
        hidden=("Lunch", "Dinner", "gate", "Card", "Lisbon", "4670", "there"),
    )
    pad = await phone.pin_pad()
    for digit in empty.keys() & pad.keys():
        moved = max(abs(a - b) for a, b in zip(empty[digit], pad[digit], strict=True))
        assert moved <= PIXELS, f"key {digit} moved by {moved} pixels"
    await phone.home()
    # The open phone posts its notification now, without a second buzz.
    await phone.open_shade()
    await phone.shows("are you there")
    await phone.close_shade()
    assert await buzzes() == before + 1, await feedback.heard()

    await choose(
        ("Mail", REST, TEXT),
        ("Bank", REST, NOTHING),
        ("Messages", REST, TITLE),
    )
    await phone.lock()
    await notify("Bank", "Card used", "in Lisbon")
    await modem.texts(FRIEND, "are you there")
    await notify("Mail", "Lunch with Ann", "noon by the gate")
    await phone.wake()
    # No rule lets this phone read a text while locked: its app alone.
    lines = await shows(
        "Lunch with Ann",
        "Messages",
        hidden=("gate", "Bank", "Card", "Lisbon", "4670", "there"),
    )
    await vm.touch.tap(*lines["Lunch with Ann"])
    await shows("noon by the gate", hidden=("Lisbon",))
    await phone.home()

    # What was seen is not there at the next lock. What comes right after it is,
    # though a shell that is busy as the phone locks hears of the lock late.
    await phone.desk.js(
        "void setTimeout(() => { const end = Date.now() + 2000; while (Date.now() < end); }, 300)"
    )
    await anyio.sleep(0.5)
    await phone.desk.run("lock")
    await notify("Mail", "Later", "tomorrow")
    # The busy shell darkens the screen late: a touch before that lights nothing.
    await phone.desk.shows_status("the screen dark", lambda s: s["screens_off"])
    await phone.wake()
    await shows("Later", hidden=("Lunch", "Messages"))
    await phone.home()
    await choose(
        ("Mail", TEXT, REST), ("Bank", NOTHING, REST), ("Messages", TITLE, REST)
    )
    await phone.open_shade()
    # Under the list's end, off the screen.
    await phone.desk.js(
        "[...document.querySelectorAll('button')].find((each) => each.innerText === 'Clear all').click()"
    )
    await phone.shows("No notifications")
    await phone.close_shade()
