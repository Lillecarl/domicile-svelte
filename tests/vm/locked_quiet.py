"""The locked phone asks its modem nothing while only the signal's strength changes, and plugd once a change; its apps see the unlock."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_fakes import Ims, Modem, Power
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

SHOP = "505"
ASKED = "GetManagedObjects|ListCalls|GetCalls|GetStatus| List$"
SECONDS = 12


async def test(vms: Machines) -> None:
    vm = vms.phone
    device = vm.controls.screen
    if device is None or device.capture is not None:
        # On the host's GPU nothing takes a picture of a locked desk.
        return
    phone, ims, modem = Phone(vm), Ims(vm), Modem(vm)

    async def asked(since: str) -> list[str]:
        """What the fakes of ModemManager and imsd were asked, as each logs it."""
        said = await vm.execute(
            f"journalctl -u fake-modem -u fake-imsd --since '{since}' -o cat --no-pager | grep -E '{ASKED}'"
        )
        return said.stdout.splitlines()

    async def now() -> str:
        return (await vm.succeed("date '+%F %T.%6N'")).stdout.strip()

    await phone.close_all()
    await ims.runs()
    messages = await phone.open_app("Messages")
    dialer = await phone.open_app("Phone")

    await phone.lock()
    # What the lock itself brings is over by then.
    await anyio.sleep(3)
    state = await modem.state()
    start = await now()
    for step in range(SECONDS // 2):
        await modem.network(state, 40 + step)
        await anyio.sleep(2)
    # One look of each page for the unlock may fall into it.
    said = await asked(start)
    await modem.network(state)
    print(f"{len(said)} questions in {SECONDS} s")
    assert len(said) <= 8, f"{len(said)} questions in {SECONDS} s: {said}"

    # Everything that shows the battery shares one read of plugd.
    start = await now()
    await Power(vm).battery(61)
    await anyio.sleep(2)
    done = await vm.execute(
        f"journalctl -u fake-power --since '{start}' -o cat --no-pager | grep GetAll"
    )
    reads_of_power = done.stdout.splitlines()
    await Power(vm).battery(80)
    print(f"{len(reads_of_power)} reads of plugd for one change")
    assert len(reads_of_power) == 1, reads_of_power

    # Each page learns of the unlock as it comes to the front: Phone that imsd
    # carries no call now, and Messages that it may read the modem again.
    await ims.registers(False)
    await phone.home()
    await dialer.show()
    await dialer.tap("Keypad")
    for digit in SHOP:
        await dialer.tap(digit)
    await dialer.tap("Call")

    async def dialed() -> str | None:
        calls = (await modem.calls()).items()
        return next((path for path, (number, _) in calls if number == SHOP), None)

    await modem.hangs_up(await vm.until(f"the modem dials {SHOP}", dialed, 10))
    # From the drawer: its card is beside the screen in Recents.
    again = await phone.open_app("Messages")
    assert again.window == messages.window, "a second Messages"

    async def reads() -> bool | None:
        page = await phone.desk.js("document.body.innerText", messages.window)
        return "ModemManager:" not in page or None

    await vm.until("Messages reads the modem again", reads, 10)
    await phone.close_all()
    await ims.runs(False)
