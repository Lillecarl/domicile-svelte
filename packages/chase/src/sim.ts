/**
 * The chase: Nix eats Python, Python eats Chromium, Chromium eats Nix. Each
 * critter hunts the nearest prey and flees the nearest hunter; an eaten one
 * turns into its eater's kind. Pure functions over plain data, in the
 * canvas's pixels and seconds.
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
 * while it is above 0.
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
};

/** Where the critters run: the canvas's size, what they bounce off, and the pointer when it is near. */
export type Arena = { width: number; height: number; solids: readonly Rect[]; pointer?: Point };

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
  personal: 44,
  /** A critter flees the pointer this near. */
  pointer: 150,
  /** A new hunter eats prey this near, centre to centre; a larger one reaches further. */
  bite: 28,
  /** How much speed a bounce off a solid or a wall keeps. */
  bounce: 0.6,
  /** How long a bite takes, in seconds. */
  chomp: 0.4,
} as const;

/** A number from 0 up to 1, as Math.random gives. */
export type Random = () => number;

/** Half a critter's drawn size, for its size. */
export const radiusOf = (critter: Critter): number => TUNING.radius * critter.size;

const inside = ({ x, y }: Point, rect: Rect, margin = 0): boolean =>
  x > rect.x - margin && x < rect.x + rect.width + margin && y > rect.y - margin && y < rect.y + rect.height + margin;

const nearest = (
  from: Critter,
  critters: readonly Critter[],
  kind: Kind,
): { other: Critter; distance: number } | undefined =>
  critters.reduce<{ other: Critter; distance: number } | undefined>((best, other) => {
    const distance = Math.hypot(other.x - from.x, other.y - from.y);
    return other.kind === kind && other !== from && (best === undefined || distance < best.distance)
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

/** Where a critter wants to go: a direction no longer than 1. */
const steer = (critter: Critter, critters: readonly Critter[], arena: Arena, random: Random): Point => {
  const pulls: Point[] = [];
  const toward = (target: Point, distance: number, weight: number) => {
    pulls.push({ x: ((target.x - critter.x) / distance) * weight, y: ((target.y - critter.y) / distance) * weight });
  };
  const prey = nearest(critter, critters, PREY[critter.kind]);
  // Prey out of sight still pulls a little, or a critter with none near stands still.
  if (prey !== undefined && prey.distance > 0) {
    toward(prey.other, prey.distance, prey.distance < TUNING.sight ? 1 : 0.35);
  }
  const hunter = nearest(critter, critters, HUNTER[critter.kind]);
  if (hunter !== undefined && hunter.distance < TUNING.sight / 2 && hunter.distance > 0) {
    toward(hunter.other, hunter.distance, -TUNING.fear * (1 - hunter.distance / (TUNING.sight / 2)));
  }
  for (const other of critters) {
    const distance = Math.hypot(other.x - critter.x, other.y - critter.y);
    if (other !== critter && other.kind === critter.kind && distance < TUNING.personal && distance > 0) {
      toward(other, distance, -(1 - distance / TUNING.personal));
    }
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

/** The swarm `dt` seconds on, and who ate whom on the way. */
export const step = (
  critters: readonly Critter[],
  arena: Arena,
  dt: number,
  random: Random,
): { critters: Critter[]; meals: Meal[] } => {
  const moved = critters.map((critter) => {
    const want = steer(critter, critters, arena, random);
    const vx = critter.vx + want.x * critter.agility * dt;
    const vy = critter.vy + want.y * critter.agility * dt;
    const speed = Math.hypot(vx, vy);
    const scale = speed > critter.speed ? critter.speed / speed : 1;
    const next = { ...critter, vx: vx * scale, vy: vy * scale, chomp: Math.max(critter.chomp - dt, 0) };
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
        PREY[other.kind] === critter.kind &&
        Math.hypot(other.x - critter.x, other.y - critter.y) < TUNING.bite * other.size,
    );
    if (hunter === -1) {
      return critter;
    }
    eaten.add(index);
    eaters.add(hunter);
    const eater = moved[hunter] as Critter;
    meals.push({ kind: eater.kind, x: critter.x, y: critter.y });
    return { ...critter, kind: eater.kind, vx: -critter.vx, vy: -critter.vy, size: 1, chomp: 0 };
  });
  const after = fed.map((critter, index) =>
    eaters.has(index)
      ? { ...critter, size: Math.min(critter.size + TUNING.growth, TUNING.largest), chomp: TUNING.chomp }
      : critter,
  );
  return { critters: after, meals };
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
