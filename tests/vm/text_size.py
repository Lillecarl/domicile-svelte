"""The largest text from Settings: the shell and its apps wear it, every word still fits, and the lock screen opens."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Modem, Waydroid
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

DISPLAY = "Display Size, colours, font, wallpaper"
GTK = ("org.gnome.desktop.interface", "text-scaling-factor")
BODY = "parseFloat(getComputedStyle(document.body).fontSize)"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, android = Phone(vm), Waydroid(vm)
    desk = phone.desk
    await phone.close_all()

    async def wears(size: float) -> None:
        async def worn() -> bool | None:
            return await desk.js(BODY) == size or None

        async def evidence() -> str:
            return f"the text is {await desk.js(BODY)}px"

        await vm.until(f"text of {size}px", worn, 10, 0.2, evidence)

    # For the count on the icon of Messages. Its popup is gone before the drawer opens.
    await Modem(vm).texts("+46709990002", "see you there")
    await wears(16)
    await android.starts()
    await android.until_told("waydroid.font_scale", "1")
    await phone.open_settings(DISPLAY)
    slider = await desk.wait("slider", "Text size")
    await vm.touch.tap(slider.x + slider.width - 2, slider.y + slider.height / 2)
    await wears(24)
    assert (await desk.tokens())["fonts"]["ui-text-scale"] == "1.5"
    assert await desk.setting(*GTK) == "1.5", "other apps keep small text"
    await android.until_told("waydroid.font_scale", "1.5")
    await android.stops()
    await desk.text_fits("Settings, Display")
    await desk.accessible("Settings, Display, with the largest text")
    await vm.screen.screenshot("text-settings")
    await phone.close_all()

    await desk.text_fits("home")
    await phone.press("Keypad")
    await desk.text_fits("the keypad")
    await phone.home()
    await phone.press("All apps")
    await desk.shows("the drawer open", lambda s: s["drawer"] == 1)
    assert await phone.unread("Messages") > 0
    await desk.text_fits("the drawer")
    await vm.screen.screenshot("text-drawer")
    await phone.home()
    await phone.press("Search apps and the web")
    await desk.wait("button", "Hide the keyboard")
    await desk.text_fits("the keyboard")
    await vm.screen.screenshot("text-keyboard")
    await phone.home()
    await phone.open_shade()
    await desk.text_fits("the notification center")
    await vm.screen.screenshot("text-shade")
    await phone.close_shade()

    for name in ("Messages", "Phone"):
        app = await phone.open_app(name)
        assert (size := await desk.js(BODY, app.window)) == 24, f"{name}: {size}px"
        await desk.text_fits(name, app.window)
        await vm.screen.screenshot(f"text-{name.lower()}")
    await phone.recents()
    await desk.text_fits("Recents")
    await phone.close_all()

    await phone.lock()
    await phone.home()

    await phone.open_settings(DISPLAY)
    await phone.press("Reset Text size")
    await wears(16)
    assert (await desk.tokens())["fonts"]["ui-text-scale"] == "1"
    assert await desk.setting(*GTK) is None, "other apps have a size of the shell's"
    # Changed while Android was off: it hears of it at its next start.
    await android.starts()
    await android.until_told("waydroid.font_scale", "1")
    await android.stops()
    await phone.close_all()
