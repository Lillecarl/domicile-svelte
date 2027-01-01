"""NFC photographs a card's front: the photo has the card alone, upright and sharp enough to read, and the CAN on it opens the chip. A no to the camera can be taken back."""

from __future__ import annotations

import io
from typing import TYPE_CHECKING, Final

import pytesseract
from domicile_fakes import Camera, Documents
from domicile_phone import Phone
from PIL import Image, ImageDraw, ImageFont

if TYPE_CHECKING:
    from vivarium_runner import Machines

CAN: Final = "482913"
AROUND: Final = "TABLE"
FRAME: Final = (1280, 960)
CARD: Final = (430, 271)
"""A card that fills the guide: the screen shows a strip of the frame, 443 pixels wide."""
MIDDLE: Final = 0.4
"""How far down the frame the guide's middle is."""


def table(can: str | None) -> Image.Image:
    """The card on a table, as the back camera sees it."""
    seen = Image.new("RGB", FRAME, "white")
    draw = ImageDraw.Draw(seen)
    for left in (40, 900):
        draw.text((left, 340), AROUND, "black", ImageFont.load_default(90))
    left, top = (FRAME[0] - CARD[0]) // 2, int(FRAME[1] * MIDDLE) - CARD[1] // 2
    draw.rectangle((left, top, left + CARD[0], top + CARD[1]), "#e8eef4", "#8899aa", 3)
    if can is not None:
        draw.text((left + 200, top + 190), can, "black", ImageFont.load_default(48))
    return seen


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, camera, documents = Phone(vm), Camera(vm), Documents(vm)
    await phone.close_all()
    await camera.shows(table(None))
    app = await phone.open_app("NFC")
    await app.tap("Read an ID document")
    await app.shows("Fill the frame with the front of the ID card")
    # The portal's own question, before the first picture any page takes.
    await phone.shows("Allow Apps to Use the Camera?")
    await phone.press("Deny")
    await app.shows("NotFoundError")
    await app.tap("Cancel")

    # It is not asked again: Settings takes the no back.
    await phone.open_settings("Permissions What sites and apps may use")
    await phone.press("Camera access", "switch")
    app = await phone.open_app("NFC")
    await app.tap("Read an ID document")
    await camera.until_running("back")
    await vm.screen.screenshot("card-in-guide")

    async def photographed() -> str:
        """What can be read on the photo that the shutter takes."""
        await app.tap("Take the photo")
        jpeg = await documents.photo()
        await vm.files.write_bytes("/artifacts/card-photo.jpg", jpeg)
        # No picture is being taken while it is read.
        await camera.until_running()
        with Image.open(io.BytesIO(jpeg)) as photo:
            return str(pytesseract.image_to_string(photo, config="--psm 11"))

    assert not (read := await photographed()).strip(), read
    await documents.finds()
    await app.shows("No CAN on that photo.")

    await camera.until_running("back")
    await camera.shows(table(CAN))
    await vm.screen.wait(CAN)
    read = await photographed()
    assert CAN in read, read
    assert AROUND not in read, read

    await documents.hold(
        can=CAN,
        mrz=("L898902C3", "1974-08-12", "2034-04-15"),
        name=("ERIKSSON", "ANNA MARIA"),
    )
    await documents.finds(CAN)
    await app.shows(f"The chip opened with CAN {CAN}.")
    await app.shows("Anna Maria Eriksson")
    await documents.take()
    await app.close()
