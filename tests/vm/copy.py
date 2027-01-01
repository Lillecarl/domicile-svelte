"""A held text in Messages, and a held number in Phone, offer Copy; the copy reaches a native app and a text field."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_fakes import Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from domicile_phone import App
    from vivarium_runner import Machines

FRIEND = "+46701112233"
FIRST, SECOND = "your code is 4711", "or call me at noon"
CALLER = "+46704445566"
NOTES = "/home/alice/notes"
HELD = (
    "document.querySelector('.bubble.held .body, .row.held .name')?.textContent ?? ''"
)
SELECTED = "getSelection().toString()"
DRAFT = "document.querySelector('textarea').value"
TAB = "document.querySelector('nav [aria-current]').textContent.trim()"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)
    await phone.close_all()

    async def hold(app: App, what: str) -> None:
        left, top, right, bottom = await phone.desk.element(app.window, what)
        window = await phone.desk.front()
        await vm.touch.long_press(
            window.x + (left + right) / 2, window.y + (top + bottom) / 2
        )

    async def held(app: App, wanted: str) -> None:
        async def check() -> bool | None:
            return await phone.desk.js(HELD, app.window) == wanted or None

        async def evidence() -> str:
            return f"held is {await phone.desk.js(HELD, app.window)!r}"

        await vm.until(f"{wanted!r} held", check, 10, 0.2, evidence)

    await modem.texts(FRIEND, FIRST)
    await phone.press_popup(FIRST)
    messages = await phone.opened("Messages")
    await modem.texts(FRIEND, SECOND)
    await messages.shows(SECOND)

    # A second hold moves to that text, and one Back lets go of it.
    await hold(messages, FIRST)
    await held(messages, FIRST)
    await vm.screen.screenshot("text-held")
    selected = await phone.desk.js(SELECTED, messages.window)
    assert selected == "", f"the hold selected {selected!r}"
    await hold(messages, SECOND)
    await held(messages, SECOND)
    await phone.press("Back")
    await held(messages, "")
    await messages.shows(FIRST)

    # A tap is no hold; Enter on the focused text is.
    await messages.tap(FIRST)
    await anyio.sleep(0.5)
    await held(messages, "")
    await phone.desk.js("document.querySelector('.bubble').focus()", messages.window)
    await vm.screen.send_key("ret")
    await held(messages, FIRST)
    await messages.tap("Close")
    await held(messages, "")

    await hold(messages, FIRST)
    await held(messages, FIRST)
    await messages.tap("Copy")
    await messages.shows("Copied")
    await vm.screen.screenshot("text-copied")
    await held(messages, "")
    await messages.shows(SECOND)

    async def reaches_notes(copy: str) -> None:
        before = await vm.files.read_text(NOTES) if await vm.files.exists(NOTES) else ""
        await phone.open_app("Notes")

        async def pasted() -> bool | None:
            await vm.screen.send_key("ctrl-shift-v")
            await vm.screen.send_key("ret")
            return copy in await vm.files.read_text(NOTES) or None

        async def notes() -> str:
            return f"notes were {before!r}, are {await vm.files.read_text(NOTES)!r}"

        await vm.until(f"{copy!r} in a native app", pasted, 20, 1, notes)

    await reaches_notes(FIRST)

    messages = await phone.open_app("Messages")
    await hold(messages, "Text message")
    await phone.press("Paste", "menuitem")

    async def drafted() -> bool | None:
        return await phone.desk.js(DRAFT, messages.window) == FIRST or None

    async def draft() -> str:
        return repr(await phone.desk.js(DRAFT, messages.window))

    await vm.until("the copy in the reply", drafted, 10, 0.2, draft)
    await phone.close_all()

    call = await modem.rings(CALLER)
    dialer = await phone.opened("Phone")
    await modem.hangs_up(call)
    await dialer.tap("Recents")
    await hold(dialer, CALLER)
    await held(dialer, CALLER)
    await vm.screen.screenshot("number-held")
    await phone.press("Back")
    await held(dialer, "")
    assert await phone.desk.js(TAB, dialer.window) == "Recents", "Back left the list"

    # Shift+F10 is the keyboard's way to hold. Another tab lets go as well.
    await phone.desk.js("document.querySelector('.pick').focus()", dialer.window)
    await vm.screen.send_key("shift-f10")
    await held(dialer, CALLER)
    await dialer.tap("Keypad")
    await held(dialer, "")
    await dialer.tap("Recents")

    await hold(dialer, CALLER)
    await held(dialer, CALLER)
    await dialer.tap("Copy")
    await dialer.shows("Copied")
    await vm.screen.screenshot("number-copied")
    await held(dialer, "")
    await reaches_notes(CALLER)
    await phone.close_all()
