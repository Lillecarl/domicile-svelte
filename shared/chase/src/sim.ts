/**
 * The chase: Nix eats Python, Python eats Chromium, Chromium eats Nix. Each
 * critter hunts the nearest prey and flees the nearest hunter; an eaten one
 * turns into its eater's kind. A critter far enough larger than another eats
 * it whatever their kinds, and power-ups on the map give speed, size, a
 * frenzy or a shield. Pure functions over plain data, in the canvas's pixels
 * and seconds.
 */

export type Kind = "nix" | "python" | "chromium";

export const KINDS: readonly Kind[] = ["nix", "python", "chromium"];

/** What each kind eats. */
export const PREY: Readonly<Record<Kind, Kind>> = { nix: "python", python: "chromium", chromium: "nix" };

/** What eats each kind. */
export const HUNTER: Readonly<Record<Kind, Kind>> = { python: "nix", chromium: "python", nix: "chromium" };

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
/**
 * One critter. `speed` is its own top speed and `agility` how fast it turns,
 * both drawn at spawn. `size` scales it, 1 at spawn, larger after each meal.
 * `chomp` is the seconds left of its bite: its jaws split open and snap shut
 * while it is above 0. `boost`, `nimble`, `frenzy` and `shield` are the
 * seconds left of each power-up's effect.
 */
export type Critter = {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  agility: number;
  size: number;
  chomp: number;
  boost: number;
  nimble: number;
  frenzy: number;
  shield: number;
};

/**
 * What a power-up gives: `speed` a faster top speed for a while, `nimble` half
 * the turning radius for a while, `grow` size at once, `frenzy` the right to
 * eat any other kind for a while, `shield` safety from being eaten for a
 * while.
 */
export type PowerKind = "speed" | "nimble" | "grow" | "frenzy" | "shield";

export const POWER_KINDS: readonly PowerKind[] = ["speed", "nimble", "grow", "frenzy", "shield"];

/** A power-up lying on the map; `age` is its seconds there. */
export type PowerUp = { kind: PowerKind; x: number; y: number; age: number };

/** A power-up taken, where, and by what kind of critter. */
export type Pickup = { power: PowerKind; kind: Kind; x: number; y: number };

/**
 * Where the critters run: the canvas's size, what they bounce off, the
 * pointer when it is near, and the way round the solids to each kind.
 */
export type Arena = {
  width: number;
  height: number;
  solids: readonly Rect[];
  pointer?: Point;
  routes?: Partial<Record<Kind, Field>>;
};

/** The arena in square cells, each blocked when a new critter's centre cannot reach the cell's. */
export type Grid = { cell: number; columns: number; rows: number; blocked: Uint8Array };

/** Each cell's steps to the nearest of some critters, going round blocked cells; -1 where none can be reached. */
export type Field = { grid: Grid; steps: Int32Array };

/** One critter eaten, where it was, by what kind. */
export type Meal = { kind: Kind; x: number; y: number };

export const TUNING = {
  /** Half a new critter's drawn size; solids and walls keep this far from its centre. */
  radius: 18,
  /** The middle top speed, in pixels a second. */
  speed: 150,
  /** The middle rate a critter turns its speed toward where it wants to go. */
  accel: 320,
  /** How far each critter's speed and agility stray from the middle, either way. */
  spread: 0.2,
  /** How much each meal adds to the eater's size. */
  growth: 0.15,
  /** The largest a critter grows. */
  largest: 2,
  /** A critter sees prey and hunters this far away. */
  sight: 360,
  /** A hunter this near scares more than prey this near attracts. */
  fear: 1.4,
  /** A critter keeps this far from its own kind. */
  personal: 80,
  /** How much each hunter already after a prey makes it look further away to the next. */
  crowding: 3,
  /** A critter flees the pointer this near. */
  pointer: 150,
  /** A new hunter eats prey this near, centre to centre; a larger one reaches further. */
  bite: 28,
  /** How much speed a bounce off a solid or a wall keeps. */
  bounce: 0.6,
  /** How long a bite takes, in seconds. */
  chomp: 0.4,
  /** A route cell's smallest side, in pixels. */
  cell: 24,
  /** At most about this many route cells: a larger screen gets larger cells. Measured: 4,000 cost 1.6 ms. */
  cells: 4000,
  /** A critter this much larger than one of another kind eats it, and cannot be eaten by it: four meals ahead. */
  dominance: 0.6,
  /** How much faster a boost makes a critter. */
  boosted: 1.6,
  /** Seconds a speed power-up lasts. */
  boostFor: 5,
  /**
   * How much faster a nimble critter turns. A turn's radius is speed squared
   * over the turning rate, so twice the rate is half the radius.
   */
  nimbler: 2,
  /** Seconds a nimble power-up lasts. */
  nimbleFor: 5,
  /** How much size a grow power-up gives at once. */
  grown: 0.45,
  /** Seconds a frenzy lasts. */
  frenzyFor: 5,
  /** Seconds a shield lasts. */
  shieldFor: 6,
  /** A critter takes a power-up this far beyond its own radius. */
  reach: 12,
  /** A critter wants a power-up this near. */
  lure: 220,
  /** Seconds a power-up lies on the map before it goes. */
  powerLife: 20,
} as const;

/** A number from 0 up to 1, as Math.random gives. */
export type Random = () => number;

/** Half a critter's drawn size, for its size. */
export const radiusOf = (critter: Critter): number => TUNING.radius * critter.size;

const inside = ({ x, y }: Point, rect: Rect, margin = 0): boolean =>
  x > rect.x - margin && x < rect.x + rect.width + margin && y > rect.y - margin && y < rect.y + rect.height + margin;

/**
 * Whether `hunter` may eat `prey`: never its own kind nor a shielded one,
 * nor one far enough larger than it. Otherwise its prey kind, any kind in a
 * frenzy, and any kind it is far enough larger than.
 */
export const canEat = (hunter: Critter, prey: Critter): boolean =>
  hunter.kind !== prey.kind &&
  prey.shield <= 0 &&
  prey.size - hunter.size < TUNING.dominance &&
  (PREY[hunter.kind] === prey.kind || hunter.frenzy > 0 || hunter.size - prey.size >= TUNING.dominance);

/** The nearest critter that can eat `from`. */
const nearestThreat = (from: Critter, critters: readonly Critter[]): { other: Critter; distance: number } | undefined =>
  critters.reduce<{ other: Critter; distance: number } | undefined>((best, other) => {
    const distance = Math.hypot(other.x - from.x, other.y - from.y);
    return other !== from && canEat(other, from) && (best === undefined || distance < best.distance)
      ? { other, distance }
      : best;
  }, undefined);

/** A random spot that no solid covers, or anywhere after a few tries. */
const freeSpot = (arena: Arena, random: Random): Point => {
  const margin = TUNING.radius;
  const pick = (): Point => ({
    x: margin + random() * Math.max(arena.width - 2 * margin, 0),
    y: margin + random() * Math.max(arena.height - 2 * margin, 0),
  });
  const tries = Array.from({ length: 20 }, pick);
  return tries.find((spot) => !arena.solids.some((solid) => inside(spot, solid, margin))) ?? pick();
};

/** A new swarm: `perKind` of each kind, each on a free spot, drifting. */
export const spawn = (perKind: number, arena: Arena, random: Random): Critter[] =>
  KINDS.flatMap((kind) =>
    Array.from({ length: perKind }, () => {
      const angle = random() * 2 * Math.PI;
      const { x, y } = freeSpot(arena, random);
      const stray = () => 1 + (random() * 2 - 1) * TUNING.spread;
      return {
        kind,
        x,
        y,
        vx: Math.cos(angle) * 40,
        vy: Math.sin(angle) * 40,
        speed: TUNING.speed * stray(),
        agility: TUNING.accel * stray(),
        size: 1,
        chomp: 0,
        boost: 0,
        nimble: 0,
        frenzy: 0,
        shield: 0,
      };
    }),
  );

/** Every critter pushed away from `from`, harder the nearer it is. */
export const burst = (critters: readonly Critter[], from: Point, strength: number): Critter[] =>
  critters.map((critter) => {
    const dx = critter.x - from.x;
    const dy = critter.y - from.y;
    const distance = Math.max(Math.hypot(dx, dy), 1);
    const push = strength / (1 + distance / 200);
    return { ...critter, vx: critter.vx + (dx / distance) * push, vy: critter.vy + (dy / distance) * push };
  });

/** Whether the straight line from `from` to `to` misses every solid. */
export const sees = (solids: readonly Rect[], from: Point, to: Point): boolean =>
  solids.every((solid) => {
    // Liang-Barsky: clip the segment to the rectangle; a part left inside means it is crossed.
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const edges: [number, number][] = [
      [-dx, from.x - solid.x],
      [dx, solid.x + solid.width - from.x],
      [-dy, from.y - solid.y],
      [dy, solid.y + solid.height - from.y],
    ];
    let enter = 0;
    let leave = 1;
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) {
          return true;
        }
      } else if (p < 0) {
        enter = Math.max(enter, q / p);
      } else {
        leave = Math.min(leave, q / p);
      }
    }
    return enter > leave;
  });

/** The arena in cells of `cell` pixels, each blocked when a solid, grown by a new critter's radius, covers its centre. */
export const gridOf = (
  arena: Arena,
  cell = Math.max(TUNING.cell, Math.sqrt((arena.width * arena.height) / TUNING.cells)),
): Grid => {
  const columns = Math.max(Math.ceil(arena.width / cell), 1);
  const rows = Math.max(Math.ceil(arena.height / cell), 1);
  const blocked = new Uint8Array(columns * rows);
  for (let at = 0; at < blocked.length; at += 1) {
    const centre = { x: ((at % columns) + 0.5) * cell, y: (Math.floor(at / columns) + 0.5) * cell };
    blocked[at] = arena.solids.some((solid) => inside(centre, solid, TUNING.radius)) ? 1 : 0;
  }
  return { cell, columns, rows, blocked };
};

const cellAt = (grid: Grid, { x, y }: Point): number => {
  const column = Math.min(Math.max(Math.floor(x / grid.cell), 0), grid.columns - 1);
  const row = Math.min(Math.max(Math.floor(y / grid.cell), 0), grid.rows - 1);
  return row * grid.columns + column;
};

const NEIGHBOURS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** The free neighbours of a cell; a diagonal only where both cells beside it are free, so no route cuts a corner. */
const neighboursOf = (grid: Grid, at: number): number[] => {
  const column = at % grid.columns;
  const row = Math.floor(at / grid.columns);
  const free = (c: number, r: number) =>
    c >= 0 && c < grid.columns && r >= 0 && r < grid.rows && grid.blocked[r * grid.columns + c] === 0;
  return NEIGHBOURS.filter(
    ([dc, dr]) =>
      free(column + dc, row + dr) && (dc === 0 || dr === 0 || (free(column + dc, row) && free(column, row + dr))),
  ).map(([dc, dr]) => (row + dr) * grid.columns + column + dc);
};

/** Steps from every cell to the nearest of `targets`, round the blocked cells: a breadth-first search from all of them at once. */
export const fieldOf = (grid: Grid, targets: readonly Point[]): Field => {
  const steps = new Int32Array(grid.columns * grid.rows).fill(-1);
  const queue = new Int32Array(steps.length);
  let head = 0;
  let tail = 0;
  for (const target of targets) {
    const at = cellAt(grid, target);
    if (steps[at] === -1) {
      steps[at] = 0;
      queue[tail] = at;
      tail += 1;
    }
  }
  while (head < tail) {
    const at = queue[head] as number;
    head += 1;
    for (const next of neighboursOf(grid, at)) {
      if (steps[next] === -1) {
        steps[next] = (steps[at] as number) + 1;
        queue[tail] = next;
        tail += 1;
      }
    }
  }
  return { grid, steps };
};

/** The routes to each kind, from where the critters are now. */
export const routesOf = (grid: Grid, critters: readonly Critter[]): Record<Kind, Field> => ({
  nix: fieldOf(
    grid,
    critters.filter(({ kind }) => kind === "nix"),
  ),
  python: fieldOf(
    grid,
    critters.filter(({ kind }) => kind === "python"),
  ),
  chromium: fieldOf(
    grid,
    critters.filter(({ kind }) => kind === "chromium"),
  ),
});

/** The way one cell nearer the field's critters, as a direction of length 1, or nothing where none is nearer. */
export const downhill = (field: Field, from: Point): Point | undefined => {
  const { grid, steps } = field;
  const here = cellAt(grid, from);
  const best = neighboursOf(grid, here).reduce<number | undefined>((found, next) => {
    const nextSteps = steps[next] as number;
    const foundSteps = found === undefined ? Infinity : (steps[found] as number);
    return nextSteps >= 0 && nextSteps < foundSteps ? next : found;
  }, undefined);
  const hereSteps = steps[here] as number;
  if (best === undefined || (hereSteps >= 0 && (steps[best] as number) >= hereSteps)) {
    return undefined;
  }
  const x = ((best % grid.columns) + 0.5) * grid.cell - from.x;
  const y = (Math.floor(best / grid.columns) + 0.5) * grid.cell - from.y;
  const length = Math.hypot(x, y);
  return length === 0 ? undefined : { x: x / length, y: y / length };
};

/**
 * The prey each hunter goes after, by index. Each picks the prey that looks
 * nearest, and a prey looks further away for each hunter already after it,
 * so a pack spreads over several prey instead of one. `before` counts the
 * hunters that took the same prey first.
 */
export const targetsOf = (critters: readonly Critter[]): ({ at: number; before: number } | undefined)[] => {
  const claims = new Map<number, number>();
  return critters.map((hunter) => {
    const best = critters.reduce<{ at: number; score: number } | undefined>((found, prey, at) => {
      if (!canEat(hunter, prey)) {
        return found;
      }
      const score = Math.hypot(prey.x - hunter.x, prey.y - hunter.y) * (1 + TUNING.crowding * (claims.get(at) ?? 0));
      return found === undefined || score < found.score ? { at, score } : found;
    }, undefined);
    if (best === undefined) {
      return undefined;
    }
    const before = claims.get(best.at) ?? 0;
    claims.set(best.at, before + 1);
    return { at: best.at, before };
  });
};

/** Where a critter wants to go: a direction no longer than 1. */
const steer = (
  critter: Critter,
  prey: { other: Critter; distance: number; before: number } | undefined,
  critters: readonly Critter[],
  powers: readonly PowerUp[],
  arena: Arena,
  random: Random,
): Point => {
  const pulls: Point[] = [];
  const toward = (target: Point, distance: number, weight: number) => {
    pulls.push({ x: ((target.x - critter.x) / distance) * weight, y: ((target.y - critter.y) / distance) * weight });
  };
  const route = prey === undefined ? undefined : arena.routes?.[prey.other.kind];
  const around =
    prey === undefined || route === undefined || sees(arena.solids, critter, prey.other)
      ? undefined
      : downhill(route, critter);
  // Prey out of sight still pulls a little, or a critter with none near stands still.
  // A hunter that shares its prey chases it less hard, and drifts apart from the others more.
  const share = 1 / (1 + (prey?.before ?? 0));
  if (around !== undefined) {
    pulls.push({ x: around.x * share, y: around.y * share });
  } else if (prey !== undefined && prey.distance > 0) {
    toward(prey.other, prey.distance, (prey.distance < TUNING.sight ? 1 : 0.35) * share);
  }
  // A hunter behind a window scares nothing.
  const hunter = nearestThreat(critter, critters);
  if (
    hunter !== undefined &&
    hunter.distance < TUNING.sight / 2 &&
    hunter.distance > 0 &&
    sees(arena.solids, critter, hunter.other)
  ) {
    toward(hunter.other, hunter.distance, -TUNING.fear * (1 - hunter.distance / (TUNING.sight / 2)));
  }
  for (const other of critters) {
    const distance = Math.hypot(other.x - critter.x, other.y - critter.y);
    if (other !== critter && other.kind === critter.kind && distance < TUNING.personal && distance > 0) {
      toward(other, distance, -3 * (1 - distance / TUNING.personal));
    }
  }
  const power = powers.reduce<{ at: PowerUp; distance: number } | undefined>((best, each) => {
    const distance = Math.hypot(each.x - critter.x, each.y - critter.y);
    return distance < TUNING.lure && (best === undefined || distance < best.distance) ? { at: each, distance } : best;
  }, undefined);
  if (power !== undefined && power.distance > 0) {
    toward(power.at, power.distance, 1.2 * (1 - power.distance / TUNING.lure));
  }
  const { pointer } = arena;
  const fromPointer = pointer === undefined ? Infinity : Math.hypot(pointer.x - critter.x, pointer.y - critter.y);
  if (pointer !== undefined && fromPointer < TUNING.pointer && fromPointer > 0) {
    toward(pointer, fromPointer, -3 * (1 - fromPointer / TUNING.pointer));
  }
  pulls.push({ x: (random() - 0.5) * 0.5, y: (random() - 0.5) * 0.5 });
  const x = pulls.reduce((sum, pull) => sum + pull.x, 0);
  const y = pulls.reduce((sum, pull) => sum + pull.y, 0);
  const length = Math.hypot(x, y);
  return length > 1 ? { x: x / length, y: y / length } : { x, y };
};

/**
 * A critter put back where it may be: inside the arena and out of every
 * solid. It leaves a solid by its nearest side and bounces off it, so one
 * that a new window lands on scatters out of it.
 */
export const collide = (critter: Critter, arena: Arena): Critter => {
  const r = radiusOf(critter);
  const bounced = arena.solids.reduce((now, solid) => {
    if (!inside(now, solid, r)) {
      return now;
    }
    const exits = [
      { gap: now.x - (solid.x - r), x: solid.x - r, y: now.y, vx: -Math.abs(now.vx), vy: now.vy },
      {
        gap: solid.x + solid.width + r - now.x,
        x: solid.x + solid.width + r,
        y: now.y,
        vx: Math.abs(now.vx),
        vy: now.vy,
      },
      { gap: now.y - (solid.y - r), x: now.x, y: solid.y - r, vx: now.vx, vy: -Math.abs(now.vy) },
      {
        gap: solid.y + solid.height + r - now.y,
        x: now.x,
        y: solid.y + solid.height + r,
        vx: now.vx,
        vy: Math.abs(now.vy),
      },
    ];
    const exit = exits.reduce((best, each) => (each.gap < best.gap ? each : best));
    return { ...now, x: exit.x, y: exit.y, vx: exit.vx * TUNING.bounce, vy: exit.vy * TUNING.bounce };
  }, critter);
  const wall = (at: number, speed: number, size: number): [number, number] => {
    if (at < r) {
      return [r, Math.abs(speed) * TUNING.bounce];
    }
    if (at > size - r) {
      return [Math.max(size - r, r), -Math.abs(speed) * TUNING.bounce];
    }
    return [at, speed];
  };
  const [x, vx] = wall(bounced.x, bounced.vx, arena.width);
  const [y, vy] = wall(bounced.y, bounced.vy, arena.height);
  return { ...bounced, x, y, vx, vy };
};

/** A critter with a power-up's effect. */
export const empower = (critter: Critter, power: PowerKind): Critter => {
  switch (power) {
    case "speed":
      return { ...critter, boost: TUNING.boostFor };
    case "nimble":
      return { ...critter, nimble: TUNING.nimbleFor };
    case "grow":
      return { ...critter, size: Math.min(critter.size + TUNING.grown, TUNING.largest) };
    case "frenzy":
      return { ...critter, frenzy: TUNING.frenzyFor };
    case "shield":
      return { ...critter, shield: TUNING.shieldFor };
  }
};

/** A new power-up of a random kind on a free spot. */
export const dropPower = (arena: Arena, random: Random): PowerUp => {
  const { x, y } = freeSpot(arena, random);
  return { kind: POWER_KINDS[Math.floor(random() * POWER_KINDS.length)] ?? "speed", x, y, age: 0 };
};

/** The swarm `dt` seconds on: who ate whom, who took which power-up, and the power-ups left. */
export const step = (
  critters: readonly Critter[],
  arena: Arena,
  dt: number,
  random: Random,
  powers: readonly PowerUp[] = [],
): { critters: Critter[]; meals: Meal[]; powers: PowerUp[]; pickups: Pickup[] } => {
  const targets = targetsOf(critters);
  const moved = critters.map((critter, index) => {
    const target = targets[index];
    const other = target === undefined ? undefined : critters[target.at];
    const prey =
      target === undefined || other === undefined
        ? undefined
        : { other, distance: Math.hypot(other.x - critter.x, other.y - critter.y), before: target.before };
    const want = steer(critter, prey, critters, powers, arena, random);
    const turn = critter.nimble > 0 ? critter.agility * TUNING.nimbler : critter.agility;
    const vx = critter.vx + want.x * turn * dt;
    const vy = critter.vy + want.y * turn * dt;
    const speed = Math.hypot(vx, vy);
    const top = critter.boost > 0 ? critter.speed * TUNING.boosted : critter.speed;
    const scale = speed > top ? top / speed : 1;
    const next = {
      ...critter,
      vx: vx * scale,
      vy: vy * scale,
      chomp: Math.max(critter.chomp - dt, 0),
      boost: Math.max(critter.boost - dt, 0),
      nimble: Math.max(critter.nimble - dt, 0),
      frenzy: Math.max(critter.frenzy - dt, 0),
      shield: Math.max(critter.shield - dt, 0),
    };
    return collide({ ...next, x: next.x + next.vx * dt, y: next.y + next.vy * dt }, arena);
  });
  const meals: Meal[] = [];
  const eaten = new Set<number>();
  const eaters = new Set<number>();
  const fed = moved.map((critter, index) => {
    const hunter = moved.findIndex(
      (other, at) =>
        at !== index &&
        !eaten.has(at) &&
        canEat(other, critter) &&
        Math.hypot(other.x - critter.x, other.y - critter.y) < TUNING.bite * other.size,
    );
    if (hunter === -1) {
      return critter;
    }
    eaten.add(index);
    eaters.add(hunter);
    const eater = moved[hunter] as Critter;
    meals.push({ kind: eater.kind, x: critter.x, y: critter.y });
    return {
      ...critter,
      kind: eater.kind,
      vx: -critter.vx,
      vy: -critter.vy,
      size: 1,
      chomp: 0,
      boost: 0,
      nimble: 0,
      frenzy: 0,
      shield: 0,
    };
  });
  const grown = fed.map((critter, index) =>
    eaters.has(index)
      ? { ...critter, size: Math.min(critter.size + TUNING.growth, TUNING.largest), chomp: TUNING.chomp }
      : critter,
  );
  const pickups: Pickup[] = [];
  const left: PowerUp[] = [];
  const after = [...grown];
  for (const power of powers) {
    const taker = after.findIndex(
      (critter) => Math.hypot(power.x - critter.x, power.y - critter.y) < radiusOf(critter) + TUNING.reach,
    );
    const critter = after[taker];
    if (critter !== undefined) {
      after[taker] = empower(critter, power.kind);
      pickups.push({ power: power.kind, kind: critter.kind, x: power.x, y: power.y });
    } else if (power.age + dt < TUNING.powerLife) {
      left.push({ ...power, age: power.age + dt });
    }
  }
  return { critters: after, meals, powers: left, pickups };
};

/** The kind that has eaten every other, once only one is left. */
export const winner = (critters: readonly Critter[]): Kind | undefined => {
  const first = critters[0]?.kind;
  return first !== undefined && critters.every(({ kind }) => kind === first) ? first : undefined;
};

/** The share of the arena no solid covers, from a 24 by 16 grid of samples. */
export const freeShare = (arena: Arena): number => {
  const samples = Array.from({ length: 24 * 16 }, (_, at) => ({
    x: ((at % 24) + 0.5) * (arena.width / 24),
    y: (Math.floor(at / 24) + 0.5) * (arena.height / 16),
  }));
  const free = samples.filter((spot) => !arena.solids.some((solid) => inside(spot, solid)));
  return free.length / samples.length;
};

/** How far each jaw swings open, in radians: two snaps per bite, shut when it ends. */
export const jawOf = (chomp: number): number =>
  chomp <= 0 ? 0 : 0.7 * Math.abs(Math.sin(2 * Math.PI * (1 - chomp / TUNING.chomp)));
