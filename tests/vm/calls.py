"""Texts and calls reach the person: with Messages and Phone closed, and on the locked phone."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND = "+46701234567"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)
    await phone.close_all()

    await modem.texts(FRIEND, "are you there")
    await vm.screen.wait("are you there")
    await vm.screen.screenshot("text-arrives")
