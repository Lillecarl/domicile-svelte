#!/usr/bin/env agent-python
"""Record, query and check what the shell draws, frame by frame.

The shell's `trace` command samples every frame: each tile's drawn box,
the room that cuts it, its screen and its target, with the events between
frames (desktop/shell/src/commands.ts, shared/windows/src/frame-trace.ts).
This script drives one interaction on a desk, takes low-rate screenshots
against the same clock, loads both into DuckDB and checks them.

    trace.py record OUT [--fps 5] [--fit 640] [--area X,Y,WxH | --screen NAME] -- STEP...
    trace.py load OUT              (re)build OUT/trace.duckdb
    trace.py sql OUT QUERY         rows as JSON
    trace.py check OUT             findings as JSON; exit 1 if any
    trace.py sheet OUT             OUT/sheet.png, the screenshots in a grid

A STEP is a domicile command line, such as "send-shell overview open" or
"key super+Right", or "sleep 0.3". The desk is DOMICILE_SOCK's; domicile
must be on PATH. A trace taken by hand (`send-shell trace stop F`) loads
too: put it at OUT/trace.jsonl.

Tables: frames, tiles (with visible_* = rect cut by clip), screens,
events (data is the whole record as JSON), marks, shots. Views: motion
(each tile's step from its previous frame), spill (visible tile area on a
screen not its own).
"""

from __future__ import annotations

import argparse
import json
import math
import shlex
import subprocess
import sys
import threading
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Final

import duckdb
from PIL import Image, ImageDraw

DB: Final = "trace.duckdb"
JSONL: Final = "trace.jsonl"
SHOTS: Final = "shots.json"
SHEET: Final = "sheet.png"

# A client committing more sizes than this in any second is resizing on its own.
STORM_PER_SECOND: Final = 8
# A frame later than this many times the median frame time was dropped.
LATE_FACTOR: Final = 2.5
# A step this many times both its neighbours, and this many pixels, is a jump.
# Not against a median: an ease-out curve's early steps are many times its late ones.
JUMP_FACTOR: Final = 4.0
JUMP_PX: Final = 24.0
# A state that changes and changes back within this was never meant.
FLAP_MS: Final = 300.0
# Below this a tile is still: a reversal of smaller steps is rounding.
MOVE_PX: Final = 1.0


@dataclass(frozen=True, slots=True)
class Shot:
    index: int
    t0: float
    t1: float
    path: str


def domicile(*words: str) -> str:
    done = subprocess.run(
        ["domicile", *words], capture_output=True, text=True, check=False
    )
    if done.returncode != 0:
        raise RuntimeError(
            f"domicile {shlex.join(words)}: {done.stderr.strip() or done.stdout.strip()}"
        )
    return done.stdout


def now_ms() -> float:
    return time.time() * 1000


class Shooter:
    """Screenshots at up to `fps`, each stamped with when it began and ended."""

    def __init__(self, out: Path, fps: float, fit: int, area: str | None) -> None:
        self.out = out / "frames"
        self.out.mkdir(parents=True, exist_ok=True)
        self.period = 1 / fps
        self.fit = fit
        self.area = area
        self.shots: list[Shot] = []
        self.stopped = threading.Event()
        self.thread = threading.Thread(target=self.run, daemon=True)

    def take(self) -> None:
        path = self.out / f"{len(self.shots):04d}.png"
        words = ["screenshot", "--fit", str(self.fit)]
        if self.area is not None:
            words += ["--area", self.area]
        t0 = now_ms()
        domicile(*words, str(path))
        self.shots.append(Shot(len(self.shots), t0, now_ms(), str(path)))

    def run(self) -> None:
        while not self.stopped.is_set():
            began = time.monotonic()
            self.take()
            self.stopped.wait(max(0.0, self.period - (time.monotonic() - began)))

    def start(self) -> None:
        self.take()
        self.thread.start()

    def stop(self) -> list[Shot]:
        self.stopped.set()
        self.thread.join()
        self.take()
        return self.shots


def screen_area(name: str | None) -> str | None:
    """The `--area` of the monitor called `name`, by any of its names."""
    if name is None:
        return None
    for display in json.loads(domicile("list-displays", "--json")):
        if name in display["names"] or name == display["name"]:
            (x, y), (w, h) = display["position"], display["size"]
            return f"{x},{y},{w}x{h}"
    raise SystemExit(f"no display called {name}")


def record(options: argparse.Namespace) -> int:
    out: Path = options.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    steps: list[str] = options.steps
    domicile("send-shell", "trace", "start", str(options.seconds), "record")
    shooter = (
        Shooter(
            out, options.fps, options.fit, options.area or screen_area(options.screen)
        )
        if options.fps > 0
        else None
    )
    try:
        if shooter is not None:
            shooter.start()
        for step in steps:
            words = shlex.split(step)
            domicile("send-shell", "trace", "mark", step)
            if words[:1] == ["sleep"]:
                time.sleep(float(words[1]))
            else:
                domicile(*words)
        still = json.loads(
            domicile("send-shell", "trace", "still", str(options.still_frames))
        )
    finally:
        shots = shooter.stop() if shooter is not None else []
        summary = json.loads(domicile("send-shell", "trace", "stop", str(out / JSONL)))
    (out / SHOTS).write_text(json.dumps([asdict(shot) for shot in shots], indent=1))
    load(out)
    if shots:
        sheet(out)
    findings = checks(out)
    print(
        json.dumps(
            {**summary, **still, "shots": len(shots), "findings": findings}, indent=1
        )
    )
    return 1 if findings else 0


def quad(value: list[float] | None, prefix: str) -> dict[str, float | None]:
    names = ("x", "y", "w", "h")
    return {
        f"{prefix}{name}": (None if value is None else value[at])
        for at, name in enumerate(names)
    }


def cut(rect: list[float], clip: list[float] | None) -> dict[str, float]:
    x, y, w, h = rect
    if clip is not None:
        cx, cy, cw, ch = clip
        left, top = max(x, cx), max(y, cy)
        right, bottom = min(x + w, cx + cw), min(y + h, cy + ch)
        x, y, w, h = left, top, max(0.0, right - left), max(0.0, bottom - top)
    return {"visible_x": x, "visible_y": y, "visible_w": w, "visible_h": h}


def load(out: Path) -> None:
    frames: list[dict[str, object]] = []
    tiles: list[dict[str, object]] = []
    screens: list[dict[str, object]] = []
    events: list[dict[str, object]] = []
    marks: list[dict[str, object]] = []
    for line in (out / JSONL).read_text().splitlines():
        record = json.loads(line)
        kind = record["k"]
        if kind == "frame":
            for name, room in record.pop("screens").items():
                screens.append(
                    {"f": record["f"], "t": record["t"], "name": name, **quad(room, "")}
                )
            frames.append({key: value for key, value in record.items() if key != "k"})
        elif kind == "tile":
            tiles.append(
                {
                    "f": record["f"],
                    "t": record["t"],
                    "key": record["key"],
                    "screen": record.get("screen"),
                    **quad(record["rect"], ""),
                    **quad(record.get("clip"), "clip_"),
                    **quad(record.get("target"), "target_"),
                    **cut(record["rect"], record.get("clip")),
                }
            )
        elif kind == "event":
            events.append(
                {
                    "f": record["f"],
                    "t": record["t"],
                    "kind": record["kind"],
                    "key": record.get("key"),
                    "data": json.dumps(record),
                }
            )
        else:
            marks.append(
                {
                    "f": record["f"],
                    "t": record["t"],
                    "kind": kind,
                    "label": record.get("label"),
                }
            )
    shots_file = out / SHOTS
    shots = json.loads(shots_file.read_text()) if shots_file.exists() else []
    (out / DB).unlink(missing_ok=True)
    with duckdb.connect(str(out / DB)) as db:
        for name, rows in {
            "frames": frames,
            "tiles": tiles,
            "screens": screens,
            "events": events,
            "marks": marks,
            "shots": shots,
        }.items():
            if name == "frames" and rows:
                # Its columns are the layout's state, whatever the shell sends.
                path = out / f".{name}.json"
                path.write_text(json.dumps(rows))
                db.execute(
                    f"CREATE TABLE {name} AS SELECT * FROM read_json(?, format='array')",
                    [str(path)],
                )
                path.unlink()
                # A state that stayed null loads as JSON; compared with a key it must be text.
                for (column,) in db.execute(
                    "SELECT column_name FROM information_schema.columns"
                    " WHERE table_name = 'frames' AND data_type = 'JSON'"
                ).fetchall():
                    db.execute(
                        f'ALTER TABLE frames ALTER "{column}" TYPE VARCHAR USING "{column}"->>\'$\''
                    )
            else:
                db.execute(f"CREATE TABLE {name} ({COLUMNS[name]})")
                if rows:
                    typed = ", ".join(
                        f"'{column}': '{kind}'"
                        for column, kind in (
                            pair.split() for pair in COLUMNS[name].split(", ")
                        )
                    )
                    path = out / f".{name}.json"
                    path.write_text(json.dumps(rows))
                    db.execute(
                        f"INSERT INTO {name} BY NAME SELECT * FROM read_json(?, format='array', columns={{{typed}}})",
                        [str(path)],
                    )
                    path.unlink()
        db.execute(VIEWS)


# Each table's columns; frames' only when it has no rows.
QUAD: Final = "x DOUBLE, y DOUBLE, w DOUBLE, h DOUBLE"
COLUMNS: Final = {
    "frames": "f BIGINT, t DOUBLE, drag VARCHAR",
    "tiles": f"f BIGINT, t DOUBLE, key VARCHAR, screen VARCHAR, {QUAD}, "
    + ", ".join(
        f"{p}{c} DOUBLE" for p in ("clip_", "target_", "visible_") for c in "xywh"
    ),
    "screens": f"f BIGINT, t DOUBLE, name VARCHAR, {QUAD}",
    "events": "f BIGINT, t DOUBLE, kind VARCHAR, key VARCHAR, data VARCHAR",
    "marks": "f BIGINT, t DOUBLE, kind VARCHAR, label VARCHAR",
    "shots": "index BIGINT, t0 DOUBLE, t1 DOUBLE, path VARCHAR",
}


VIEWS: Final = """
CREATE VIEW motion AS
SELECT *,
  x - lag(x) OVER own AS dx, y - lag(y) OVER own AS dy,
  w - lag(w) OVER own AS dw, h - lag(h) OVER own AS dh,
  t - lag(t) OVER own AS dt,
  visible_w * visible_h AS seen, lag(visible_w * visible_h) OVER own AS seen_before
FROM tiles WINDOW own AS (PARTITION BY key ORDER BY f);
CREATE VIEW actives AS
SELECT f, t, json_extract_string(data, '$.active') AS active FROM events WHERE kind = 'strip';
CREATE VIEW placed AS
SELECT f, t, key, json_extract(data, '$.box[2]')::DOUBLE * json_extract(data, '$.box[3]')::DOUBLE > 0 AS shown
FROM events WHERE kind = 'bounds';
CREATE VIEW spill AS
SELECT tiles.f, tiles.t, tiles.key, tiles.screen, screens.name AS onto,
  greatest(0, least(visible_x + visible_w, screens.x + screens.w) - greatest(visible_x, screens.x))
  * greatest(0, least(visible_y + visible_h, screens.y + screens.h) - greatest(visible_y, screens.y)) AS area
FROM tiles
JOIN screens ON screens.f = tiles.f AND screens.name IS DISTINCT FROM tiles.screen
JOIN frames ON frames.f = tiles.f
WHERE frames.drag IS DISTINCT FROM tiles.key AND area > 0;
"""


def rows(db: duckdb.DuckDBPyConnection, query: str) -> list[dict[str, object]]:
    result = db.execute(query)
    names = [column[0] for column in result.description or []]
    return [dict(zip(names, row, strict=True)) for row in result.fetchall()]


def sql(options: argparse.Namespace) -> int:
    with duckdb.connect(str(options.out / DB), read_only=True) as db:
        print(json.dumps(rows(db, options.query), indent=1, default=str))
    return 0


CHECKS: Final = {
    "spill": """
        SELECT key, screen, onto, min(f) AS first, max(f) AS last, count(*) AS frames, max(area) AS most_px
        FROM spill GROUP BY ALL ORDER BY first""",
    "late frames": f"""
        WITH steps AS (SELECT f, t - lag(t) OVER (ORDER BY f) AS dt FROM frames),
        typical AS (SELECT median(dt) AS m FROM steps)
        SELECT f, round(dt, 1) AS dt, round(m, 1) AS median FROM steps, typical
        WHERE dt > {LATE_FACTOR} * m AND dt > 25 ORDER BY f""",
    "reversals": f"""
        WITH s AS (
          SELECT key, f, dx, dy, lag(dx) OVER own AS pdx, lag(dy) OVER own AS pdy
          FROM motion WINDOW own AS (PARTITION BY key ORDER BY f))
        SELECT key, f, dx, pdx, dy, pdy FROM s
        WHERE (abs(dx) > {MOVE_PX} AND abs(pdx) > {MOVE_PX} AND sign(dx) != sign(pdx))
           OR (abs(dy) > {MOVE_PX} AND abs(pdy) > {MOVE_PX} AND sign(dy) != sign(pdy))
        ORDER BY f""",
    # Only where it shows: a hidden tab takes its new place at once, unseen.
    "jumps": f"""
        WITH s AS (
          SELECT key, f, sqrt(dx * dx + dy * dy) AS step FROM motion
          WHERE dx IS NOT NULL AND (seen > 0 OR seen_before > 0)),
        n AS (
          SELECT key, f, step, lag(step, 1, 0) OVER own AS before, lead(step, 1, 0) OVER own AS after
          FROM s WINDOW own AS (PARTITION BY key ORDER BY f))
        SELECT key, f, round(step, 1) AS step, round(before, 1) AS before, round(after, 1) AS after FROM n
        WHERE step > {JUMP_FACTOR} * greatest(before, after) AND step > {JUMP_PX} ORDER BY f""",
    # The active window going to another and back within one change: the
    # view and the keyboard visit a window nobody chose.
    "active flaps": f"""
        WITH a AS (
          SELECT f, t, active, lag(active) OVER w AS was, lead(active) OVER w AS next, lead(t) OVER w AS next_t
          FROM actives WINDOW w AS (ORDER BY t))
        SELECT f, was, active AS visited, next FROM a
        WHERE active IS DISTINCT FROM was AND next = was AND next_t - t < {FLAP_MS} ORDER BY f""",
    # A native window shown or hidden for a moment, then put back.
    "bounds flaps": f"""
        WITH p AS (
          SELECT key, f, t, shown, lag(shown) OVER w AS was, lead(shown) OVER w AS next, lead(t) OVER w AS next_t
          FROM placed WINDOW w AS (PARTITION BY key ORDER BY t))
        SELECT key, f, was, shown, next FROM p
        WHERE shown != was AND next = was AND next_t - t < {FLAP_MS} ORDER BY f""",
    "client resize storm": f"""
        WITH e AS (SELECT key, t, data FROM events WHERE kind = 'client-size')
        SELECT a.key, a.t AS from_t, count(*) AS sizes FROM e a JOIN e b
          ON a.key = b.key AND b.t BETWEEN a.t AND a.t + 1000
        GROUP BY a.key, a.t HAVING count(*) > {STORM_PER_SECOND} ORDER BY from_t LIMIT 20""",
    "bounds storm": f"""
        WITH e AS (SELECT key, t FROM events WHERE kind = 'bounds')
        SELECT a.key, a.t AS from_t, count(*) AS told FROM e a JOIN e b
          ON a.key = b.key AND b.t BETWEEN a.t AND a.t + 1000
        GROUP BY a.key, a.t HAVING count(*) > {STORM_PER_SECOND} ORDER BY from_t LIMIT 20""",
    "ends off target": """
        SELECT key, x, y, w, h, target_x, target_y, target_w, target_h FROM tiles
        WHERE f = (SELECT max(f) FROM tiles) AND target_x IS NOT NULL
          AND greatest(abs(x - target_x), abs(y - target_y), abs(w - target_w), abs(h - target_h)) > 1""",
}


def checks(out: Path) -> dict[str, list[dict[str, object]]]:
    with duckdb.connect(str(out / DB), read_only=True) as db:
        found = {name: rows(db, query) for name, query in CHECKS.items()}
    return {name: hits for name, hits in found.items() if hits}


def check(options: argparse.Namespace) -> int:
    findings = checks(options.out)
    print(json.dumps(findings, indent=1, default=str))
    return 1 if findings else 0


def sheet(out: Path) -> Path:
    shots = [Shot(**shot) for shot in json.loads((out / SHOTS).read_text())]
    with duckdb.connect(str(out / DB), read_only=True) as db:
        first = db.execute("SELECT min(t) FROM marks WHERE kind = 'mark'").fetchone()
        labels = rows(db, "SELECT t, label FROM marks WHERE kind = 'mark' ORDER BY t")
    zero = first[0] if first is not None and first[0] is not None else shots[0].t0
    images = [Image.open(shot.path).convert("RGB") for shot in shots]
    width, height = max(i.width for i in images), max(i.height for i in images)
    columns = min(4, len(images))
    band = 18
    grid = Image.new(
        "RGB",
        (columns * width, math.ceil(len(images) / columns) * (height + band)),
        "black",
    )
    draw = ImageDraw.Draw(grid)
    for at, (shot, image) in enumerate(zip(shots, images, strict=True)):
        x, y = (at % columns) * width, (at // columns) * (height + band)
        grid.paste(image, (x, y + band))
        middle = (shot.t0 + shot.t1) / 2
        step = next(
            (str(m["label"]) for m in reversed(labels) if float(str(m["t"])) <= middle),
            "before",
        )
        draw.text(
            (x + 4, y + 3),
            f"#{shot.index} {middle - zero:+.0f}ms  {step}",
            fill="white",
        )
    path = out / SHEET
    grid.save(path)
    return path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    verbs = parser.add_subparsers(dest="verb", required=True)
    rec = verbs.add_parser(
        "record", help="run STEPs while tracing and taking screenshots"
    )
    rec.add_argument("out", type=Path)
    rec.add_argument(
        "--fps", type=float, default=5, help="screenshots a second; 0 takes none"
    )
    rec.add_argument(
        "--fit", type=int, default=640, help="largest side of a screenshot"
    )
    rec.add_argument("--area", help="X,Y,WxH of the desk to take, in logical pixels")
    rec.add_argument("--screen", help="take only this monitor, by any of its names")
    rec.add_argument(
        "--seconds", type=float, default=30, help="the trace stops itself after this"
    )
    rec.add_argument(
        "--still-frames", type=int, default=6, help="unchanged frames that end it"
    )
    rec.add_argument("steps", nargs="+")
    for name in ("load", "check", "sheet"):
        verbs.add_parser(name).add_argument("out", type=Path)
    query = verbs.add_parser("sql")
    query.add_argument("out", type=Path)
    query.add_argument("query")
    options = parser.parse_args()
    match options.verb:
        case "record":
            return record(options)
        case "load":
            load(options.out)
            return 0
        case "sql":
            return sql(options)
        case "check":
            return check(options)
        case "sheet":
            print(sheet(options.out))
            return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
