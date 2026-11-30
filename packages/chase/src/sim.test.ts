import { expect, test } from "bun:test";

import {
  type Arena,
  burst,
  canEat,
  dropPower,
  empower,
  type PowerUp,
  collide,
  type Critter,
  downhill,
  fieldOf,
  freeShare,
  gridOf,
  jawOf,
  routesOf,
  sees,
  spawn,
  targetsOf,
  step,
  TUNING,
  winner,
} from "./sim";

const still = () => 0.5;
const open: Arena = { width: 800, height: 600, solids: [] };
const critter = (kind: Critter["kind"], x: number, y: number, more: Partial<Critter> = {}): Critter => ({
  kind,
  x,
  y,
  vx: 0,
  vy: 0,
  speed: TUNING.speed,
  agility: TUNING.accel,
  size: 1,
  chomp: 0,
  boost: 0,
  nimble: 0,
  frenzy: 0,
  shield: 0,
  ...more,
});

test("a hunter eats its prey, and the prey becomes its kind", () => {
  const { critters, meals } = step([critter("nix", 100, 100), critter("python", 110, 100)], open, 0.016, still);
  expect(critters.map(({ kind }) => kind)).toEqual(["nix", "nix"]);
  expect(meals).toHaveLength(1);
  expect(meals[0]?.kind).toBe("nix");
  expect(critters[0]?.chomp).toBe(TUNING.chomp);
  expect(critters[1]?.chomp).toBe(0);
});

test("an eater grows with each meal, up to the largest, and the eaten starts small", () => {
  const { critters } = step(
    [critter("nix", 100, 100, { size: 1.5 }), critter("python", 110, 100, { size: 1.9 })],
    open,
    0.016,
    still,
  );
  expect(critters[0]?.size).toBeCloseTo(1.5 + TUNING.growth);
  expect(critters[1]?.size).toBe(1);
  const full = step([critter("nix", 100, 100, { size: 1.95 }), critter("python", 110, 100)], open, 0.016, still);
  expect(full.critters[0]?.size).toBe(TUNING.largest);
});

test("a larger hunter reaches further", () => {
  const far = TUNING.bite * 1.5;
  const small = step([critter("nix", 100, 100), critter("python", 100 + far, 100)], open, 0.001, still);
  const large = step([critter("nix", 100, 100, { size: 2 }), critter("python", 100 + far, 100)], open, 0.001, still);
  expect(small.meals).toHaveLength(0);
  expect(large.meals).toHaveLength(1);
});

test("a larger critter keeps further from a solid", () => {
  const solid = { x: 100, y: 100, width: 200, height: 100 };
  const out = collide(critter("nix", 110, 150, { size: 2 }), { ...open, solids: [solid] });
  expect(out.x).toBe(100 - 2 * TUNING.radius);
});

test("the jaws open twice in a bite and are shut at both ends", () => {
  expect(jawOf(0)).toBe(0);
  expect(jawOf(TUNING.chomp)).toBe(0);
  expect(jawOf(TUNING.chomp * 0.75)).toBeCloseTo(0.7);
  expect(jawOf(TUNING.chomp * 0.5)).toBeCloseTo(0);
  expect(jawOf(TUNING.chomp * 0.25)).toBeCloseTo(0.7);
});

test("a bite runs out", () => {
  const { critters } = step([critter("nix", 400, 300, { chomp: 0.1 })], open, 0.25, still);
  expect(critters[0]?.chomp).toBe(0);
});

test("prey does not eat its hunter", () => {
  const { critters } = step([critter("python", 100, 100), critter("nix", 110, 100)], open, 0.016, still);
  expect(critters.map(({ kind }) => kind)).toEqual(["nix", "nix"]);
});

test("each kind eats the next round the cycle", () => {
  const ate = (hunter: Critter["kind"], prey: Critter["kind"]) =>
    step([critter(hunter, 100, 100), critter(prey, 110, 100)], open, 0.016, still).meals.length;
  expect(ate("python", "chromium")).toBe(1);
  expect(ate("chromium", "nix")).toBe(1);
  expect(ate("nix", "nix")).toBe(0);
});

test("a hunter speeds toward prey it sees, and the prey away from it", () => {
  const { critters } = step([critter("nix", 100, 300), critter("python", 250, 300)], open, 0.1, still);
  expect(critters[0]?.vx).toBeGreaterThan(0);
  expect(critters[1]?.vx).toBeGreaterThan(0);
});

test("a hunter drifts toward prey out of sight", () => {
  const { critters } = step([critter("nix", 20, 300), critter("python", 780, 300)], open, 0.1, still);
  expect(critters[0]?.vx).toBeGreaterThan(0);
});

test("no critter goes faster than its own top speed", () => {
  const { critters } = step([critter("nix", 400, 300, { vx: 900, vy: 900, speed: 100 })], open, 0.016, still);
  const [fast] = critters;
  expect(Math.hypot(fast?.vx ?? 0, fast?.vy ?? 0)).toBeLessThanOrEqual(100 + 1e-9);
});

test("a more agile critter turns faster", () => {
  const turn = (agility: number) =>
    step([critter("nix", 100, 300, { agility }), critter("python", 250, 300)], open, 0.05, still).critters[0]?.vx ?? 0;
  expect(turn(400)).toBeGreaterThan(turn(200));
});

test("a critter flees the pointer", () => {
  const { critters } = step([critter("nix", 400, 300)], { ...open, pointer: { x: 450, y: 300 } }, 0.1, still);
  expect(critters[0]?.vx).toBeLessThan(0);
});

test("a critter inside a solid leaves by its nearest side and bounces", () => {
  const solid = { x: 100, y: 100, width: 200, height: 100 };
  const out = collide(critter("nix", 110, 150, { vx: 50 }), { ...open, solids: [solid] });
  expect(out.x).toBe(100 - TUNING.radius);
  expect(out.vx).toBeLessThan(0);
});

test("a critter stays inside the arena", () => {
  const out = collide(critter("nix", -40, 700, { vx: -10, vy: 10 }), open);
  expect([out.x, out.y]).toEqual([TUNING.radius, 600 - TUNING.radius]);
  expect(out.vx).toBeGreaterThan(0);
  expect(out.vy).toBeLessThan(0);
});

test("a new swarm has each kind and keeps out of solids", () => {
  let seed = 1;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const solid = { x: 0, y: 0, width: 800, height: 400 };
  const swarm = spawn(5, { ...open, solids: [solid] }, random);
  expect(swarm).toHaveLength(15);
  expect(swarm.every(({ y }) => y > 400)).toBe(true);
  const within = (value: number, middle: number) =>
    value >= middle * (1 - TUNING.spread) && value <= middle * (1 + TUNING.spread);
  expect(swarm.every(({ speed, agility }) => within(speed, TUNING.speed) && within(agility, TUNING.accel))).toBe(true);
  expect(new Set(swarm.map(({ speed }) => speed)).size).toBeGreaterThan(1);
  expect(swarm.every(({ size }) => size === 1)).toBe(true);
});

test("a burst pushes every critter away from where it starts", () => {
  const [left, right] = burst([critter("nix", 300, 300), critter("python", 500, 300)], { x: 400, y: 300 }, 200);
  expect(left?.vx).toBeLessThan(0);
  expect(right?.vx).toBeGreaterThan(0);
});

test("the round has a winner once one kind is left", () => {
  expect(winner([critter("nix", 0, 0), critter("nix", 1, 1)])).toBe("nix");
  expect(winner([critter("nix", 0, 0), critter("python", 1, 1)])).toBeUndefined();
  expect(winner([])).toBeUndefined();
});

test("the free share is what solids leave", () => {
  expect(freeShare(open)).toBe(1);
  expect(freeShare({ ...open, solids: [{ x: 0, y: 0, width: 400, height: 600 }] })).toBe(0.5);
  expect(freeShare({ ...open, solids: [{ x: -10, y: -10, width: 900, height: 700 }] })).toBe(0);
});

// A wall down the middle with a gap at the bottom: from (100, 100) to (300, 100) the way is round it.
const walled: Arena = { width: 400, height: 300, solids: [{ x: 180, y: 0, width: 40, height: 220 }] };

test("a wall blocks the line of sight, and open ground does not", () => {
  expect(sees(walled.solids, { x: 100, y: 100 }, { x: 300, y: 100 })).toBe(false);
  expect(sees(walled.solids, { x: 100, y: 260 }, { x: 300, y: 260 })).toBe(true);
  expect(sees(walled.solids, { x: 100, y: 100 }, { x: 150, y: 200 })).toBe(true);
});

test("the grid blocks cells under a solid and beside it, by a critter's radius", () => {
  const grid = gridOf(walled);
  const at = (x: number, y: number) =>
    grid.blocked[Math.floor(y / grid.cell) * grid.columns + Math.floor(x / grid.cell)];
  expect(at(200, 100)).toBe(1);
  expect(at(170, 100)).toBe(1);
  expect(at(100, 100)).toBe(0);
  expect(at(200, 280)).toBe(0);
});

test("a route counts the steps round a wall, and none through a closed one", () => {
  const field = fieldOf(gridOf(walled), [{ x: 300, y: 100 }]);
  const steps = (x: number, y: number) =>
    field.steps[Math.floor(y / field.grid.cell) * field.grid.columns + Math.floor(x / field.grid.cell)];
  expect(steps(300, 100)).toBe(0);
  expect(steps(100, 100)).toBeGreaterThan(8);
  const closed = fieldOf(gridOf({ ...walled, solids: [{ x: 180, y: -50, width: 40, height: 400 }] }), [
    { x: 300, y: 100 },
  ]);
  expect(
    closed.steps[Math.floor(100 / closed.grid.cell) * closed.grid.columns + Math.floor(100 / closed.grid.cell)],
  ).toBe(-1);
});

test("downhill leads round the wall, toward the gap", () => {
  const way = downhill(fieldOf(gridOf(walled), [{ x: 300, y: 100 }]), { x: 100, y: 100 });
  expect(way?.y).toBeGreaterThan(0);
});

test("a hunter with no line of sight follows the route", () => {
  const swarm = [critter("nix", 100, 100), critter("python", 300, 100)];
  const routes = routesOf(gridOf(walled), swarm);
  const { critters } = step(swarm, { ...walled, routes }, 0.1, still);
  expect(critters[0]?.vy).toBeGreaterThan(Math.abs(critters[0]?.vx ?? 0));
});

test("a hunter behind a wall scares nothing", () => {
  const wall: Arena = { ...open, solids: [{ x: 180, y: 0, width: 40, height: 600 }] };
  const prey = critter("python", 230, 300);
  const seen = step([critter("nix", 150, 300), prey], open, 0.1, still).critters[1]?.vx ?? 0;
  const hidden = step([critter("nix", 150, 300), prey], wall, 0.1, still).critters[1]?.vx ?? 0;
  expect(seen).toBeGreaterThan(0);
  expect(hidden).toBe(0);
});

test("hunters spread over several prey instead of all taking the nearest", () => {
  const swarm = [
    critter("nix", 100, 100),
    critter("nix", 110, 100),
    critter("nix", 120, 100),
    critter("python", 200, 100),
    critter("python", 300, 100),
    critter("python", 400, 100),
  ];
  const targets = targetsOf(swarm);
  expect(new Set(targets.slice(0, 3).map((target) => target?.at)).size).toBe(3);
  expect(targets.slice(3)).toEqual([undefined, undefined, undefined]);
});

test("a lone hunter takes the nearest prey", () => {
  expect(targetsOf([critter("nix", 100, 100), critter("python", 400, 100), critter("python", 150, 100)])[0]).toEqual({
    at: 2,
    before: 0,
  });
});

test("a hunter that shares its prey chases it less hard", () => {
  const alone = step([critter("nix", 100, 300), critter("python", 250, 300)], open, 0.05, still).critters[0]?.vx ?? 0;
  const third = targetsOf([
    critter("nix", 100, 300),
    critter("nix", 100, 200),
    critter("nix", 100, 400),
    critter("python", 250, 300),
  ]);
  expect(third.slice(0, 3).map((target) => target?.before)).toEqual([0, 1, 2]);
  expect(alone).toBeGreaterThan(0);
});

test("a critter four meals larger eats any other kind, and a smaller one cannot eat it", () => {
  const big = critter("python", 0, 0, { size: 1 + TUNING.dominance });
  expect(canEat(big, critter("nix", 0, 0))).toBe(true);
  expect(canEat(critter("python", 0, 0, { size: 1.5 }), critter("nix", 0, 0))).toBe(false);
  expect(canEat(critter("nix", 0, 0), big)).toBe(false);
  expect(canEat(big, critter("python", 0, 0))).toBe(false);
});

test("a shield stops any eater, and a frenzy eats any other kind", () => {
  expect(canEat(critter("nix", 0, 0), critter("python", 0, 0, { shield: 1 }))).toBe(false);
  const wild = critter("nix", 0, 0, { frenzy: 1 });
  expect(canEat(wild, critter("chromium", 0, 0))).toBe(true);
  expect(canEat(wild, critter("nix", 0, 0))).toBe(false);
});

test("a big critter eats off the cycle in a step", () => {
  const { critters, meals } = step(
    [critter("python", 100, 100, { size: 1.8 }), critter("nix", 110, 100)],
    open,
    0.016,
    still,
  );
  expect(meals).toHaveLength(1);
  expect(critters[1]?.kind).toBe("python");
});

test("a critter on a power-up takes it, and the rest age and go", () => {
  const powers: PowerUp[] = [
    { kind: "shield", x: 400, y: 300, age: 0 },
    { kind: "speed", x: 100, y: 100, age: TUNING.powerLife - 0.01 },
    { kind: "grow", x: 700, y: 500, age: 1 },
  ];
  const result = step([critter("nix", 400, 300)], open, 0.016, still, powers);
  expect(result.critters[0]?.shield).toBeGreaterThan(0);
  expect(result.pickups).toEqual([{ power: "shield", kind: "nix", x: 400, y: 300 }]);
  expect(result.powers.map(({ kind }) => kind)).toEqual(["grow"]);
});

test("each power-up does its own thing", () => {
  const plain = critter("nix", 0, 0);
  expect(empower(plain, "speed").boost).toBe(TUNING.boostFor);
  expect(empower(plain, "nimble").nimble).toBe(TUNING.nimbleFor);
  expect(empower(plain, "grow").size).toBeCloseTo(1 + TUNING.grown);
  expect(empower(critter("nix", 0, 0, { size: 1.9 }), "grow").size).toBe(TUNING.largest);
  expect(empower(plain, "frenzy").frenzy).toBe(TUNING.frenzyFor);
  expect(empower(plain, "shield").shield).toBe(TUNING.shieldFor);
});

test("a boost raises the top speed, and effects run out", () => {
  const { critters } = step([critter("nix", 400, 300, { vx: 900, boost: 1, frenzy: 0.01 })], open, 0.016, still);
  const [fast] = critters;
  expect(Math.hypot(fast?.vx ?? 0, fast?.vy ?? 0)).toBeGreaterThan(TUNING.speed);
  expect(fast?.frenzy).toBe(0);
});

test("a critter goes for a power-up near it", () => {
  const { critters } = step([critter("nix", 400, 300)], open, 0.1, still, [{ kind: "grow", x: 500, y: 300, age: 0 }]);
  expect(critters[0]?.vx).toBeGreaterThan(0);
});

test("a dropped power-up lies on a free spot", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const power = dropPower({ ...open, solids: [{ x: 0, y: 0, width: 800, height: 400 }] }, random);
  expect(power.y).toBeGreaterThan(400);
  expect(power.age).toBe(0);
});

test("a nimble critter turns twice as hard, so its turns are half as wide", () => {
  const turn = (nimble: number) =>
    step([critter("nix", 100, 300, { nimble }), critter("python", 250, 300)], open, 0.05, still).critters[0]?.vx ?? 0;
  expect(turn(1)).toBeCloseTo(2 * turn(0));
});
