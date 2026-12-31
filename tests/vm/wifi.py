"""Wi-Fi from the shade: a network joined with its password, and one that asks for a sign-in on its own page."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import Air
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

HOME, TRAIN = "Home", "Train WiFi"
PASSWORD = "hunterhunter"
ONLINE = "/run/fake-internet/open"
"""What ``fakes/internet.py`` lets the phone through by, and writes the sign-in form to."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, air = Phone(vm), Air(vm)
    await phone.close_all()
    await air.appears(HOME, password=PASSWORD)
    await air.appears(TRAIN, strength=60)

    await phone.open_shade()
    await phone.press("Network")
    await phone.press(f"{HOME} secured")
    await phone.type_text("wrong\n")
    await phone.shows(f"Wrong password for {HOME}")
    assert await air.joined() == ""

    # Saved by now, with the wrong one.
    await phone.press(f"{HOME} Saved secured")
    await phone.type_text(f"{PASSWORD}\n")
    await air.until_joined(HOME)
    await vm.screen.screenshot("wifi-joined")

    await vm.files.remove(ONLINE)
    await phone.press(TRAIN)
    await air.until_joined(TRAIN)
    await phone.close_shade()

    await phone.open_shade()
    await phone.press(
        f"Network · now Sign in to {TRAIN} It has no internet before that."
    )
    await vm.screen.wait("Welcome aboard")
    await vm.touch.tap_text("Seat number")
    await phone.type_text("aisle")
    await vm.screen.screenshot("wifi-sign-in")
    await vm.touch.tap_text("Accept the terms")

    async def signed_in() -> bool | None:
        return await vm.files.exists(ONLINE) or None

    await vm.until("the form at the portal", signed_in, 20)
    assert await vm.files.read_text(ONLINE) == "seat=aisle"

    await phone.shows(f"Sign in to {TRAIN}", shown=False)
    await phone.open_shade()
    await phone.shows("No notifications")
    await phone.close_shade()
