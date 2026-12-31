"""Mobile data from the shade: on, off, dropped by the network, refused by it, and without a profile."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Air, Modem, ModemState
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem, air = Phone(vm), Modem(vm), Air(vm)
    await phone.close_all()

    await phone.open_shade()
    await phone.press("Mobile network")
    await phone.shows("TheOperator")
    await phone.shows("70% signal")
    await phone.press("Mobile data", role="switch")
    await modem.until_state(ModemState.CONNECTED)
    await phone.shows("Mobile data\nOn")
    await vm.screen.screenshot("data-on")

    await phone.press("Mobile data", role="switch")
    await modem.until_state(ModemState.REGISTERED)
    await phone.shows("Mobile data\nOff")

    # The network takes the request, and only then refuses.
    await modem.carries_data(False)
    await phone.press("Mobile data", role="switch")
    await phone.shows("Couldn't turn mobile data on")
    await phone.shows("Mobile data\nOff")
    await vm.screen.screenshot("data-refused")
    await modem.carries_data(True)
    await phone.press("Mobile data", role="switch")
    await modem.until_state(ModemState.CONNECTED)
    await phone.shows("Couldn't turn mobile data on", shown=False)

    # Out of range, and back.
    await modem.network(ModemState.SEARCHING, signal=0)
    await phone.shows("No service")
    await modem.network(ModemState.REGISTERED)
    await phone.shows("Mobile data\nOff")

    await air.subscribed("")
    await phone.press("Mobile data", role="switch")
    await phone.shows("Couldn't turn mobile data on")
    await air.subscribed("Mobile")
    await phone.close_shade()
    await phone.close_all()
