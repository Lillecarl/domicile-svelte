"""imsd dies on the locked phone: the lock screen, the status bar and a notification say so until it registers."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Ims
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

WARNING = "Calls can't reach this phone"
LATER = """
(() => {
  const real = performance.now.bind(performance);
  const lit = () => {
    if (document.visibilityState !== "visible") return;
    removeEventListener("visibilitychange", lit, true);
    performance.now = () => real() + 200_000;
  };
  addEventListener("visibilitychange", lit, true);
})()
"""
"""Has the shell's clock jump by more than it waits for imsd, as the dark screen lights up.

Before the shell itself hears that it did. Not the guest's clock: time sync sets that back.
"""


async def test(vms: Machines) -> None:
    vm = vms.phone
    device = vm.controls.screen
    if device is None or device.capture is not None:
        # On the host's GPU nothing takes a picture of a locked desk.
        return
    phone, ims = Phone(vm), Ims(vm)

    async def on_lock_screen(words: str) -> tuple[float, float]:
        async def there() -> tuple[float, float] | None:
            lines = await phone.locked_lines()
            return next((at for line, at in lines.items() if words in line), None)

        async def evidence() -> str:
            return str(await vm.screen.screenshot())

        return await vm.until(
            f"{words!r} on the lock screen", there, 20, evidence=evidence
        )

    async def heard() -> bool | None:
        return (
            await phone.desk.js("localStorage.getItem('phone.imsRegistered')")
        ) is not None or None

    await phone.close_all()
    await ims.runs()
    await vm.until("the shell knows imsd registered", heard, 20)

    await phone.desk.js(LATER)
    await phone.lock()
    await ims.runs(False)
    await phone.wake()
    # In a phone's default, which shows nothing but an app's name.
    card = await on_lock_screen("reach this phone")
    await vm.screen.screenshot("unreachable")
    await vm.touch.tap(*card)
    await on_lock_screen("get voicemail")

    await phone.home()
    # In the status bar, which is one button: its icons are no elements of their own.
    assert await phone.desk.js(
        f'document.querySelector("[aria-label=\\"{WARNING}\\"]") !== null'
    )
    await phone.open_shade()
    await phone.shows(WARNING)
    await ims.runs()
    await phone.shows(WARNING, shown=False)
    await phone.shows("No notifications")
    await phone.close_shade()
    await ims.runs(False)
    await phone.desk.js("void delete performance.now")
    await phone.close_all()
