"""A text's notification, and a number from Home's keypad, reach the window Messages or Phone has open."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND, OTHER = "+46701234567", "+46707654321"
KEYS = {"1": "1", "2": "2 ABC", "3": "3 DEF"}
DRAFT = "document.querySelector('textarea').value"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)
    await phone.close_all()

    async def one_window(title: str) -> None:
        titles = [row["title"] for row in await phone.desk.windows()]
        assert titles.count(title) == 1, titles

    # Opened by its notification, with a reply half written.
    await modem.texts(FRIEND, "are you there")
    await phone.press(f"Messages · now {FRIEND} are you there")
    messages = await phone.opened("Messages")
    await messages.shows("are you there")
    await messages.tap("Text message")
    await phone.type_text("ye")

    # Another text finds the same window, behind Home and before the person.
    for text, away in (("lunch today", True), ("or tomorrow", False)):
        if away:
            await phone.home()
        await modem.texts(OTHER, text)
        await phone.press(f"Messages · now {OTHER} {text}")
        again = await phone.opened("Messages")
        assert again.window == messages.window, "a second Messages"
        await messages.shows(text)
        await one_window("Messages")
        draft = await phone.desk.js(DRAFT, messages.window)
        assert draft == "", f"the reply to {FRIEND} is now to {OTHER}: {draft!r}"

    # One Back for the one conversation the texts opened.
    await phone.press("Back: hide the keyboard")
    await phone.press("Back")
    await messages.shows("are you there")
    draft = await phone.desk.js(DRAFT, messages.window)
    assert draft == "ye", repr(draft)

    dialer = await phone.open_app("Phone")
    for number in ("112", "113"):
        await phone.home()
        await phone.desk.run("send-shell", "keypad", "open")
        for digit in number:
            await phone.press(KEYS[digit])
        await phone.press("Call")
        again = await phone.opened("Phone")
        assert again.window == dialer.window, "a second Phone"
        await dialer.shows(number)
    await one_window("Phone")
    await phone.close_all()
