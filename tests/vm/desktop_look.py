"""Other apps read the desktop shell's colours and fonts from the settings portal."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines

GNOME = "org.gnome.desktop.interface"


async def test(vms: Machines) -> None:
    pc = vms.pc
    desk = Desk(pc)
    await desk.ready()

    async def wears(scheme: str) -> dict[str, str]:
        """Until apps get *scheme*; its colours."""

        async def told() -> dict[str, str] | None:
            tokens = await desk.tokens()
            worn = tokens.get("scheme", {}).get("slug") == scheme
            return tokens["colors"] if worn else None

        async def evidence() -> str:
            return f"the tokens are {await desk.tokens()}"

        return await pc.until(f"apps in {scheme}", told, 20, 0.2, evidence)

    mocha = await wears("catppuccin-mocha")
    assert mocha["vm-mark"] == "from the config file", mocha
    tokens = await desk.tokens()
    assert tokens["fonts"]["ui-font-mono"].startswith('"Hack Nerd Font Mono"'), tokens
    mono = await desk.setting(GNOME, "monospace-font-name")
    assert mono == "Hack Nerd Font Mono 10", repr(mono)
    # Nobody named a text font, so apps keep theirs.
    text = await desk.setting(GNOME, "font-name")
    assert text is None, repr(text)

    await desk.run("send-shell", "theme", "nord")
    nord = await wears("nord")
    assert nord["ui-accent-normal"] != mocha["ui-accent-normal"], nord
    assert nord["vm-mark"] == "from the config file", nord

    # Each change waits for the one before it: the last one stands.
    for scheme in ("gruvbox-light-medium", "nord", "reset"):
        await desk.run("send-shell", "theme", scheme)
    assert await wears("catppuccin-mocha") == mocha

    async def turned() -> bool | None:
        return (await desk.tokens())["scheme"]["slug"] != "catppuccin-mocha" or None

    await pc.never("apps in another scheme after the reset", turned, 3)
