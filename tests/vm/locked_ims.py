"""imsd's calls on the locked phone: one that the caller gives up is missed, and one that is declined is so."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from domicile_fakes import Feedback, Ims
from domicile_phone import DECLINE, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

GAVE_UP, DECLINED = "+46700000004", "+46700000005"
LOG = "/home/alice/.local/share/domicile/calls.json"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, ims, feedback = Phone(vm), Ims(vm), Feedback(vm)
    # On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is None or device.capture is not None:
        return
    width, height = vm.screen.size

    async def dark(is_dark: bool, why: str) -> None:
        await phone.desk.shows_status(why, lambda s: s["screens_off"] is is_dark)

    await phone.close_all()
    await ims.runs()
    await phone.lock()
    await dark(True, "the locked phone goes dark")

    call = await ims.rings(GAVE_UP)
    await dark(False, "the call lights it")
    await feedback.until_rings(True)
    await vm.screen.wait("Incoming call")
    await ims.hangs_up(call)
    await feedback.until_rings(False)

    call = await ims.rings(DECLINED)
    await feedback.until_rings(True)
    await vm.screen.wait("Incoming call")
    await vm.touch.tap(width * DECLINE[0], height * DECLINE[1])
    await ims.until(call, None)
    await feedback.until_rings(False)
    assert (await phone.desk.status())["locked"], "a call unlocked the phone"

    await phone.home()
    wanted = {GAVE_UP: "missed", DECLINED: "declined"}

    async def logged() -> dict[str, str]:
        if not await vm.files.exists(LOG):
            return {}
        return {
            each["number"]: each["outcome"]
            for each in json.loads(await vm.files.read_text(LOG))
        }

    async def both() -> bool | None:
        return wanted.items() <= (await logged()).items() or None

    async def evidence() -> str:
        return f"the log says {await logged()}"

    await vm.until("the calls in the log", both, 20, 0.5, evidence)
    await ims.runs(False)
    await phone.close_all()
