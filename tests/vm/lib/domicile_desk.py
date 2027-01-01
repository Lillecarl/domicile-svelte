"""A Domicile desk in a vivarium guest (nix/vm/desk.nix), from a phase or `ctl exec`.

Touches come from the guest's touchscreen or pointer, never from here: this
reads the desk, runs code in its pages, and says where an element is, in the
pixels ``vm.touch`` and ``vm.screen`` take::

    desk = Desk(vms.phone)
    await desk.ready()
    await vm.touch.tap(*(await desk.wait("button", "All apps")).at)
    await desk.js("document.title")
"""

from __future__ import annotations

import json
import shlex
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Final

from domicile_text import CROWDED, UNSCALED
from vivarium_runner import MachineError

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

    from vivarium_runner import Machine

SHELL = "shell"
"""The shell's own page, where a call takes a window."""

# Which boxes, in screen pixels, have the element that drew them (or one inside
# it) on top at their middle. The page cannot name the accessibility tree's
# nodes, so a box stands for its element.
_ON_TOP = """(boxes) => boxes.map(([x, y, width, height]) => {
  const ratio = devicePixelRatio;
  const near = (a, b) => Math.abs(a * ratio - b) <= 1;
  let hit = document.elementFromPoint((x + width / 2) / ratio, (y + height / 2) / ratio);
  for (; hit !== null; hit = hit.parentElement) {
    const box = hit.getBoundingClientRect();
    if (near(box.x, x) && near(box.y, y) && near(box.width, width) && near(box.height, height)) return true;
  }
  return false;
})"""


# The boxes, in the page's own screen pixels, of the visible elements with a
# name; of one inside another, as the word in a button, the inner one.
_NAMED = """(name) => [...document.querySelectorAll("body *")]
  .filter((each) => (each.ariaLabel ?? each.placeholder ?? each.textContent.trim()) === name)
  .filter((each, _at, all) => !all.some((other) => other !== each && each.contains(other)))
  .map((each) => each.getBoundingClientRect())
  .filter(({ width, height }) => width > 0 && height > 0)
  .map(({ left, top, right, bottom }) => [left, top, right, bottom].map((edge) => edge * devicePixelRatio))"""


@dataclass(frozen=True, slots=True)
class Element:
    """What the accessibility tree says of an element, and where it is on the screen."""

    role: str
    name: str
    x: float
    y: float
    width: float
    height: float

    @property
    def at(self) -> tuple[float, float]:
        """Its middle."""
        return self.x + self.width / 2, self.y + self.height / 2


AXE: Final = """
axe.run(document, {resultTypes: ["violations"]}).then(({violations}) =>
  violations
    .filter(({impact}) => impact === "serious" || impact === "critical")
    .flatMap(({id, nodes}) =>
      nodes.map(({html, any, all, none}) =>
        `${id}: ${html.slice(0, 160)}: ${[...any, ...all, ...none][0]?.message ?? ""}`)))
"""


@dataclass(frozen=True, slots=True)
class Desk:
    vm: Machine
    user: str = "alice"

    async def run(self, *words: str) -> str:
        """``domicile WORDS...`` as the desk's user; what it prints."""
        command = shlex.join(["domicile", *words])
        done = await self.vm.succeed(
            f"runuser -u {shlex.quote(self.user)} -- env XDG_RUNTIME_DIR=/run/user/$(id -u {shlex.quote(self.user)}) {command}"
        )
        return done.stdout

    async def cdp(self, method: str, window: str = SHELL, **params: Any) -> Any:
        """One DevTools Protocol call to a window's page.

        The methods are those of ``domicile call-devtools``. *params* and the
        answer have the protocol's shape, which differs by method.
        """
        return json.loads(
            await self.run(
                "call-devtools", "--window", window, method, json.dumps(params)
            )
        )

    async def js(self, code: str, window: str = SHELL) -> Any:
        """The value of *code* in a window's page, a promise's once it settles; any JSON."""
        answer = await self.cdp(
            "Runtime.evaluate",
            window,
            expression=code,
            returnByValue=True,
            awaitPromise=True,
        )
        if (thrown := answer.get("exceptionDetails")) is not None:
            raise RuntimeError(
                thrown.get("exception", {}).get("description") or thrown["text"]
            )
        return answer["result"].get("value")

    async def state(self) -> dict[str, Any]:
        """The phone shell's ``send-shell state``; its fields are the shell's."""
        answer: dict[str, Any] = json.loads(await self.run("send-shell", "state"))
        return answer

    async def status(self) -> dict[str, Any]:
        """``domicile status --json``: ``locked``, ``screens_off`` and more. A locked desk answers it, and no :meth:`state`."""
        answer: dict[str, Any] = json.loads(await self.run("status", "--json"))
        return answer["status"]

    async def setting(self, namespace: str, key: str) -> str | None:
        """A text setting as Domicile gives it to the settings portal, which every app reads; ``None`` for one it has not."""
        command = shlex.join(
            [
                *("busctl", "--user", f"--machine={self.user}@.host", "--json=short"),
                *("call", "org.freedesktop.impl.portal.desktop.domicile"),
                "/org/freedesktop/portal/desktop",
                *("org.freedesktop.impl.portal.Settings", "ReadAll"),
                *("as", "1", namespace),
            ]
        )
        answer = json.loads((await self.vm.succeed(command)).stdout)
        value = answer["data"][0].get(namespace, {}).get(key)
        return None if value is None else str(value["data"])

    async def tokens(self) -> dict[str, dict[str, str]]:
        """The look the shell publishes to Domicile's own apps: category, name, value."""
        text = await self.setting("com.domicile_desktop.appearance", "theme-overrides")
        tokens: dict[str, dict[str, str]] = json.loads(text or "{}")
        return tokens

    async def accessible(self, place: str) -> None:
        """Nothing in the shell's page is a serious fault to axe-core: names, roles, contrast.

        *place* says in the failure what was on the screen.
        """
        if await self.js("typeof window.axe") != "object":
            source = await self.vm.files.read_text("/etc/axe.min.js")
            await self.js("window.axeSource = ''")
            # The engine takes no longer request than 64 KiB.
            for at in range(0, len(source), 24_000):
                part = json.dumps(source[at : at + 24_000])
                await self.js(f"window.axeSource += {part}; undefined")
            await self.js("(0, eval)(window.axeSource); delete window.axeSource")
        faults: list[str] = await self.js(AXE)
        assert not faults, f"{place}:\n" + "\n".join(faults)

    async def text_fits(self, place: str, window: str = SHELL) -> None:
        """Every text in a window's page takes the text size setting, and none is cut, crowded or on top of another.

        *place* says in the failure what was on the screen.
        """
        faults: list[str] = await self.js(CROWDED, window)
        faults += [f"not scaled: {text}" for text in await self.js(UNSCALED, window)]
        assert not faults, f"{place}:\n" + "\n".join(faults)

    async def windows(self) -> list[dict[str, Any]]:
        """``domicile list-windows --json``."""
        rows: list[dict[str, Any]] = json.loads(
            await self.run("list-windows", "--json")
        )
        return rows

    async def transform(self) -> str:
        """How the desk turned its first display: ``normal``, ``rotate-90``, ``rotate-180`` or ``rotate-270``."""
        rows = json.loads(await self.run("list-displays", "--json"))
        return rows[0]["transform"]

    async def front(self) -> Element:
        """The focused window, an app's or a page's, for what it says of its own insides."""
        row = next(row for row in await self.windows() if row["focused"])
        if row["kind"] == "browser":
            focused, selector = (
                row["engine_id"],
                f'webview[window="{row["engine_id"]}"]',
            )
        else:
            focused = (await self.state())["focused"]
            selector = f'app[app-id="{focused}"]'
        x, y, width, height = await self.js(
            f"""(() => {{
              const box = document.querySelector({json.dumps(selector)}).getBoundingClientRect();
              return [box.x, box.y, box.width, box.height].map((each) => each * devicePixelRatio);
            }})()"""
        )
        return Element("app", focused, x, y, width, height)

    async def element(
        self, window: str, name: str, timeout: float = 20
    ) -> tuple[float, float, float, float]:
        """Where a page has the one control or text of this *name*, once it rests: left, top, right and bottom, in its pixels.

        The name is the control's label or placeholder, or the whole text of
        an element.
        """
        before: list[tuple[float, float, float, float]] = []

        async def rests() -> tuple[float, float, float, float] | None:
            nonlocal before
            now = await self.js(f"({_NAMED})({json.dumps(name)})", window)
            still, before = now == before, now
            return tuple(now[0]) if still and len(now) == 1 else None

        async def evidence() -> str:
            shown = await self.js("document.body.innerText", window)
            return f"{len(before)} matched; the page shows:\n{shown}"

        return await self.vm.until(
            f"one element {name!r}", rests, timeout, poll=0.2, evidence=evidence
        )

    async def ready(self, timeout: float = 180) -> None:
        """Until the shell's page answers and serves its commands, or the desk is locked: then no page answers."""

        refused = ""

        async def commands() -> str | None:
            nonlocal refused
            try:
                if (await self.status())["locked"]:
                    return "locked"
                await self.js("1")
                return await self.run("list-shell-commands") or None
            except MachineError as error:
                refused = str(error)
                return None

        async def evidence() -> str:
            return refused

        await self.vm.until(
            "the desk's shell to answer", commands, timeout, evidence=evidence
        )

    async def find(
        self, role: str | None = None, name: str | None = None
    ) -> list[Element]:
        """The shell's named elements a finger can reach: on the screen, with nothing over their middle.

        *role* and *name* are the accessibility tree's, the name whole. An
        element under another still counts.
        """
        # One snapshot for every box: a call for each took 13 s for a keyboard.
        tree = await self.cdp("Accessibility.getFullAXTree")
        page = (await self.cdp("DOMSnapshot.captureSnapshot", computedStyles=[]))[
            "documents"
        ][0]
        ids, layout = page["nodes"]["backendNodeId"], page["layout"]
        boxes = {
            ids[node]: box
            for node, box in zip(layout["nodeIndex"], layout["bounds"], strict=True)
        }
        found = []
        for node in tree["nodes"]:
            box = boxes.get(node.get("backendDOMNodeId"))
            if node["ignored"] or box is None:
                continue
            element = Element(
                node["role"]["value"],
                node.get("name", {}).get("value", "").strip(),
                *box,
            )
            if (
                element.name
                and role in (None, element.role)
                and name in (None, element.name)
            ):
                found.append(element)
        places = [(each.x, each.y, each.width, each.height) for each in found]
        on_top = await self.js(f"({_ON_TOP})({json.dumps(places)})")
        return [each for each, reached in zip(found, on_top, strict=True) if reached]

    async def wait(
        self, role: str, name: str, timeout: float = 20, first: bool = False
    ) -> Element:
        """The one element of this role and name, once it is there and has stopped moving.

        *first* takes the first where several have the name, such as an app
        among the most used and in the whole list.
        """
        before: list[Element] = []

        async def still() -> Element | None:
            nonlocal before
            now = await self.find(role, name)
            settled = now == before
            before = now
            return now[0] if settled and (len(now) == 1 or (first and now)) else None

        async def names() -> str:
            return f"{len(before)} matched; the {role}s are {[each.name for each in await self.find(role)]}"

        return await self.vm.until(
            f"one {role} {name!r}", still, timeout, poll=0.2, evidence=names
        )

    async def shows(
        self, what: str, check: Callable[[dict[str, Any]], bool], timeout: float = 20
    ) -> dict[str, Any]:
        """The shell's :meth:`state` once *check* takes it."""
        return await self._once(what, self.state, check, timeout)

    async def shows_status(
        self, what: str, check: Callable[[dict[str, Any]], bool], timeout: float = 20
    ) -> dict[str, Any]:
        """The desk's :meth:`status` once *check* takes it."""
        return await self._once(what, self.status, check, timeout)

    async def _once(
        self,
        what: str,
        read: Callable[[], Awaitable[dict[str, Any]]],
        check: Callable[[dict[str, Any]], bool],
        timeout: float,
    ) -> dict[str, Any]:
        last: dict[str, Any] = {}

        async def met() -> dict[str, Any] | None:
            nonlocal last
            last = await read()
            return last if check(last) else None

        async def evidence() -> str:
            return json.dumps(last)

        return await self.vm.until(what, met, timeout, poll=0.2, evidence=evidence)
