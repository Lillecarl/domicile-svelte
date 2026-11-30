import { expect, test } from "bun:test";

import { type Arena, burst, collide, type Critter, freeShare, jawOf, spawn, step, TUNING, winner } from "./sim";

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
