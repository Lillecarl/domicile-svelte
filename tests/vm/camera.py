"""Camera asks for the camera, saves what it sees, stops filming behind Home, and takes a WireGuard tunnel from a QR code."""

from __future__ import annotations

import io
from typing import TYPE_CHECKING, Final

import segno
from domicile_fakes import Camera, Tunnels
from domicile_phone import Phone
from PIL import Image, ImageColor

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRAME: Final = (1280, 960)
BACK: Final = ("red", "green", "blue", "yellow")
FRONT: Final = ("black", "white", "magenta", "cyan")
"""The corners of what each camera sees: top left, top right, bottom left, bottom right."""

VIEW: Final = ((270, 600), (810, 600), (270, 1500), (810, 1500))
PHOTO: Final = ((320, 240), (960, 240), (320, 720), (960, 720))
"""A place in each corner, on the screen and in a photo."""
NEAR: Final = 40
"""What a JPEG and the camera's colours change of a pixel at most."""

PHOTOS: Final = "/home/alice/Pictures/Camera"
TEXT: Final = "Table 7, by the window"
TUNNEL: Final = "home"
CONFIG: Final = """\
[Interface]
PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
Address = 10.9.0.2/32

[Peer]
PublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA=
AllowedIPs = 0.0.0.0/0
Endpoint = vpn.test:51820
"""


def corners(colours: tuple[str, ...]) -> Image.Image:
    seen = Image.new("RGB", (2, 2))
    for at, colour in enumerate(colours):
        seen.paste(colour, (at % 2, at // 2, at % 2 + 1, at // 2 + 1))
    return seen.resize(FRAME, Image.Resampling.NEAREST)


def differs(
    picture: Image.Image, colours: tuple[str, ...], places: tuple[tuple[int, int], ...]
) -> list[str]:
    """Which corners of a picture have another colour than *colours*, seen at *places*."""
    found = []
    for place, colour in zip(places, colours, strict=True):
        got = picture.convert("RGB").getpixel(place)
        wanted = ImageColor.getrgb(colour)
        assert isinstance(got, tuple)
        if max(abs(a - b) for a, b in zip(got, wanted, strict=True)) > NEAR:
            found.append(f"{got} at {place}, for {colour}")
    return found


def code(text: str) -> Image.Image:
    """A QR code in the middle of the frame, which is all that the screen shows of it."""
    drawn = io.BytesIO()
    segno.make(text, error="m").save(drawn, kind="png", scale=6)
    seen = Image.new("RGB", FRAME, "white")
    with Image.open(drawn) as square:
        seen.paste(
            square.convert("RGB"),
            ((FRAME[0] - square.width) // 2, (FRAME[1] - square.height) // 2),
        )
    return seen


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, camera, tunnels = Phone(vm), Camera(vm), Tunnels(vm)
    await phone.close_all()
    await camera.shows(corners(BACK))
    await camera.shows(corners(FRONT), "front")

    async def photos() -> set[str]:
        return (
            set(await vm.files.names(PHOTOS))
            if await vm.files.exists(PHOTOS)
            else set()
        )

    async def takes(colours: tuple[str, ...]) -> None:
        """The screen shows what the camera sees, and the shutter saves the whole frame, neither turned nor mirrored."""

        async def seen() -> bool | None:
            with Image.open(await vm.screen.screenshot("viewfinder")) as screen:
                return not differs(screen, colours, VIEW) or None

        # A camera that did not film shows the picture it had before for a moment.
        await vm.until(f"{colours} in the viewfinder", seen, 20, 0.5)
        before = await photos()
        await app.tap("Take a photo")

        async def saved() -> bytes | None:
            new = await photos() - before
            return await vm.files.read_bytes(f"{PHOTOS}/{new.pop()}") if new else None

        jpeg = await vm.until("a photo in the folder", saved, 20, 0.2)
        with Image.open(io.BytesIO(jpeg)) as photo:
            assert photo.size == FRAME
            assert not (wrong := differs(photo, colours, PHOTO)), wrong

    async def signed(shown: bool) -> None:
        """Whether the status bar shows that an app films: a full bar cuts off what does not fit."""

        async def so() -> bool | None:
            there = await phone.desk.js(
                """(() => {
                  const sign = document.querySelector('[aria-label="Camera in use"]');
                  if (sign === null) return false;
                  const { left, right, top, height } = sign.getBoundingClientRect();
                  return [left + 1, right - 1].every((x) => sign.contains(document.elementFromPoint(x, top + height / 2)));
                })()"""
            )
            return there is shown or None

        await vm.until(f"the camera's sign {shown=}", so, 10, 0.2)

    await signed(False)
    app = await phone.open_app("Camera")
    await phone.shows("Camera asks to use your camera")
    await phone.press("Allow")
    await app.shows("Built-in Back Camera")
    await camera.until_running("back")
    await signed(True)
    await vm.screen.screenshot("camera")
    await takes(BACK)

    await app.tap("Switch camera")
    await app.shows("Built-in Front Camera")
    await camera.until_running("front")
    await takes(FRONT)

    # A camera that films behind Home heats the phone.
    await phone.home()
    await camera.until_running()
    await signed(False)
    await app.show()
    await camera.until_running("front")
    await signed(True)
    await app.tap("Switch camera")
    await app.shows("Built-in Back Camera")

    await camera.shows(code(TEXT))
    await app.tap("Scan a QR code")
    await app.shows(TEXT)
    # To a reader, over the picture.
    await vm.screen.wait(TEXT)
    await vm.screen.screenshot("camera-code")
    await app.tap("Close")

    await camera.shows(code(CONFIG))
    await app.tap("Scan a QR code")
    await vm.screen.wait("WireGuard tunnel")
    await app.tap("Name")
    await vm.screen.send_key("end")
    for _ in "scanned":
        await vm.screen.send_key("backspace")
    await vm.screen.send_chars(TUNNEL)

    async def named() -> bool | None:
        name = await phone.desk.js(
            "document.querySelector('.sheet input').value", app.window
        )
        return name == TUNNEL or None

    await vm.until("the tunnel's name typed", named, 10, 0.2)
    await vm.screen.screenshot("camera-tunnel")
    await app.tap("Import")
    await app.shows(f"Imported as {TUNNEL}. It is off")
    assert await tunnels.config(TUNNEL) == CONFIG
    await app.close()
    await camera.until_running()

    await phone.open_shade()
    await phone.press("Network")
    await phone.shows(f"{TUNNEL}\nOff")
    await phone.press(f"Tunnel {TUNNEL}", role="switch")
    await phone.shows("Connected, handshake")
    await vm.screen.screenshot("tunnel-up")
    await phone.press(f"Tunnel {TUNNEL}", role="switch")
    await phone.shows(f"{TUNNEL}\nOff")
    await phone.close_shade()
