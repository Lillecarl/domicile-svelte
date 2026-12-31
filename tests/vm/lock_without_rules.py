"""Without the module's rules a locked desk makes no such call, whatever the light says."""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_desk import Desk

if TYPE_CHECKING:
    from vivarium_runner import Machines


async def test(vms: Machines) -> None:
    vm = vms.unruled
    desk = Desk(vm)
    await desk.ready()
    await vm.files.write_text("/run/light/armed", "")
    await desk.js("document.querySelector('#lock').click()")

    async def is_(locked: bool) -> bool | None:
        return (await desk.status())["locked"] == locked or None

    await vm.until("the desk locked", lambda: is_(True), 20)

    async def called() -> bool | None:
        return await vm.files.exists("/run/light/asked") or None

    await vm.never("a call from the lock screen", called, 5)
    await vm.screen.send_chars("opensesame\n")
    await vm.until("the passphrase opens the desk", lambda: is_(False), 20)
    answers = await desk.js("testAnswers()")
    print(len(answers), "calls:", answers[0], answers[-1])
    assert len(answers) > 5
    assert all("err" in a for a in answers if a["locked"])
