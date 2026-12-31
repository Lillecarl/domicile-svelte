"""Sound that a test can tell apart: plays a tone into a PipeWire node, and measures tones in a recording.

``tones.py play NODE HZ`` plays until it is stopped. ``tones.py heard FILE
HZ...`` prints how loud each tone is in FILE, from 0 to 1, as JSON; ``null``
for a file with no sound track.
"""

from __future__ import annotations

import json
import math
import struct
import subprocess
import sys

RATE = 48_000


def play(node: str, hertz: int) -> None:
    second = struct.pack(
        f"<{RATE}h",
        *(
            round(8000 * math.sin(2 * math.pi * hertz * each / RATE))
            for each in range(RATE)
        ),
    )
    words = ["pw-cat", "--playback", "--raw", "--target", node]
    words += ["--rate", str(RATE), "--channels", "1", "--format", "s16", "-"]
    with subprocess.Popen(words, stdin=subprocess.PIPE) as player:
        while player.stdin is not None:
            player.stdin.write(second)


def loudness(samples: tuple[int, ...], hertz: int) -> float:
    turn = 2 * math.pi * hertz / RATE
    real = sum(each * math.cos(turn * at) for at, each in enumerate(samples))
    imaginary = sum(each * math.sin(turn * at) for at, each in enumerate(samples))
    return 2 * math.hypot(real, imaginary) / len(samples) / 32_768


def heard(file: str, tones: list[int]) -> dict[int, float] | None:
    words = ["ffprobe", "-v", "error", "-select_streams", "a"]
    words += ["-show_entries", "stream=index", "-of", "csv=p=0", file]
    if not subprocess.run(words, check=True, capture_output=True).stdout.strip():
        return None
    words = ["ffmpeg", "-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1"]
    words += ["-ar", str(RATE), "-f", "s16le", "-"]
    raw = subprocess.run(words, check=True, capture_output=True).stdout
    samples = struct.unpack(f"<{len(raw) // 2}h", raw)
    return {hertz: round(loudness(samples, hertz), 4) for hertz in tones}


if sys.argv[1] == "play":
    play(sys.argv[2], int(sys.argv[3]))
else:
    print(json.dumps(heard(sys.argv[2], [int(each) for each in sys.argv[3:]])))
