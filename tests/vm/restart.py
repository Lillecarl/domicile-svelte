"""The open pages come back after the desk restarts, as after a crash."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FILE = "/home/alice/.local/state/domicile-svelte/session.json"
FIRST, SECOND = "http://127.0.0.1/one", "http://127.0.0.1/two"
CARDS = "document.querySelectorAll('.recents .card').length"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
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

    await vm.units.restart("greetd.service", wait=60)
    await phone.desk.ready()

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
