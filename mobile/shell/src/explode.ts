// Explode: the window bursts into shards that fly out, spin and flip, then
// fall back into place.
//
//   filter: domicile-shader(explode, <burst>)
//
// An instanced mesh: one quad per shard, each showing its own cell of the
// window. `burst` 0 is the window whole, 1 the shards furthest out; the same
// path back puts each shard where it came from.

import type { ShaderEffect } from "@domicile-desktop/sdk/desktop/effects";

export const EXPLODE = "explode";

/** Shards across and down the window. */
const COLUMNS = 10;
const ROWS = 20;

const VERTEX = `
uniform float2 size;
uniform float burst;

// A fixed number from 0 to 1 for each n.
float hash(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

Varyings main(const Attributes a) {
  float column = mod(a.index, ${COLUMNS.toString()}.0);
  float row = floor(a.index / ${COLUMNS.toString()}.0);
  float2 cell = size / float2(${COLUMNS.toString()}.0, ${ROWS.toString()}.0);
  float2 center = (float2(column, row) + 0.5) * cell;
  float r1 = hash(a.index);
  float r2 = hash(a.index + 17.0);
  float r3 = hash(a.index + 41.0);
  float e = burst;

  // Out from the window's center, scattered.
  float angle = r2 * 6.2831853;
  float2 outward = (center - size * 0.5) / max(size.x, size.y);
  float2 direction = normalize(1.2 * outward + 0.6 * float2(cos(angle), sin(angle)) + 0.0001);
  float travel = (0.06 + 0.22 * r3) * max(size.x, size.y);
  float2 drift = direction * travel * e;

  // Each shard turns in the screen's plane and flips about its upright axis.
  float spin = (r1 - 0.5) * 6.0 * e;
  float flip = cos((r3 - 0.5) * 7.0 * e);
  float2 corner = (a.uv - 0.5) * cell;
  float2 flipped = float2(corner.x * flip, corner.y) * (1.0 - 0.2 * e);
  float2 turned = float2(cos(spin) * flipped.x - sin(spin) * flipped.y,
                         sin(spin) * flipped.x + cos(spin) * flipped.y);

  Varyings v;
  v.position = center + turned + drift;
  v.uv = center + corner;
  v.data = float4(a.uv, e, abs(flip));
  return v;
}
`;

const SKSL = `
uniform shader content;

float2 main(const Varyings v, out half4 color) {
  float e = v.data.z;
  float apart = smoothstep(0.0, 0.08, e);
  // A shard turned away from the screen is darker; its edge catches light.
  float shade = mix(1.0, 0.5 + 0.5 * v.data.w, apart);
  float2 q = min(v.data.xy, 1.0 - v.data.xy);
  float rim = (1.0 - smoothstep(0.0, 0.06, min(q.x, q.y))) * 0.25 * apart;

  half4 c = content.eval(v.uv);
  color = half4(float4(float3(c.rgb) * shade + rim * float(c.a), float(c.a)));
  return v.uv;
}
`;

/** The explode effect. Its shards fly as far as the screen's edge. */
export const explode: ShaderEffect = {
  mesh: { instances: COLUMNS * ROWS },
  outset: "screen",
  sksl: SKSL,
  vertex: VERTEX,
};

const at = (burst: number) => `domicile-shader(${EXPLODE}, ${burst.toString()})`;

/**
 * One burst: out fast, a moment adrift, back into place. For
 * `element.animate(EXPLODE_FRAMES, EXPLODE_MS)`.
 */
export const EXPLODE_FRAMES: Keyframe[] = [
  { filter: at(0), easing: "cubic-bezier(0.05, 0.7, 0.1, 1)" },
  { filter: at(1), offset: 0.28, easing: "linear" },
  { filter: at(0.92), offset: 0.45, easing: "cubic-bezier(0.55, 0, 0.25, 1)" },
  { filter: at(0) },
];
export const EXPLODE_MS = 2200;
