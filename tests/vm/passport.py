"""The NFC app reads an ID document: a CAN or an MRZ opens it, and each refusal says what to do."""

from __future__ import annotations

import io
from typing import TYPE_CHECKING

from domicile_fakes import Documents
from domicile_phone import Phone
from PIL import Image

if TYPE_CHECKING:
    from vivarium_runner import Machines

CAN, WRONG = "123456", "654321"
BIRTH, EXPIRY = "1974-08-12", "2034-04-15"
FACE = "document.querySelector('.face')?.naturalWidth ?? 0"
CAN_FIELD = "Or type the CAN, the six digits on the card's front"
FACE_SIZE = (60, 80)


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, documents = Phone(vm), Documents(vm)
    app = await phone.open_app("NFC")

    async def fill(field: str, text: str) -> None:
        await app.tap(field)
        await vm.screen.send_key("ctrl-a")
        await vm.screen.send_chars(text)

    async def read_can(can: str) -> None:
        await fill(CAN_FIELD, can)
        await app.tap("Read")

    # The read waits for the card, and Stop leaves it at once.
    await read_can(CAN)
    await app.shows(f"CAN {CAN}.")
    await documents.until_wanted()
    await app.tap("Stop")
    await app.shows("Read an ID card or passport")

    picture = io.BytesIO()
    Image.new("RGB", FACE_SIZE, "teal").save(picture, "JPEG")
    await documents.hold(
        can=CAN,
        mrz=("L898902C3", BIRTH, EXPIRY),
        name=("ERIKSSON", "ANNA MARIA"),
        face=picture.getvalue(),
    )
    await read_can(WRONG)
    await app.shows(f"The chip refused {WRONG}.")

    await read_can(CAN)
    await app.shows(f"The chip opened with CAN {CAN}.")
    await app.shows("Anna Maria Eriksson")
    await app.shows("Genuine")

    async def face() -> bool | None:
        return await phone.desk.js(FACE, app.window) == FACE_SIZE[0] or None

    await vm.until("the face from the chip", face, 10)
    await vm.screen.screenshot("passport")

    # A copied chip, opened with its MRZ.
    await documents.hold(
        can=CAN,
        mrz=("L898902C3", BIRTH, EXPIRY),
        name=("ERIKSSON", "ANNA MARIA"),
        genuine=False,
    )
    await app.tap("A passport, or a card without a CAN?")
    await fill("Document number", "l898902c3")
    await fill("Date of birth (YYYY-MM-DD)", BIRTH)
    await fill("Date of expiry (YYYY-MM-DD)", EXPIRY)
    await app.tap("Read with the MRZ")
    await app.shows("The chip opened with the MRZ of document L898902C3.")
    await app.shows("Not genuine")
    await documents.take()
    await app.close()
