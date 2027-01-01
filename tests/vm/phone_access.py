"""A screen reader and a tired eye can use the phone shell: axe-core finds no serious fault on its main screens."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines


async def test(vms: Machines) -> None:
    phone = Phone(vms.phone)
    desk = phone.desk
    await phone.home()
    await desk.accessible("home")

    await phone.open_shade()
    await desk.accessible("the notification center")
    await phone.close_shade()

    await phone.open_app("Notes")
    await desk.wait("button", "Hide the keyboard")
    await desk.accessible("an app and the keyboard")
    await phone.recents()
    await desk.accessible("Recents")
    await phone.close_all()

    for page in (
        "Display Size, colours, font, wallpaper",
        "Permissions What sites and apps may use",
    ):
        await phone.open_settings(page)
        await desk.accessible(f"Settings, {page}")
        await phone.close_all()
