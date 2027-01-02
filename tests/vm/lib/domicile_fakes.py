"""The world around the phone: who calls and texts it, and what its battery does.

The other end of the services that ``nix/vm/fakes.nix`` fakes in the guest::

    modem = Modem(vms.phone)
    call = await modem.rings("+46701234567")
    ...
    await modem.until(call, CallState.ACTIVE)
"""

from __future__ import annotations

import base64
import io
import json
import shlex
from dataclasses import dataclass
from enum import IntEnum
from typing import TYPE_CHECKING, Any, Final

if TYPE_CHECKING:
    from PIL import Image
    from vivarium_runner import Machine

MOCK: Final = "org.freedesktop.DBus.Mock"

ON_EARPIECE: Final = "HiFi (Earpiece, Mic)"
ON_SPEAKER: Final = "HiFi (Mic, Speaker)"
"""The profiles of the phone's card for a call over IMS; all else plays on the second."""


async def ask(
    vm: Machine,
    service: str,
    path: str,
    method: str,
    signature: str = "",
    *args: object,
    user: str | None = None,
) -> Any:
    """Call *method* of a fake's mock interface: on the system bus, or on the session's of *user*.

    Its answer has any shape that D-Bus can carry.
    """
    words = [service, path, MOCK, method, signature, *(str(arg) for arg in args)]
    bus = "--system" if user is None else f"--user --machine={user}@.host"
    said = await vm.succeed(
        f"busctl {bus} --json=short call {shlex.join(words if signature else words[:4])}"
    )
    return json.loads(said.stdout)["data"] if said.stdout.strip() else None


class CallState(IntEnum):
    """ModemManager's MMCallState."""

    NEW = 0
    DIALING = 1
    RINGING_OUT = 2
    RINGING_IN = 3
    ACTIVE = 4
    HELD = 5
    WAITING = 6
    OVER = 7


class ModemState(IntEnum):
    """ModemManager's MMModemState."""

    LOCKED = 2
    DISABLED = 3
    ENABLING = 5
    SEARCHING = 7
    REGISTERED = 8
    DISCONNECTING = 9
    CONNECTING = 10
    CONNECTED = 11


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

    async def carries_data(self, on: bool) -> None:
        """Whether the network lets the phone connect; the refusal comes only after it began."""
        await self._ask("CarriesData", "b", str(on).lower())

    async def roams(self, abroad: bool) -> None:
        """The modem is in another operator's network, or in its own again."""
        await self._ask("Roams", "b", str(abroad).lower())

    async def until_asked(self, apn: str, roaming: bool) -> None:
        """The last data connection was asked for with this access point, and might roam or not."""

        async def now() -> tuple[str, bool]:
            name, may = await self._ask("Asked")
            return str(name), bool(may)

        async def there() -> bool | None:
            return await now() == (apn, roaming) or None

        async def evidence() -> str:
            return f"it was asked for with {await now()}"

        await self.vm.until(f"data over {apn!r} {roaming=}", there, 20, 0.2, evidence)

    async def asks_pin(self, pin: str, puk: str) -> None:
        """The SIM is locked, as when the phone starts; the *puk* opens it after three wrong ones."""
        await self._ask("AsksPin", "ss", pin, puk)

    async def sim_pin(self) -> tuple[bool, str]:
        """Whether the SIM asks for its PIN when the phone starts, and that PIN."""
        on, pin = await self._ask("SimPin")
        return bool(on), str(pin)

    async def network(self, state: ModemState, signal: int = 70) -> None:
        """The modem finds or loses the network, by itself."""
        await self._ask("Network", "iu", state, signal)

    async def state(self) -> ModemState:
        """What the modem is now."""
        (number,) = await self._ask("State")
        return ModemState(number)

    async def until_state(self, state: ModemState) -> None:
        """The phone, or the network, brought the modem there."""

        async def there() -> bool | None:
            return await self.state() is state or None

        async def evidence() -> str:
            return f"the modem is {(await self.state()).name}"

        await self.vm.until(f"the modem {state.name}", there, 20, 0.2, evidence)

    async def texts(self, number: str, text: str) -> None:
        """A text from *number* comes in."""
        await self._ask("Texts", "ss", number, text)

    async def held(self) -> list[str]:
        """The texts that the modem still has."""
        (texts,) = await self._ask("Held")
        return [str(text) for text in texts]

    async def sent(self) -> list[tuple[str, str]]:
        """The texts that the phone sent: number and text."""
        (rows,) = await self._ask("Sent")
        return [(number, text) for number, text in rows]


@dataclass(frozen=True, slots=True)
class Ims:
    """The network of a phone whose calls run over IMS, through imsd. A call is its name, such as ``ims-call-2``."""

    vm: Machine

    async def _ask(self, method: str, signature: str = "", *args: object) -> Any:
        return await ask(
            self.vm,
            "net.catcrafts.IMS1",
            "/net/catcrafts/IMS1",
            method,
            signature,
            *args,
        )

    async def runs(self, on: bool = True) -> None:
        """imsd starts and the network takes it, or it stops. The guest has none until then."""
        if on:
            await self.vm.units.start("fake-imsd", wait=60)
            await self.vm.wait_until_succeeds("busctl status net.catcrafts.IMS1", 20)
            await self.registers(True)
        else:
            await self.vm.units.stop("fake-imsd", wait=60)

    async def registers(self, on: bool) -> None:
        """The network takes the phone for calls over IMS, or drops it."""
        await self._ask("Registers", "b", on)

    async def learns_switches(self) -> None:
        """From the next call on imsd mutes and records it. imsd 1.2.7 can neither."""
        await self._ask("Learns")

    async def until_switched(self, call: str, *, muted: bool, recording: bool) -> None:
        """imsd was told to mute and to record *call*, or not to."""

        async def so() -> bool | None:
            return await self._ask("Switches", "s", call) == [muted, recording] or None

        async def evidence() -> str:
            return f"muted, recording: {await self._ask('Switches', 's', call)}"

        await self.vm.until(f"{call} {muted=} {recording=}", so, 20, 0.2, evidence)

    async def rings(self, number: str) -> str:
        """*number* calls. The call that it is, for the methods below."""
        (call,) = await self._ask("Rings", "s", number)
        return str(call)

    async def picks_up(self, call: str) -> None:
        """Whom the phone calls answers."""
        await self._ask("Picks", "s", call)

    async def hangs_up(self, call: str) -> None:
        """The other end ends the call, or gives up before an answer."""
        await self._ask("Ends", "s", call)

    async def calls(self) -> dict[str, tuple[str, str]]:
        """Each call that imsd has: the number and imsd's word for the state."""
        (rows,) = await self._ask("Calls")
        return {call: (number, state) for call, number, state in rows}

    async def until(self, call: str, state: str | None) -> None:
        """The phone brought *call* there; None once it is over, as imsd then forgets it."""

        async def there() -> bool | None:
            held = (await self.calls()).get(call)
            return (None if held is None else held[1]) == state or None

        async def evidence() -> str:
            return f"the calls are {await self.calls()}"

        await self.vm.until(f"{call} {state}", there, 20, 0.2, evidence)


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


@dataclass(frozen=True, slots=True)
class Feedback:
    """What rings and shakes the phone, as feedbackd is told."""

    vm: Machine
    user: str = "alice"

    async def _ask(self, method: str) -> list[str]:
        (events,) = await ask(
            self.vm,
            "org.sigxcpu.Feedback",
            "/org/sigxcpu/Feedback",
            method,
            user=self.user,
        )
        return [str(event) for event in events]

    async def heard(self) -> list[str]:
        """Every event so far, in order."""
        return await self._ask("Heard")

    async def until_rings(self, on: bool) -> None:
        """The ring of a call that comes in, which repeats until something ends it."""

        async def so() -> bool | None:
            return ("phone-incoming-call" in await self._ask("Playing")) == on or None

        async def evidence() -> str:
            return f"playing: {await self._ask('Playing')}, heard: {await self.heard()}"

        await self.vm.until(f"the phone rings: {on}", so, 20, 0.2, evidence)


def ndef(text: str) -> bytes:
    """An NDEF message of one English text record."""
    payload = b"\x02en" + text.encode()
    return bytes((0xD1, 1, len(payload))) + b"T" + payload


@dataclass(frozen=True, slots=True)
class Reader:
    """What is held to the phone's NFC reader."""

    vm: Machine

    async def _ask(self, method: str, signature: str = "", *args: object) -> Any:
        return await ask(
            self.vm,
            "dev.lillecarl.plugd.Nfc",
            "/dev/lillecarl/plugd/nfc",
            method,
            signature,
            *args,
        )

    async def hold(
        self, message: bytes, uid: bytes = bytes.fromhex("04a1b2c3d4e580")
    ) -> None:
        """A tag to the phone's back, with an NDEF *message* on it: see :func:`ndef`."""
        await self._ask("Holds", "ss", uid.hex(), message.hex())

    async def take(self) -> None:
        """The tag away."""
        await self._ask("Takes")

    async def in_use(self) -> bool:
        """Whether an app holds the reader, which costs power and keeps it from Android."""
        (held,) = await self._ask("Held")
        return bool(held)


@dataclass(frozen=True, slots=True)
class Documents:
    """The passport or ID card at the phone's back, as plugd reads it."""

    vm: Machine

    async def _ask(self, method: str, signature: str = "", *args: object) -> Any:
        return await ask(
            self.vm,
            "dev.lillecarl.plugd.Emrtd",
            "/dev/lillecarl/plugd/emrtd",
            method,
            signature,
            *args,
        )

    async def hold(
        self,
        *,
        can: str,
        mrz: tuple[str, str, str],
        name: tuple[str, str],
        face: bytes = b"",
        genuine: bool = True,
    ) -> None:
        """A document that *can* opens, or *mrz*: its number, and the dates of birth and expiry as YYYY-MM-DD.

        *name* is the surname and the given names, *face* a JPEG. A document
        that is not *genuine* is a copy of one that is.
        """
        number, birth, expiry = mrz
        surname, given = name
        chip = {
            "can": can,
            "mrz": [number, *(day[2:].replace("-", "") for day in (birth, expiry))],
            "holder": {
                "document_type": "P",
                "issuer": "UTO",
                "document_number": number,
                "surname": surname,
                "given_names": given,
                "nationality": "UTO",
                "birth": birth,
                "sex": "F",
                "expiry": expiry,
                **({"face": face.hex()} if face else {}),
            },
            "result": "valid" if genuine else "invalid",
            "checks": [
                ["signature", "pass", ""],
                ["chip", "pass" if genuine else "fail", ""],
            ],
        }
        await self._ask("Holds", "s", json.dumps(chip))

    async def take(self) -> None:
        """The document away."""
        await self._ask("Takes")

    async def until_wanted(self) -> None:
        """Until a read waits for a document."""

        async def waits() -> bool | None:
            (waiting,) = await self._ask("Waits")
            return bool(waiting) or None

        await self.vm.until("a read waits for a document", waits, 10, 0.2)

    async def photo(self) -> bytes:
        """The photo of a card, a JPEG, once the CAN on it is looked for. :meth:`finds` ends that."""

        async def taken() -> str | None:
            (photo,) = await self._ask("Photo")
            return photo or None

        found = await self.vm.until("a photo of the card", taken, 20, 0.2)
        return base64.b64decode(found)

    async def finds(self, *cans: str) -> None:
        """What is read on that photo."""
        await self._ask("Finds", "as", len(cans), *cans)


@dataclass(frozen=True, slots=True)
class Camera:
    """What is before the phone's cameras, ``back`` and ``front``."""

    vm: Machine

    async def shows(self, picture: Image.Image, place: str = "back") -> None:
        """A picture before one of them, from its next frame on. Its size is the first picture's, 1280 by 960."""
        jpeg = io.BytesIO()
        picture.save(jpeg, "JPEG", quality=95)
        await self.vm.files.write_bytes(
            f"/run/fake-camera/{place}.jpg", jpeg.getvalue()
        )

    async def running(self) -> set[str]:
        """Which of them film."""
        said = await self.vm.succeed(
            "runuser -u alice -- env XDG_RUNTIME_DIR=/run/user/1000 pw-dump"
        )
        prefix = "fake-camera-"
        return {
            name.removeprefix(prefix)
            for each in json.loads(said.stdout)
            if (info := each.get("info")) and info.get("state") == "running"
            if (name := str(info["props"].get("node.name"))).startswith(prefix)
        }

    async def until_running(self, *places: str) -> None:
        """Until these film, and no other."""

        async def so() -> bool | None:
            return await self.running() == set(places) or None

        async def evidence() -> str:
            return f"{await self.running()} film"

        await self.vm.until(f"{places} film", so, 20, 0.2, evidence)


@dataclass(frozen=True, slots=True)
class Tunnels:
    """The WireGuard tunnels that plugd tells of."""

    vm: Machine

    async def config(self, name: str) -> str:
        """What tunnel *name* was imported from; empty for no such tunnel."""
        (config,) = await ask(
            self.vm,
            "dev.lillecarl.plugd.Wireguard",
            "/dev/lillecarl/plugd/wireguard",
            "Imported",
            "s",
            name,
        )
        return config


@dataclass(frozen=True, slots=True)
class Air:
    """The Wi-Fi networks around the phone, as NetworkManager tells them."""

    vm: Machine

    async def _ask(self, method: str, signature: str = "", *args: object) -> Any:
        return await ask(
            self.vm,
            "org.freedesktop.NetworkManager",
            "/org/freedesktop/NetworkManager",
            method,
            signature,
            *args,
        )

    async def appears(self, name: str, password: str = "", strength: int = 80) -> None:
        """A network in range, open without a *password*; or its new *strength* in percent."""
        await self._ask("Appears", "sys", name, strength, password)

    async def vanishes(self, name: str) -> None:
        await self._ask("Vanishes", "s", name)

    async def subscribed(self, name: str) -> None:
        """The phone has a profile of this *name* for mobile data; none, for an empty one."""
        await self._ask("Subscribed", "s", name)

    async def declared(self) -> None:
        """The system writes its profile for mobile data again, as at each boot of NixOS."""
        await self._ask("Declared")

    async def until_subscription(self, apn: str, roaming: bool) -> None:
        """The profile for mobile data has these values, and every section that it had."""
        wanted = (apn, roaming, ["connection", "gsm", "ipv4"])

        async def now() -> tuple[str, bool, list[str]]:
            name, may, sections = await self._ask("Subscription")
            return str(name), bool(may), sections

        async def there() -> bool | None:
            return await now() == wanted or None

        async def evidence() -> str:
            return f"the profile has {await now()}"

        await self.vm.until(f"the profile with {wanted}", there, 20, 0.2, evidence)

    async def joined(self) -> str:
        """The network that the phone is on; empty for none."""
        (name,) = await self._ask("Joined")
        return str(name)

    async def saved(self) -> list[str]:
        """The networks that the phone keeps a password or a profile for."""
        (names,) = await self._ask("Saved")
        return [str(name) for name in names]

    async def until_joined(self, name: str) -> None:
        async def there() -> bool | None:
            return await self.joined() == name or None

        async def evidence() -> str:
            return f"it is on {await self.joined()!r}, and has {await self.saved()}"

        await self.vm.until(f"the phone on {name!r}", there, 20, 0.2, evidence)


@dataclass(frozen=True, slots=True)
class BluetoothState:
    """A device as BlueZ knows it."""

    name: str
    paired: bool
    connected: bool
    trusted: bool


@dataclass(frozen=True, slots=True)
class Bluetooth:
    """The Bluetooth devices around the phone, as BlueZ tells them. A device is its address."""

    vm: Machine

    async def _ask(self, method: str, signature: str = "", *args: object) -> Any:
        return await ask(self.vm, "org.bluez", "/", method, signature, *args)

    async def appears(
        self, address: str, name: str, battery: int = 80, code: bool = False
    ) -> None:
        """A device near the phone, waiting to pair. One with a *code* to type, as a keyboard, needs an agent."""
        await self._ask("Appears", "ssbu", address, name, str(code).lower(), battery)

    async def vanishes(self, address: str) -> None:
        """Turned off, or carried away."""
        await self._ask("Vanishes", "s", address)

    async def known(self) -> dict[str, BluetoothState]:
        """The devices BlueZ has, by address."""
        (rows,) = await self._ask("Devices")
        return {address: BluetoothState(*row) for address, *row in rows}

    async def until(self, address: str, paired: bool, connected: bool) -> None:
        """The phone brought the device there. One that it forgot is neither."""

        async def there() -> bool | None:
            held = (await self.known()).get(address)
            now = (False, False) if held is None else (held.paired, held.connected)
            return now == (paired, connected) or None

        async def evidence() -> str:
            return f"BlueZ has {await self.known()}"

        await self.vm.until(
            f"{address} {paired=} {connected=}", there, 20, 0.2, evidence
        )


MUSIC: Final = 1000
"""The tone that ``nix/vm/sound.nix`` plays on the speaker, in hertz."""
VOICE: Final = 440
"""The tone in the room, at the microphone."""


@dataclass(frozen=True, slots=True)
class CallSound:
    """Where a call plays: the card of a Fairphone 4 and callaudiod."""

    vm: Machine

    async def _as_user(self, *command: str) -> str:
        done = await self.vm.succeed(
            "runuser -u alice -- env XDG_RUNTIME_DIR=/run/user/1000 "
            + shlex.join(command)
        )
        return done.stdout

    async def _state(self) -> tuple[str, bool]:
        """The card's profile, and whether the microphone is muted."""
        listed = json.loads(await self._as_user("pactl", "-f", "json", "list"))
        # PipeWire finds the card a moment after the desk starts.
        profile = next(
            (
                each["active_profile"]
                for each in listed["cards"]
                if each["name"].startswith("alsa_card.")
            ),
            "no card",
        )
        microphone = next(
            each for each in listed["sources"] if each["name"] == "fake-microphone"
        )
        return profile, microphone["mute"]

    async def until(self, why: str, profile: str, muted: bool = False) -> None:
        """Until the card is on *profile* and the microphone's mute is *muted*."""

        async def there() -> bool | None:
            return await self._state() == (profile, muted) or None

        async def evidence() -> str:
            return f"the card and the mute are {await self._state()}"

        await self.vm.until(why, there, 15, 0.3, evidence)

    async def of_modem(self) -> dict[str, int]:
        """callaudiod's ``AudioMode``, ``SpeakerState`` and ``MicState``."""
        said = await self._as_user(
            "busctl",
            "--user",
            "--json=short",
            "call",
            "org.mobian_project.CallAudio",
            "/org/mobian_project/CallAudio",
            "org.freedesktop.DBus.Properties",
            "GetAll",
            "s",
            "org.mobian_project.CallAudio",
        )
        return {
            name: value["data"] for name, value in json.loads(said)["data"][0].items()
        }

    async def until_modem(self, why: str, **wanted: int) -> None:
        """Until callaudiod's properties are as *wanted*."""

        async def there() -> bool | None:
            return wanted.items() <= (await self.of_modem()).items() or None

        async def evidence() -> str:
            return f"callaudiod says {await self.of_modem()}"

        await self.vm.until(why, there, 15, 0.3, evidence)


@dataclass(frozen=True, slots=True)
class Sound:
    """What there is to hear: music on the guest's speaker, and a voice at its microphone."""

    vm: Machine

    async def plays(self, on: bool = True) -> None:
        """The music starts, or stops. The room is never quiet."""
        verb = "start" if on else "stop"
        await self.vm.succeed(
            f"systemctl --user --machine=alice@.host {verb} fake-music"
        )

    async def heard(self, file: str) -> set[int] | None:
        """Which of :data:`MUSIC` and :data:`VOICE` a recording has; ``None`` without a sound track."""
        said = await self.vm.succeed(
            shlex.join(["tones", "heard", file, str(MUSIC), str(VOICE)])
        )
        loud = json.loads(said.stdout)
        return loud and {int(tone) for tone, level in loud.items() if level > 0.02}


@dataclass(frozen=True, slots=True)
class Waydroid:
    """Waydroid's session, with no Android in it: what the shell tells Android."""

    vm: Machine
    user: str = "alice"

    async def _user(self, *words: str) -> None:
        await self.vm.succeed(
            shlex.join([words[0], "--user", f"--machine={self.user}@.host", *words[1:]])
        )

    async def starts(self) -> None:
        """Android starts, and knows nothing of what an earlier session was told."""
        await self.vm.files.write_text(self._properties, "")
        await self.vm.files.set_owner(self._properties, self.user, "users")
        await self._user(
            "systemd-run", "--unit=fake-waydroid", "--collect", "--quiet",
            "/run/current-system/sw/bin/waydroid", "session", "start",
        )  # fmt: skip

    async def stops(self) -> None:
        await self._user("systemctl", "stop", "fake-waydroid")

    @property
    def _properties(self) -> str:
        return f"/home/{self.user}/waydroid.properties"

    async def told(self) -> dict[str, str]:
        """Each property that the shell set in this session, as it is now."""
        lines = (await self.vm.files.read_text(self._properties)).splitlines()
        return dict(line.split("=", 1) for line in lines)

    async def until_told(self, name: str, value: str) -> None:
        async def so() -> bool | None:
            return (await self.told()).get(name) == value or None

        async def evidence() -> str:
            return f"Android was told {await self.told()}"

        await self.vm.until(f"{name}={value} in Android", so, 20, 0.5, evidence)
