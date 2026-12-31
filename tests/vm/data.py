"""Mobile data from the shade: on, off, dropped by the network, refused by it, and without a profile.

Then roaming and the access point from Settings, which outlive a boot that
writes the profile again.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Air, Modem, ModemState
from domicile_phone import MOBILE_NETWORK, Phone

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
    await phone.press("Mobile data", role="switch")
    await modem.until_state(ModemState.CONNECTED)
    await modem.until_asked("own.example", roaming=True)
    await phone.close_shade()

    # A connection that is up has the old values until it is made again.
    await phone.open_settings(MOBILE_NETWORK)
    await phone.press("Data roaming", role="switch")
    await air.until_subscription("own.example", roaming=False)
    await modem.until_asked("own.example", roaming=False)
    await modem.until_state(ModemState.CONNECTED)

    await phone.press("Access point name (APN) own.example")
    await phone.press("Access point name (APN)", role="textbox")
    await phone.type_text(" x")
    await phone.shows("Only letters, digits, dots, dashes and underscores")
    await vm.screen.screenshot("apn-refused")
    await phone.press("BackSpace")
    await phone.press("BackSpace")
    await phone.shows("Only letters, digits, dots, dashes and underscores", shown=False)
    await phone.type_text("s")
    await phone.press("Save")
    await air.until_subscription("own.examples", roaming=False)
    await modem.until_asked("own.examples", roaming=False)
    await modem.until_state(ModemState.CONNECTED)
    await vm.screen.screenshot("data-settings")

    # Abroad the modem drops it, and the switch says why it stays off.
    await modem.roams(True)
    await modem.until_state(ModemState.REGISTERED)
    await phone.open_shade()
    await phone.press("Mobile network")
    await phone.shows("TheOperator, roaming")
    await phone.shows("Off while roaming")
    await vm.screen.screenshot("data-abroad")
    await modem.roams(False)
    await phone.shows("Mobile data\nOff")
    await phone.press("Mobile data", role="switch")
    await modem.until_state(ModemState.CONNECTED)
    await phone.close_shade()

    await air.declared()
    await air.until_subscription("own.examples", roaming=False)
    await modem.until_asked("own.examples", roaming=False)
    await modem.until_state(ModemState.CONNECTED)

    await phone.press("Reset Data roaming")
    await air.until_subscription("own.examples", roaming=True)
    await phone.press("Reset Access point name (APN)")
    await air.until_subscription("own.example", roaming=True)
    await modem.until_asked("own.example", roaming=True)
    await modem.until_state(ModemState.CONNECTED)
    await phone.shows("own.examples", shown=False)

    # Off, as it was before.
    await phone.open_shade()
    await phone.press("Mobile network")
    await phone.press("Mobile data", role="switch")
    await modem.until_state(ModemState.REGISTERED)
    await phone.close_shade()
    await phone.close_all()
