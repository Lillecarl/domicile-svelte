"""A charger in or out buzzes the phone once, locked too, and nothing else about the battery does."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_fakes import Feedback, Power
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

IN, OUT = "power-plug", "power-unplug"
SETTLED = 1.5
"""Seconds in which a second buzz would come."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, power, feedback = Phone(vm), Power(vm), Feedback(vm)
    await phone.home()

    async def cables() -> list[str]:
        return [event for event in await feedback.heard() if event in (IN, OUT)]

    async def buzzes(why: str, wanted: list[str]) -> None:
        """Exactly *wanted* since the last call."""
        start = len(seen)

        async def there() -> bool | None:
            return len(await cables()) >= start + len(wanted) or None

        async def evidence() -> str:
            return f"{(await cables())[start:]}, not {wanted}"

        await vm.until(why, there, 10, 0.2, evidence)
        await anyio.sleep(SETTLED)
        seen[:] = await cables()
        assert seen[start:] == wanted, f"{why}: {await evidence()}"

    seen = await cables()
    await power.battery(61)
    await buzzes("a new level is silent", [])
    await power.battery(61, "charging", charger=True)
    await buzzes("a charger in", [IN])
    await power.battery(62, "resting", charger=True)
    await buzzes("a full battery on the charger is silent", [])
    await power.battery(62)
    await buzzes("a charger out", [OUT])

    device = vm.controls.screen
    if device is not None and device.capture is None:
        await phone.lock()
        await power.battery(62, "charging", charger=True)
        await buzzes("a charger in while locked", [IN])
        await power.battery(63, "charging", charger=True)
        await buzzes("a new level while locked is silent", [])
        await power.battery(63)
        await buzzes("a charger out while locked", [OUT])
        await power.battery(63, "charging", charger=True)
        await buzzes("in again", [IN])
        await phone.home()
        await buzzes("the unlock is silent", [])
        await power.battery(63)
        await buzzes("out again", [OUT])
    await power.battery(80)
