"""The phone shell under a finger, for a phase or ``ctl exec``: say what to do, and the phone is made ready for it.

Each action wakes the phone, unlocks it and clears the way first. It touches
once for each step and waits for what the touch does, so a touch that does
nothing fails there, with what the phone shows instead::

    phone = Phone(vms.phone)
    notes = await phone.open_app("Notes")
    await phone.type_text("håj\\n")
    await notes.close()
"""

from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Final

import anyio
import pytesseract
from domicile_desk import Desk, Element
from PIL import Image

if TYPE_CHECKING:
    from vivarium_runner import Machine

type Box = tuple[float, float, float, float]
"""Left, top, right and bottom, in the pixels of an app's window."""

type Finder = Callable[[str], Awaitable[Box]]
"""Where an app has the element of this name. It waits for it, and raises when it does not come."""

SLEEP_GRACE: Final = 1.0
"""Seconds after the screen went dark in which Domicile lets no touch light it."""

TRANSFORMS: Final = {
    "normal": "normal",
    "left-up": "rotate-90",
    "right-up": "rotate-270",
}
"""How Domicile turns its screen for each position of the phone that turns it."""

KEYS: Final = {"\n": "Return", " ": "space"}
"""The keyboard's names for characters that are not their own."""


MOBILE_NETWORK: Final = "Mobile network Roaming, 2G to 5G, the SIM's PIN"
"""The page of :meth:`Phone.open_settings` for the modem."""

PAD: Final = {
    "1": (0, 0), "2": (1, 0), "3": (2, 0),
    "4": (0, 1), "5": (1, 1), "6": (2, 1),
    "7": (0, 2), "8": (1, 2), "9": (2, 2),
    "0": (1, 3),
}  # fmt: skip
"""The lock screen's PIN pad: each digit's column and row."""

PITCH: Final = 210
"""Pixels from one key of it to the next, at the scale of ``vmTests.phone``."""

FACE: Final = 60
"""Pixels from the middle of a key to its bare face, past the digit and inside the round edge."""

ANSWER = (0.65, 0.932)
DECLINE = (0.35, 0.932)
HANG_UP, SPEAKER = DECLINE, ANSWER
MUTE, STOP_RECORDING = (0.87, 0.932), (0.13, 0.932)
"""On the locked phone's call card, in parts of the screen: OCR does not read dark text on a bright button."""


def keys_of(picture: Image.Image) -> dict[str, tuple[float, float]] | None:
    """Where every key of the PIN pad is in a picture of the locked phone.

    The pad is the one place with ten faces of one colour, a pitch apart, and
    another colour in the corners between them.
    """
    grey = picture.convert("L")
    width, height = grey.size
    pixels = grey.load()
    if pixels is None:
        return None
    faces = [
        (column * PITCH + side, row * PITCH)
        for column, row in PAD.values()
        for side in (-FACE, FACE)
    ]
    corners = [
        (column * PITCH + PITCH // 2, row * PITCH + PITCH // 2)
        for column in range(2)
        for row in range(3)
    ]
    step = 4
    found = [
        (left, top)
        for top in range(FACE, height - 3 * PITCH - FACE, step)
        for left in range(FACE, width - 2 * PITCH - FACE, step)
        if (face := pixels[left - FACE, top])
        != pixels[left + PITCH // 2, top + PITCH // 2]
        and all(pixels[left + x, top + y] == face for x, y in faces)
        and len({pixels[left + x, top + y] for x, y in corners}) == 1
    ]
    if not found:
        return None
    # Each place a few pixels off fits too: the middle one is the pad's.
    left = sum(x for x, _ in found) / len(found)
    top = sum(y for _, y in found) / len(found)
    return {
        digit: (left + column * PITCH, top + row * PITCH)
        for digit, (column, row) in PAD.items()
    }


POPUP: Final = """
(async (text) => {
  let before = "";
  for (let look = 0; look < 200; look++) {
    const popup = [...document.querySelectorAll(".toasts button")].find((each) => each.innerText.includes(text));
    const { x, y, width, height } = popup?.getBoundingClientRect() ?? {};
    const now = JSON.stringify([x, y, width, height]);
    if (popup !== undefined && now === before) {
      return [(x + width / 2) * devicePixelRatio, (y + height / 2) * devicePixelRatio];
    }
    before = now;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
})(%s)
"""
"""Where the popup that has a text is, in the screen's pixels, once it stands still; null for none."""

ABOVE_PAD: Final = (240, 280)
"""Pixels that the status bar takes at the top, and the passphrase field over the middle of the pad's first row."""


def lines_above(picture: Image.Image, pad_top: float) -> dict[str, tuple[float, float]]:
    """The lines of text over the PIN pad and the middle of each, from the top down.

    Of that part alone: in a picture of the whole screen OCR misses most of them.
    """
    bar, field_height = ABOVE_PAD
    part = picture.convert("L").crop(
        (0, bar, picture.width, round(pad_top) - field_height)
    )
    read = pytesseract.image_to_data(
        part, config="--psm 6", output_type=pytesseract.Output.DICT
    )
    lines: dict[tuple[int, int, int], list[int]] = {}
    for at, word in enumerate(read["text"]):
        if word.strip():
            line = (read["block_num"][at], read["par_num"][at], read["line_num"][at])
            lines.setdefault(line, []).append(at)
    return {
        " ".join(read["text"][at] for at in words): (
            read["left"][words[0]] + read["width"][words[0]] / 2,
            bar + read["top"][words[0]] + read["height"][words[0]] / 2,
        )
        for words in lines.values()
    }


@dataclass(frozen=True, slots=True)
class Phone:
    vm: Machine
    pin: str = "1350"
    """What unlocks it: the PIN of ``vmTests.phone``."""
    desk: Desk = field(init=False)
    """The level below, for what no action here does."""

    def __post_init__(self) -> None:
        object.__setattr__(self, "desk", Desk(self.vm))

    async def open_app(
        self,
        name: str,
        *,
        android: bool = False,
        find: Finder | None = None,
        timeout: float = 20,
    ) -> App:
        """From home, through the drawer, until a window with the app's name as its title is in front.

        *android* takes the Android app of that name: a native one can have
        the same. *find* is for :meth:`App.tap`. *timeout* is the seconds for
        the window: Android itself can have to start first.

        An app that is open already comes to the front.
        """
        await self.open_drawer()
        at = (
            await self.desk.wait("button", f"Android app {name}", first=True)
            if android
            else await self.app_icon(name)
        )
        await self.vm.touch.tap(*at.at)

        return await self.opened(name, find=find, timeout=timeout)

    async def open_drawer(self) -> None:
        """Every app, from home."""
        await self.home()
        await self._tap("button", "All apps")
        await self.desk.shows("the drawer open", lambda s: s["drawer"] == 1)

    async def app_icon(self, name: str) -> Element:
        """A native app's icon in the open drawer, or on Home. Its name ends with "3 unread" where it counts 3."""
        named = re.compile(rf"{re.escape(name)}( \d+ unread)?")
        before: Element | None = None

        async def still() -> Element | None:
            nonlocal before
            last = before
            buttons = await self.desk.find("button")
            before = next(
                (each for each in buttons if named.fullmatch(each.name)), None
            )
            return before if before == last else None

        return await self.vm.until(f"the icon of {name}", still, 20, 0.2)

    async def unread(self, name: str) -> int:
        """What the icon of a native app counts as unread."""
        _, _, count = (await self.app_icon(name)).name.partition(f"{name} ")
        return int(count.split()[0]) if count else 0

    async def open_settings(self, page: str) -> None:
        """The shell's own Settings, on *page*: the name of its link, the line under the title included.

        No :class:`App`: the desk lists no window that the shell draws itself.
        """
        await self.open_drawer()
        await self._tap("button", "Settings", first=True)
        await self.desk.shows(
            "Settings in front",
            lambda s: (
                not s["home"]
                and s["drawer"] == 0
                and s["windows"][0].startswith("own:settings:")
            ),
        )
        await self._tap("button", page)

    async def opened(
        self, name: str, *, find: Finder | None = None, timeout: float = 20
    ) -> App:
        """The app that comes to the front by itself, as Phone does for a call."""

        async def window() -> str | None:
            return next(
                (
                    row["id"]
                    for row in await self.desk.windows()
                    if row["focused"] and row["title"] == name
                ),
                None,
            )

        async def evidence() -> str:
            return f"the windows are {await self.desk.windows()}"

        app = App(
            self,
            name,
            await self.vm.until(
                f"a window {name!r} in front", window, timeout, evidence=evidence
            ),
            find,
        )
        await self.desk.shows(
            f"{name} uncovered", lambda s: not s["home"] and s["drawer"] == 0
        )
        return app

    async def home(self) -> None:
        await self._prepare()
        await self._tap("button", "Home, or hold for extensions")
        await self.desk.shows(
            "home alone",
            lambda s: s["home"] and s["drawer"] == 0 and not s["recents"],
        )

    async def recents(self) -> None:
        await self._prepare()
        if not (await self.desk.state())["recents"]:
            await self._tap("button", "Recents")
            await self.desk.shows("Recents", lambda s: s["recents"])

    async def close_all(self) -> None:
        """Every open app, from Recents."""
        await self.home()
        if (await self.desk.state())["windows"]:
            await self.recents()
            await self._tap("button", "Close all")
            await self.desk.shows("no app open", lambda s: not s["windows"])

    async def open_shade(self) -> None:
        """A finger pulls it down from the top edge."""
        await self._prepare()
        width, height = self.vm.screen.size
        await self.vm.touch.swipe((width / 2, 2), (width / 2, height * 0.7))
        await self.desk.shows("the shade open", lambda s: s["shade"] == 1)

    async def close_shade(self) -> None:
        await self._tap("button", "Close the notification center")
        await self.desk.shows("the shade shut", lambda s: s["shade"] == 0)

    async def type_text(self, text: str) -> None:
        """On the shell's keyboard, which must show: a finger on each key of its first page.

        It leaves the shade as it is: a field in the shade takes text too.
        """
        await self.desk.wait("button", "Hide the keyboard")
        for character in text:
            await self._tap("button", KEYS.get(character, character))

    async def turn(self, position: str, follows: bool = True) -> None:
        """In the hand to ``normal``, ``left-up`` or ``right-up``, until the screen has turned with it.

        ``vm.screen`` and ``vm.touch`` then have the turned screen's pixels,
        as every action here. *follows* is false where automatic rotation is
        off: the screen, and those pixels, stay.
        """
        await self._prepare()
        before = self.vm.screen.position
        await self.vm.motion.turn(position)
        if follows:
            wanted = TRANSFORMS[position]
            wide = "innerWidth > innerHeight"

            async def turned() -> bool | None:
                return (
                    await self.desk.transform() == wanted
                    and await self.desk.js(wide) == (position != "normal")
                ) or None

            async def evidence() -> str:
                return f"the display's transform is {await self.desk.transform()!r}"

            await self.vm.until(
                f"the screen turned to {position}", turned, 20, evidence=evidence
            )
        else:
            self.vm.screen.turn(before)

    async def auto_rotate(self, on: bool) -> None:
        """The shade's toggle, pressed if it is not so already."""
        await self._set_toggle("Rotate the screen with the phone", on)

    async def zoom_mode(self, on: bool) -> None:
        """The shade's toggle, pressed if it is not so already: whether a pinch magnifies the shell and its apps."""
        await self._set_toggle("Zoom apps with two fingers", on)

    async def _set_toggle(self, toggle: str, on: bool) -> None:
        await self.open_shade()
        wanted = str(on).lower()
        await self.desk.wait("button", toggle)
        pressed = f"document.querySelector('[aria-label=\"{toggle}\"]').ariaPressed"
        if await self.desk.js(pressed) != wanted:
            await self._tap("button", toggle)

            async def set_so() -> bool | None:
                return await self.desk.js(pressed) == wanted or None

            await self.vm.until(f"{toggle!r} {on=}", set_so, 20)
        await self.close_shade()

    async def lock(self) -> None:
        """From the shade's power button. The screen goes dark with it."""
        await self.open_shade()
        await self._tap("button", "Power")
        await self._tap("menuitem", "Lock")
        await self.desk.shows_status(
            "the phone locked and dark", lambda s: s["locked"] and s["screens_off"]
        )

    async def press(self, name: str, role: str = "button") -> None:
        """A button, or another control, of the shell itself, as the phone shows it now."""
        await self._tap(role, name)

    async def press_popup(self, text: str) -> None:
        """A notification's popup, which goes away by itself after some seconds.

        The page waits for it, not this program: on a busy host two looks at
        the page, as :meth:`press` takes, last longer than the popup.
        """
        at = await self.desk.js(POPUP % json.dumps(text))
        assert at is not None, f"no popup says {text!r}"
        await self.vm.touch.tap(*at)

    async def shows(self, text: str, shown: bool = True, timeout: float = 20) -> None:
        """Until the shell's own page has *text* somewhere, or no longer with *shown* false."""

        async def page() -> str:
            return str(await self.desk.js("document.body.innerText"))

        async def there() -> bool | None:
            return (text in await page()) == shown or None

        await self.vm.until(f"{text!r} {shown=}", there, timeout, 0.2, page)

    async def _tap(self, role: str, name: str, first: bool = False) -> None:
        await self.vm.touch.tap(*(await self.desk.wait(role, name, first=first)).at)

    async def _prepare(self) -> None:
        """Lit, unlocked, and the shade shut."""
        await self.desk.ready()
        await self.lit()
        if (await self.desk.status())["locked"]:
            await self._unlock()
        if (await self.desk.state())["shade"] != 0:
            await self.close_shade()

    async def wake(self) -> None:
        """A touch lights the dark screen. It stays locked."""
        await anyio.sleep(SLEEP_GRACE)
        # The Home button's place: the lock screen has nothing there.
        width, height = self.vm.screen.size
        await self.vm.touch.tap(width / 2, height - 40)
        await self.desk.shows_status("the screen lit", lambda s: not s["screens_off"])

    async def lit(self) -> None:
        """Lights the screen if it is dark: OCR can take longer than the lock screen stays lit, and the next touch would only wake it."""
        if (await self.desk.status())["screens_off"]:
            await self.wake()

    async def pin_pad(self) -> dict[str, tuple[float, float]]:
        """Where the locked phone has the key of each digit; it lights the screen for that.

        A locked desk tells no program what its page shows, so the keys'
        places are read from the picture of the screen.
        """

        async def pad() -> dict[str, tuple[float, float]] | None:
            await self.lit()
            with Image.open(await self.vm.screen.screenshot("pin-pad")) as picture:
                return keys_of(picture)

        async def evidence() -> str:
            return str(await self.vm.screen.screenshot())

        # A wait: the desk says that the screen is lit before it shows a picture.
        return await self.vm.until(
            "the PIN pad on the lock screen", pad, 20, evidence=evidence
        )

    async def locked_lines(self) -> dict[str, tuple[float, float]]:
        """What the locked phone says over its PIN pad: each line, and where to touch it."""
        pad = await self.pin_pad()
        with Image.open(await self.vm.screen.screenshot("locked-lines")) as picture:
            return await anyio.to_thread.run_sync(lines_above, picture, pad["1"][1])

    async def _unlock(self) -> None:
        keys = await self.pin_pad()
        await self.lit()
        for digit in self.pin:
            await self.vm.touch.tap(*keys[digit])
        await self.desk.shows_status("the phone unlocked", lambda s: not s["locked"])


@dataclass(frozen=True, slots=True)
class App:
    """An app that :meth:`Phone.open_app` opened."""

    phone: Phone
    name: str
    window: str
    """Its window's id in ``domicile list-windows``."""
    find: Finder | None = None

    async def show(self) -> None:
        """Its window in front: from its card in Recents, if another is."""
        await self.phone._prepare()
        if not await self._in_front():
            await self.phone.recents()
            await self.phone._tap("listitem", self.name)

            async def shown() -> bool | None:
                return await self._in_front() or None

            await self.phone.vm.until(
                f"{self.name} in front", shown, 20, poll=0.2, evidence=self._evidence
            )

    async def tap(self, what: str) -> None:
        """The element that this app's finder has under the name *what*.

        An app module needs no finder: *what* is a label, a placeholder or a
        text of its page.
        """
        await self.show()
        left, top, right, bottom = await (
            self.find(what) if self.find else self.phone.desk.element(self.window, what)
        )
        window = await self.phone.desk.front()
        await self.phone.vm.touch.tap(
            window.x + (left + right) / 2, window.y + (top + bottom) / 2
        )

    async def shows(self, text: str, timeout: float = 20) -> None:
        """Until the app module's page has *text* somewhere."""

        async def there() -> bool | None:
            return text in await self._page() or None

        await self.phone.vm.until(
            f"{text!r} in {self.name}", there, timeout, 0.2, self._page
        )

    async def _page(self) -> str:
        return str(await self.phone.desk.js("document.body.innerText", self.window))

    async def close(self) -> None:
        """From its card in Recents."""
        await self.phone.recents()
        await self.phone._tap("button", f"Close {self.name}")

        async def gone() -> bool | None:
            rows = await self.phone.desk.windows()
            return all(row["id"] != self.window for row in rows) or None

        await self.phone.vm.until(
            f"{self.name} closed", gone, 20, poll=0.2, evidence=self._evidence
        )

    async def _in_front(self) -> bool:
        state = await self.phone.desk.state()
        return (
            not state["home"]
            and not state["recents"]
            and state["drawer"] == 0
            and any(
                row["id"] == self.window and row["focused"]
                for row in await self.phone.desk.windows()
            )
        )

    async def _evidence(self) -> str:
        return f"{await self.phone.desk.state()}; the windows are {await self.phone.desk.windows()}"
