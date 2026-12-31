"""Bluetooth from the shade: headphones paired, away and back, and forgotten; a keyboard that will not pair."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Bluetooth
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

HEADPHONES, KEYBOARD = "00:11:22:33:44:55", "66:77:88:99:AA:BB"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, bluetooth = Phone(vm), Bluetooth(vm)
    await phone.close_all()
    await bluetooth.appears(HEADPHONES, "Headphones", battery=65)

    await phone.open_shade()
    await phone.press("Bluetooth off")
    await phone.shows("Bluetooth is off.")
    await phone.press("Bluetooth", role="switch")
    # The scan finds it only now.
    await phone.press("Pair")
    await bluetooth.until(HEADPHONES, paired=True, connected=True)
    await phone.shows("Battery 65%")
    assert (await bluetooth.known())[HEADPHONES].trusted, "it will not reconnect"

    await phone.press("Disconnect")
    await bluetooth.until(HEADPHONES, paired=True, connected=False)
    await phone.shows("Not connected")

    # Away: the refusal is told, and the button works again once it is back.
    await bluetooth.vanishes(HEADPHONES)
    await phone.press("Connect")
    await phone.shows("Couldn't connect")
    await bluetooth.appears(HEADPHONES, "Headphones", battery=60)
    await phone.press("Connect")
    await bluetooth.until(HEADPHONES, paired=True, connected=True)
    await phone.shows("Battery 60%")
    await phone.shows("Couldn't connect", shown=False)
    await vm.screen.screenshot("bluetooth-connected")

    await phone.press("Forget Headphones")
    await bluetooth.until(HEADPHONES, paired=False, connected=False)
    await bluetooth.vanishes(HEADPHONES)

    await bluetooth.appears(KEYBOARD, "Keyboard", code=True)
    await phone.press("Pair")
    await phone.shows("Couldn't pair")
    await bluetooth.vanishes(KEYBOARD)

    await phone.press("Bluetooth", role="switch")
    await phone.shows("Bluetooth is off.")
    await phone.close_shade()
    await phone.close_all()
