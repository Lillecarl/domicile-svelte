"""A SIM that asks for its PIN: put off, opened from the shade, blocked by wrong ones, and opened with the PUK.

Then its PIN from Settings: another one, off and on again.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Modem, ModemState
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

PIN, WRONG, PUK, NEW = "0042", "1111", "12345678", "2580"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)
    await phone.close_all()

    async def types(code: str) -> None:
        for digit in code:
            await phone.press(digit)
        await phone.press("Enter")

    await modem.asks_pin(PIN, PUK)
    await phone.shows("The SIM is locked")
    await phone.shows("3 tries left")
    await vm.screen.screenshot("sim-pin")
    await types(WRONG)
    await phone.shows("Wrong PIN")
    await phone.shows("2 tries left")

    # Too short to be one: it costs no try.
    await types("12")
    await phone.shows("A PIN has 4 to 8 digits")
    await phone.shows("2 tries left")

    await phone.press("Not now")
    await phone.shows("The SIM is locked", shown=False)
    await phone.open_shade()
    await phone.press("Mobile network")
    await phone.press("Unlock SIM")
    await types(PIN)
    await modem.until_state(ModemState.REGISTERED)
    await phone.shows("The SIM is locked", shown=False)
    await phone.close_shade()

    # Asked for again by itself, though it was put off the last time.
    await modem.asks_pin(PIN, PUK)
    await phone.shows("3 tries left")
    for _ in range(2):
        await types(WRONG)
        await phone.shows("Wrong PIN")
    await phone.shows("Last try. After that the SIM asks for its PUK.")
    await types(WRONG)
    await phone.shows("The SIM is blocked")
    await phone.shows("10 tries left")
    await types(PUK)
    await types(NEW)
    await types(WRONG)
    await phone.shows("The PINs are not the same")
    await vm.screen.screenshot("sim-puk")
    await types(NEW)
    await types(NEW)
    await modem.until_state(ModemState.REGISTERED)
    await phone.shows("The SIM is blocked", shown=False)

    await phone.open_settings("Mobile network 2G to 5G, the SIM's PIN")
    await phone.press("Change SIM PIN Takes the PIN in use, then a new one")
    await types(WRONG)
    await types(PIN)
    await types(PIN)
    await phone.shows("Wrong PIN")
    await phone.shows("2 tries left")
    assert await modem.sim_pin() == (True, NEW)
    await phone.press("2")
    # The signal is told anew while the PIN is half typed.
    await modem.network(ModemState.REGISTERED, 40)
    await types(NEW[1:])
    await phone.shows("New SIM PIN")
    await vm.screen.screenshot("sim-change")
    await types(PIN)
    await types(PIN)
    await phone.shows("Change the SIM PIN", shown=False)
    assert await modem.sim_pin() == (True, PIN)

    await phone.press("SIM PIN", role="switch")
    await phone.shows("Turn off the SIM PIN")
    await phone.press("Cancel")
    await phone.shows("Turn off the SIM PIN", shown=False)
    assert await modem.sim_pin() == (True, PIN)
    await phone.press("SIM PIN", role="switch")
    await types(PIN)
    await phone.shows("Change SIM PIN", shown=False)
    assert await modem.sim_pin() == (False, PIN)
    await phone.press("SIM PIN", role="switch")
    await types(PIN)
    await phone.shows("Change SIM PIN")
    assert await modem.sim_pin() == (True, PIN)

    # Three wrong ones block it here too, and the SIM asks for the PUK by itself.
    await phone.press("SIM PIN", role="switch")
    for left in ("2 tries left", "Last try. After that the SIM asks for its PUK."):
        await types(WRONG)
        await phone.shows(left)
    await types(WRONG)
    await phone.shows("The SIM is blocked")
    await types(PUK)
    await types(PIN)
    await types(PIN)
    await phone.shows("The SIM is blocked", shown=False)
    await phone.close_all()
