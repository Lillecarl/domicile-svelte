"""The open pages come back after the desk restarts, as after a crash.

So does roaming that was turned off, though a boot wrote its profile again.
A shell that starts on the locked phone knows the apps once it is unlocked.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Air, Ims
from domicile_phone import MOBILE_NETWORK, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FILE = "/home/alice/.local/state/domicile-svelte/session.json"
FIRST, SECOND = "http://127.0.0.1/one", "http://127.0.0.1/two"
CARDS = "document.querySelectorAll('.recents .card').length"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, air = Phone(vm), Air(vm)
    await phone.close_all()
    await phone.open_settings(MOBILE_NETWORK)
    await phone.press("Data roaming", role="switch")
    await air.until_subscription("own.example", roaming=False)
    await phone.close_all()

    async def saved(url: str) -> None:
        async def there() -> bool | None:
            return url in await vm.files.read_text(FILE) or None

        async def evidence() -> str:
            return await vm.files.read_text(FILE)

        await vm.until(f"{url} saved", there, 20, evidence=evidence)

    await phone.desk.run("open", FIRST)
    await saved(FIRST)
    # Nothing new to save: a writer that takes this badly saves nothing after it.
    await phone.home()
    await phone.recents()
    await phone.home()
    await phone.desk.run("open", SECOND)
    await saved(SECOND)

    await vm.units.stop("greetd.service", wait=60)
    await air.declared()
    await air.until_subscription("own.example", roaming=True)
    await vm.units.start("greetd.service", wait=60)
    await phone.desk.ready()
    await air.until_subscription("own.example", roaming=False)

    async def in_front() -> bool | None:
        rows = await phone.desk.windows()
        return (
            any(row["url"] == SECOND for row in rows if row["kind"] == "browser")
            or None
        )

    await vm.until(f"{SECOND} is back", in_front, 30)
    await phone.recents()

    async def both() -> bool | None:
        return await phone.desk.js(CARDS) == 2 or None

    async def cards() -> str:
        return f"{await phone.desk.js(CARDS)} cards"

    await vm.until("both pages in Recents", both, 20, evidence=cards)
    await phone.close_all()
    await phone.open_settings(MOBILE_NETWORK)
    await phone.press("Reset Data roaming")
    await air.until_subscription("own.example", roaming=True)
    await phone.close_all()

    device = vm.controls.screen
    if device is None or device.capture is not None:
        # On the host's GPU nothing takes a picture of a locked desk.
        return
    shell = (await phone.desk.run("which-shell")).strip()
    await phone.lock()
    await phone.desk.run("load-shell", shell)
    await phone.home()
    ims = Ims(vm)
    await ims.runs()
    call = await ims.rings("+46701234567")
    # Not through the drawer, which reads the apps anew.
    await phone.opened("Phone")
    await ims.hangs_up(call)
    await ims.runs(False)
    await phone.close_all()
