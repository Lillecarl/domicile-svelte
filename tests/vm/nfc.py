"""The NFC app reads a tag that is held to the phone, and gives the reader back."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Reader, ndef
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, reader = Phone(vm), Reader(vm)
    app = await phone.open_app("NFC")
    await app.tap("Scan")
    await app.shows("Hold a card to the back of the phone")
    assert await reader.in_use()
    await reader.hold(ndef("Hello from a tag"))
    await app.shows("Hello from a tag")
    await vm.screen.screenshot("nfc-tag")
    await reader.take()

    async def free() -> bool | None:
        return not await reader.in_use() or None

    await vm.until("the reader free again", free, 10)
    await app.close()
