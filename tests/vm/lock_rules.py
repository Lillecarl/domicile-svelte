"""A polkit rule opens one service to the locked desk, by a fact of the moment, and never holds the passphrase."""

from __future__ import annotations

import time
from typing import TYPE_CHECKING, Any

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machine, Machines

NOTICE = "a polkit rule allowed the lock screen's D-Bus call"


async def asked(vm: Machine) -> int:
    path = "/run/light/asked"
    return int(await vm.files.read_text(path)) if await vm.files.exists(path) else 0


async def test(vms: Machines) -> None:
    vm = vms.ruled
    desk = Desk(vm)
    await desk.ready()
    # The machine is as shipped: polkitd is not root, and the light is a third user.
    users = (
        await vm.succeed(
            "ps -o user= -C polkitd; ps -o user= -p $(systemctl show -P MainPID light)"
        )
    ).stdout.split()
    assert users == ["polkituser", "light"], users

    # An open desk asks no rule: this one says no.
    await desk.js("testCall('Set', 'b', [false])")
    assert await asked(vm) == 1

    await desk.js("document.querySelector('#lock').click()")

    async def locked() -> bool | None:
        return (await desk.status())["locked"] or None

    await vm.until("the desk locked", locked, 20)

    async def grew(from_: int) -> bool | None:
        return await asked(vm) > from_ or None

    # Not armed: polkit is asked again and again, and says no.
    async def never() -> bool | None:
        return await grew(1)

    await vm.never("a call the rule refuses", never, 3)
    await vm.files.write_text("/run/light/armed", "")
    await vm.until("the armed light is set from the lock screen", lambda: grew(1), 10)
    await vm.files.remove("/run/light/armed")

    # The light is disarmed, so the shell goes on to the rule that never ends.
    async def looping() -> bool | None:
        # A rule runs in a thread; twice, as a quick rule is seen running too.
        running = "grep -q ') R ' /proc/$(pidof polkitd)/task/*/stat"
        done = await vm.execute(f"{running} && sleep 0.5 && {running}")
        return done.returncode == 0 or None

    await vm.until("polkitd in the endless rule", looping, 10, poll=0.1)
    started = time.monotonic()
    await vm.screen.send_chars("opensesame\n")

    async def opened() -> bool | None:
        return not (await desk.status())["locked"] or None

    await vm.until("the passphrase opens the desk", opened, 10, poll=0.1)
    took = time.monotonic() - started
    still = await looping()
    print(f"unlocked in {took:.1f} s, the rule still running: {bool(still)}")
    assert still, "the rule had ended, so this shows nothing"

    # The match started while locked, and hears each call that was made.
    answers = await desk.js("testAnswers()")
    matches = {a["member"]: a for a in answers if a["member"].startswith("match ")}
    assert "ok" in matches["match net.example.Light"], matches
    assert "err" in matches["match net.example.Other"], matches
    assert all(a["locked"] for a in matches.values()), matches

    async def looped() -> list[Any] | None:
        answers = await desk.js("testAnswers()")
        return answers if any(a["member"] == "Loop" for a in answers) else None

    answers = await vm.until("the endless rule's answer", looped, 10)
    answers = [a for a in answers if not a["member"].startswith("match ")]
    for answer in answers[:4] + answers[-3:]:
        print(answer)
    while_locked = [
        a
        for a in answers
        if a["member"] in ("Throw", "Loop")
        or (a["member"] == "Set" and a is not answers[0])
    ]
    assert "ok" in answers[0]
    assert "err" in answers[1], "Set(false)"
    assert all("err" in a for a in answers if a["member"] in ("Throw", "Loop"))
    made = sum("ok" in a for a in while_locked)
    assert made >= 1
    # Only the calls made are logged, each of them.
    # greetd starts this desk on a terminal, so the desk keeps its lines itself.
    notices = (await desk.run("logs")).count(NOTICE)
    print(
        f"{made} calls made while locked, {notices} logged, {sorted(a['ms'] for a in while_locked if 'ok' in a)} ms"
    )
    assert notices == made
    assert await asked(vm) == made + 1
    assert await desk.js("testHeard()") == ["Turned"] * made

    # Locked again, a rule that never ends holds up the other rules' calls until
    # polkitd ends it, and nothing that needs no rule.
    await vm.files.write_text("/run/light/armed", "")
    await desk.js(
        "globalThis.testOutage = true; document.querySelector('#lock').click()"
    )
    await vm.until("the desk locked again", locked, 20)
    before = await asked(vm)
    await vm.until("a rule's call is made again", lambda: grew(before), 40)
    await vm.screen.send_chars("opensesame\n")
    await vm.until("the desk opens again", opened, 20)
    cost = await desk.js("globalThis.testCost")
    print("a rule that never ends:", cost)
    assert cost["readout"]["ok"]
    assert cost["readout"]["ms"] < 500
    assert cost["locked"]
    assert cost["back"] < 20_000

    # Another user is no owner of the action, so cannot ask it with a call's fields.
    bob = await vm.execute(
        "runuser -u bob -- sh -c 'pkcheck --action-id org.domicile.lock.dbus-call --process $$ --detail member Set'"
    )
    print("bob:", bob.returncode, (bob.stdout + bob.stderr).strip()[-120:])
    assert bob.returncode != 0
    assert "Only trusted callers" in bob.stdout + bob.stderr
