"""A text that comes while Messages is closed is kept on the disk, counts on its icon, and is in Messages later."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any

from domicile_fakes import Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from collections.abc import Callable

    from vivarium_runner import Machines

FRIEND = "+46709990001"
"""Nobody that another phase has a text from."""
LOGS = "/home/alice/.local/share/domicile"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)

    async def texts(log: str) -> list[dict[str, Any]]:
        """What *log* has from the friend, or to them."""
        path = f"{LOGS}/{log}.json"
        if not await vm.files.exists(path):
            return []
        entries: list[dict[str, Any]] = json.loads(await vm.files.read_text(path))
        return [each for each in entries if each["number"] == FRIEND]

    async def has(
        log: str, wanted: list[str], where: Callable[[dict[str, Any]], bool] = bool
    ) -> None:
        async def there() -> bool | None:
            return (
                sorted(each["text"] for each in await texts(log) if where(each))
                == sorted(wanted)
                or None
            )

        async def evidence() -> str:
            return f"it has {await texts(log)}, the modem {await modem.held()}"

        await vm.until(f"{wanted} in {log}.json", there, 20, 0.5, evidence)

    async def gone_from_modem() -> None:
        async def gone() -> bool | None:
            return not await modem.held() or None

        await vm.until("no text left on the modem", gone, 10, 0.5)

    async def icon_counts(wanted: int) -> None:
        async def counts() -> bool | None:
            return await phone.unread("Messages") == wanted or None

        async def evidence() -> str:
            return f"the icon says {await phone.unread('Messages')}"

        await vm.until(f"{wanted} unread on the icon", counts, 20, 0.5, evidence)

    await phone.close_all()
    await phone.open_drawer()
    before = await phone.unread("Messages")
    await phone.home()

    await modem.texts(FRIEND, "kept while closed")
    await has("received", ["kept while closed"])
    await gone_from_modem()
    assert await texts("messages") == []
    await phone.open_drawer()
    await icon_counts(before + 1)
    await vm.screen.screenshot("unread-drawer")

    messages = await phone.open_app("Messages")
    await messages.shows("kept while closed")
    # Messages has it now: the shell's file lets go of it.
    await has("messages", ["kept while closed"])
    await has("received", [])
    await messages.tap(FRIEND)
    await has("messages", ["kept while closed"], lambda each: each["read"])
    await phone.open_drawer()
    await icon_counts(before)

    # One comes as the other goes out.
    await messages.show()
    await messages.tap("Text message")
    await phone.type_text("yes")
    await messages.tap("Send")
    await modem.texts(FRIEND, "while sending")
    await messages.shows("while sending")
    await has("messages", ["kept while closed", "yes", "while sending"])
    await has("received", [])
    await gone_from_modem()
    await phone.close_all()
