"""How soon the locked phone rings and answers, idle and with every processor busy.

Every other phase waits long for each state, so a slow answer passes there. The times are the guest's buses' own.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from domicile_fakes import CallState, Feedback, Modem
from domicile_phone import ANSWER, HANG_UP, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machine, Machines

CALLER = "+46700000009"
RING, ANSWERED = 1.0, 1.0
"""Seconds that a caller or a finger may wait, on an idle phone."""


@dataclass(frozen=True, slots=True)
class Heard:
    """What went over a bus, and when, in the guest's seconds."""

    at: float
    kind: str
    member: str


async def heard(vm: Machine, bus: str) -> list[Heard]:
    # `Any`: busctl's records, of which three fields are read.
    lines: list[dict[str, Any]] = [
        json.loads(line)
        for line in (await vm.files.read_text(f"/run/{bus}.json")).splitlines()
        if line.endswith("}")
    ]
    return [
        Heard(line["timestamp-realtime"] / 1e6, line["type"], line.get("member") or "")
        for line in lines
    ]


def first(said: list[Heard], member: str, after: float) -> float:
    return next(each.at for each in said if each.member == member and each.at >= after)


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem, feedback = Phone(vm), Modem(vm), Feedback(vm)
    # On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is None or device.capture is not None:
        return
    width, height = vm.screen.size

    async def a_call(when: str) -> tuple[float, float]:
        started = float((await vm.succeed("date +%s.%N")).stdout)
        call = await modem.rings(CALLER)
        await feedback.until_rings(True)
        await vm.screen.wait("Incoming call")
        tapped = float((await vm.succeed("date +%s.%N")).stdout)
        await vm.touch.tap(width * ANSWER[0], height * ANSWER[1])
        await modem.until(call, CallState.ACTIVE)
        await vm.touch.tap(width * HANG_UP[0], height * HANG_UP[1])
        await modem.until(call, CallState.OVER)
        await feedback.until_rings(False)

        system, session = await heard(vm, "system"), await heard(vm, "session")
        rang = first(session, "TriggerFeedback", started) - first(
            system, "CallAdded", started
        )
        answered = first(system, "Accept", tapped) - tapped
        asked = sum(
            each.member == "CheckAuthorization" and each.at >= started
            for each in system
        )
        print(
            f"{when}: rings after {rang:.3f} s, answers {answered:.3f} s after the tap, polkit asked {asked} times"
        )
        return rang, answered

    await phone.close_all()
    await phone.lock()
    await vm.succeed(
        "systemd-run --unit=hear-system --property=StandardOutput=truncate:/run/system.json"
        " busctl --system --json=short monitor"
    )
    await vm.succeed(
        "systemd-run --unit=hear-session --uid=alice --setenv=XDG_RUNTIME_DIR=/run/user/1000"
        " --property=StandardOutput=truncate:/run/session.json busctl --user --json=short monitor"
    )
    rang, answered = await a_call("idle")
    await vm.succeed(
        "systemd-run --unit=busy sh -c 'for n in 1 2 3 4 5 6 7 8; do while :; do :; done & done; wait'"
    )
    await a_call("busy")
    await vm.units.stop("busy", wait=30)
    await vm.units.stop("hear-system", wait=30)
    await vm.units.stop("hear-session", wait=30)
    await phone.home()

    assert rang < RING
    assert answered < ANSWERED
