"""Where a call plays: the earpiece, or the loudspeaker as asked, and the card is as before once it is over.

On the locked phone and with Phone closed too: the shell sees to it, not the Phone app.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from domicile_fakes import ON_EARPIECE, ON_SPEAKER, CallSound, CallState, Ims, Modem
from domicile_phone import ANSWER, HANG_UP, SPEAKER, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

FRIEND = "+46701234567"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, ims, modem, sound = Phone(vm), Ims(vm), Modem(vm), CallSound(vm)
    await phone.close_all()
    await ims.runs()
    await sound.until("no call yet", ON_SPEAKER)

    # Phone switches it, and is gone before the call is.
    call = await ims.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await dialer.tap("Answer")
    await ims.until(call, "active")
    await sound.until("answered: on the earpiece", ON_EARPIECE)
    await dialer.tap("Speaker")
    await sound.until("Speaker pressed", ON_SPEAKER)
    await dialer.tap("Speaker")
    await sound.until("Speaker pressed again", ON_EARPIECE)
    await dialer.tap("Mute")
    await sound.until("Mute pressed", ON_EARPIECE, muted=True)
    await phone.close_all()
    await sound.until("Phone closed in the call", ON_EARPIECE, muted=True)
    await ims.hangs_up(call)
    await sound.until("the call is over, with Phone closed", ON_SPEAKER)

    # imsd says nothing as it dies.
    call = await ims.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await dialer.tap("Answer")
    await ims.until(call, "active")
    await sound.until("answered again", ON_EARPIECE)
    await ims.runs(False)
    await sound.until("imsd died in the call", ON_SPEAKER)
    await dialer.shows("Recents")
    await ims.runs()
    await phone.close_all()

    # On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is not None and device.capture is None:
        width, height = vm.screen.size

        async def touch(key: tuple[float, float]) -> None:
            await vm.touch.tap(width * key[0], height * key[1])

        await phone.lock()
        call = await ims.rings(FRIEND)
        await vm.screen.wait("Incoming call")
        await touch(ANSWER)
        await ims.until(call, "active")
        await sound.until("answered on the locked phone", ON_EARPIECE)
        await touch(SPEAKER)
        await sound.until("Speaker pressed on the locked phone", ON_SPEAKER)
        await touch(SPEAKER)
        await sound.until("Speaker pressed there again", ON_EARPIECE)
        await touch(HANG_UP)
        await ims.until(call, None)
        await sound.until("the call is over on the locked phone", ON_SPEAKER)

        call = await ims.rings(FRIEND)
        await vm.screen.wait("Incoming call")
        await touch(ANSWER)
        await ims.until(call, "active")
        await sound.until("answered there again", ON_EARPIECE)
        await ims.runs(False)
        await sound.until("imsd died in the locked phone's call", ON_SPEAKER)

        call = await modem.rings(FRIEND)
        await vm.screen.wait("Incoming call")
        await touch(ANSWER)
        await modem.until(call, CallState.ACTIVE)
        await sound.until_modem("the modem's call", AudioMode=1, SpeakerState=0)
        await touch(SPEAKER)
        await sound.until_modem("the modem's call, loud", AudioMode=1, SpeakerState=1)
        await touch(HANG_UP)
        await modem.until(call, CallState.OVER)
        await sound.until_modem("the modem's call is over", AudioMode=0)
        assert (await phone.desk.status())["locked"], "a call unlocked the phone"
        await phone.home()
    await ims.runs(False)
    await phone.close_all()
