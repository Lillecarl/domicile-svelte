#!/usr/bin/env agent-python
"""Load a shell bundle onto the running desk, and fall back to the last good one if it is refused.

Usage: live-load.py SHELL_JS [--keep DIR]

A shell that throws while it loads leaves the desk with no shell at all: the
compositor has dropped the old one by then, so the screen shows only its
background and the cursor. This loads SHELL_JS; when the desk takes it, it is
kept in DIR as the last good bundle. When the desk refuses it, the last good
bundle is loaded again at once.

Prints JSON on stdout: which bundle the desk runs now, and the refusal if
there was one. Exits 1 when SHELL_JS was refused, 2 when the fallback failed
too or there was none.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

DEFAULT_KEEP = (
    Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local/state"))
    / "domicile-svelte"
)


def save_session() -> None:
    """Has the running shell write its layout, so the next one restores it as it is now.

    The shell saves a moment after the layout changes; a reload inside that
    moment restored an older layout. A shell older than the command cannot.
    """
    ran = subprocess.run(
        ["domicile", "send-shell", "session", "save"],
        capture_output=True,
        text=True,
        check=False,
    )
    if ran.returncode != 0:
        print(
            f"live-load: the running shell did not save its layout: {ran.stderr.strip() or ran.returncode}",
            file=sys.stderr,
        )


def load(bundle: Path) -> str | None:
    """The desk's refusal, or None when it took the bundle."""
    ran = subprocess.run(
        ["domicile", "load-shell", str(bundle)],
        capture_output=True,
        text=True,
        check=False,
    )
    return (
        None
        if ran.returncode == 0
        else (ran.stderr.strip() or f"exit {ran.returncode}")
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument(
        "--keep",
        type=Path,
        default=DEFAULT_KEEP,
        help="where the last good bundle lives",
    )
    options = parser.parse_args()
    good = options.keep / "last-good-shell.js"
    save_session()
    refused = load(options.shell.resolve())
    if refused is None:
        options.keep.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(options.shell, good)
        print(json.dumps({"running": str(options.shell), "kept": str(good)}))
        return 0
    if not good.exists():
        print(
            json.dumps({"running": None, "refused": refused, "fallback": "none kept"})
        )
        return 2
    fallback = load(good)
    print(
        json.dumps(
            {
                "running": None if fallback else str(good),
                "refused": refused,
                "fallback": fallback,
            }
        )
    )
    return 2 if fallback else 1


if __name__ == "__main__":
    sys.exit(main())
