"""Build the SDK from a revision of the domicile checkout into .fork-sdk/sdk.tgz.

The desktop runs that revision's engine, and the published SDK lags its wire
protocol. REF defaults to ``octopus``, the bookmark croshome builds the engine
from. The tree is exported with ``git archive``, so the checkout and its
workspaces stay as they are. A packed tarball, not a ``file:`` directory: the
checkout's ``package.json`` holds ``catalog:`` and ``workspace:`` versions only
its own workspace resolves.

Runs from the repository root (the task ``cd``\\ s there first).
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def run(*args: str, cwd: Path) -> None:
    subprocess.run(args, cwd=cwd, check=True, stdout=sys.stderr)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("ref", nargs="?", default="octopus")
    args = parser.parse_args()

    here = Path.cwd()
    checkout = Path(os.environ.get("DOMICILE_CHECKOUT", here.parent / "domicile"))
    rev = subprocess.run(
        ["git", "-C", str(checkout), "rev-parse", args.ref],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    print(f"sdk: building domicile {rev}", file=sys.stderr)

    with tempfile.TemporaryDirectory() as scratch:
        tree = Path(scratch) / "tree"
        packed = Path(scratch) / "packed"
        tree.mkdir()
        with subprocess.Popen(
            ["git", "-C", str(checkout), "archive", rev], stdout=subprocess.PIPE
        ) as archive:
            subprocess.run(["tar", "-x", "-C", str(tree)], stdin=archive.stdout, check=True)
        if archive.returncode != 0:
            raise RuntimeError(f"git archive {rev} failed")
        run("bun", "install", "--frozen-lockfile", cwd=tree)
        core = tree / "platform/sdk/core"
        run("bun", "run", "build", cwd=core)
        run("bun", "pm", "pack", "--destination", str(packed), cwd=core)
        tarballs = list(packed.glob("*.tgz"))
        if len(tarballs) != 1:
            raise RuntimeError(f"bun pm pack left {len(tarballs)} tarballs, not one")
        target = here / ".fork-sdk/sdk.tgz"
        old = Path(scratch) / "old.tgz"
        target.parent.mkdir(exist_ok=True)
        if target.exists():
            shutil.copy2(target, old)
        shutil.move(tarballs[0], target)
        # The tarball keeps its name and version across rebuilds, and a plain
        # install reuses the copy bun.lock's old hash names; --force reads the
        # new one. If it fails, the old tarball goes back: bun.lock still names
        # it, and every task starts with a frozen install.
        try:
            run("bun", "install", "--force", cwd=here)
        except subprocess.CalledProcessError:
            if old.exists():
                shutil.copy2(old, target)
            raise


if __name__ == "__main__":
    main()
