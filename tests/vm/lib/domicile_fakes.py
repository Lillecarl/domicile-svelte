"""The world around the phone: who calls and texts it, and what its battery does.

The other end of the services that ``nix/vm/fakes.nix`` fakes in the guest::

    modem = Modem(vms.phone)
    call = await modem.rings("+46701234567")
    ...
    await modem.until(call, CallState.ACTIVE)
"""

from __future__ import annotations

import json
import shlex
from dataclasses import dataclass
from enum import IntEnum
from typing import TYPE_CHECKING, Any, Final

if TYPE_CHECKING:
    from vivarium_runner import Machine

MOCK: Final = "org.freedesktop.DBus.Mock"


async def ask(
    vm: Machine, service: str, path: str, method: str, signature: str = "", *args: object
) -> Any:
    """Call *method* of a fake's mock interface. Its answer has any shape that D-Bus can carry."""
    words = [service, path, MOCK, method, signature, *(str(arg) for arg in args)]
    said = await vm.succeed(
        f"busctl --system --json=short call {shlex.join(words if signature else words[:4])}"
    )
    return json.loads(said.stdout)["data"] if said.stdout.strip() else None


class CallState(IntEnum):
    """ModemManager's MMCallState."""

    NEW = 0
    DIALING = 1
    RINGING_OUT = 2
    RINGING_IN = 3
    ACTIVE = 4
    OVER = 7


@dataclass(frozen=True, slots=True)
class Modem:
    """The network that the phone's modem is on, and everybody on it."""

    vm: Machine

    async def _ask(self, method: str, signature: str = "", *args: object) -> Any:
        return await ask(
            self.vm,
            "org.freedesktop.ModemManager1",
            "/org/freedesktop/ModemManager1",
            method,
            signature,
            *args,
        )

    async def rings(self, number: str) -> str:
        """*number* calls. The call that it is, for the methods below."""
        (path,) = await self._ask("Rings", "s", number)
        return str(path)

    async def picks_up(self, call: str) -> None:
        """Whom the phone calls answers."""
        await self._ask("Picks", "o", call)

    async def hangs_up(self, call: str) -> None:
        """The other end ends the call, or gives up before an answer."""
        await self._ask("Ends", "o", call)

    async def calls(self) -> dict[str, tuple[str, CallState]]:
        """Each call that ModemManager still has: the number and the state."""
        (rows,) = await self._ask("Calls")
        return {path: (number, CallState(state)) for path, number, state, _ in rows}

    async def until(self, call: str, state: CallState) -> None:
        """The phone brought *call* there. One that it forgot is over."""

        async def there() -> bool | None:
            held = (await self.calls()).get(call)
            return (CallState.OVER if held is None else held[1]) is state or None

        async def evidence() -> str:
            return f"the calls are {await self.calls()}"

        await self.vm.until(f"{call} {state.name}", there, 20, 0.2, evidence)

    async def texts(self, number: str, text: str) -> None:
        """A text from *number* comes in."""
        await self._ask("Texts", "ss", number, text)

    async def sent(self) -> list[tuple[str, str]]:
        """The texts that the phone sent: number and text."""
        (rows,) = await self._ask("Sent")
        return [(number, text) for number, text in rows]


@dataclass(frozen=True, slots=True)
class Power:
    """The phone's battery and charger, as plugd tells them."""

    vm: Machine

    async def battery(
        self, percent: float, mode: str = "discharging", charger: bool = False
    ) -> None:
        """*mode* is plugd's: charging, discharging, resting, draining or supplying."""
        await ask(
            self.vm,
            "dev.lillecarl.plugd.Power",
            "/dev/lillecarl/plugd/power",
            "Battery",
            "dsb",
            percent,
            mode,
            str(charger).lower(),
        )
