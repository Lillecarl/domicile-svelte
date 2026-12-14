<!--
  Nix, Python and Chromium chase and eat each other on a canvas that fills
  the parent element. They bounce off every element marked `data-solid`: the
  shell's windows, its bar, the lock screen's clock and field, each only where
  a `data-cuts` ancestor lets it show. A shell can do this because windows are
  elements of its own page.

  It draws at most `fps` frames a second, stops while `running` is false or
  nearly every spot is covered, and draws one still frame for reduced motion.
-->
<script lang="ts">
  import {
    type DeskPoint,
    type DeskRect,
    clipped,
    offsetIn,
    pointerAt,
    rectOf,
    reducedMotion,
    Timers,
  } from "@domicile-svelte/svelte";
  import { mdLightningBolt, mdMushroom, mdShield, mdStar, mdWeatherTornado } from "@domicile-svelte/theme/glyphs";

  import chromiumUrl from "./assets/chromium.svg?url";
  import nixUrl from "./assets/nix.svg?url";
  import pythonUrl from "./assets/python.svg?url";
  import {
    type Arena,
    burst,
    type Critter,
    dropPower,
    freeShare,
    gridOf,
    jawOf,
    type Kind,
    type PowerKind,
    type PowerUp,
    radiusOf,
    routesOf,
    type Rect,
    spawn,
    step,
    TUNING,
    winner,
  } from "./sim";

  const {
    scope = "page",
    perKind = 8,
    fps = 30,
    running = true,
  }: {
    /** Where the solids are: anywhere in the page, or only in the parent element, as on the lock screen. */
    scope?: "page" | "parent";
    /** How many of each kind a round starts with. */
    perKind?: number;
    fps?: number;
    running?: boolean;
  } = $props();

  const COLORS: Readonly<Record<Kind, string>> = { nix: "#7ebae4", python: "#ffd43b", chromium: "#4285f4" };
  const URLS: Readonly<Record<Kind, string>> = { nix: nixUrl, python: pythonUrl, chromium: chromiumUrl };
  // Solids move with windows, but a layout read every frame is wasted work.
  const MEASURE_EVERY = 150;
  /** How often a chase with no room looks for some. */
  const ROOM_EVERY = 500;
  // The pointer stops scaring once it has been still this long, or left.
  const POINTER_FOR = 2000;
  const ROUND_PAUSE = 2500;
  const SPARK_LIFE = 0.5;
  // A new power-up every this many milliseconds, while fewer than POWER_MAX lie about.
  const POWER_EVERY = 5000;
  const POWER_MAX = 3;
  // Material Design glyphs in Nerd Fonts: a bolt, a tornado, a mushroom, a star, a shield.
  const POWER_LOOKS: Readonly<Record<PowerKind, { glyph: string; hue: string }>> = {
    speed: { glyph: mdLightningBolt, hue: "yellow" },
    nimble: { glyph: mdWeatherTornado, hue: "magenta" },
    grow: { glyph: mdMushroom, hue: "green" },
    frenzy: { glyph: mdStar, hue: "red" },
    shield: { glyph: mdShield, hue: "blue" },
  };
  // A canvas takes no var(), so each chase reads the scheme's hues as it starts.
  const tintsNow = (): Readonly<Record<PowerKind, string>> => {
    const root = getComputedStyle(document.documentElement);
    const tint = (kind: PowerKind) => root.getPropertyValue(`--palette-${POWER_LOOKS[kind].hue}`);
    return {
      speed: tint("speed"),
      nimble: tint("nimble"),
      grow: tint("grow"),
      frenzy: tint("frenzy"),
      shield: tint("shield"),
    };
  };
  let tints = tintsNow();

  let canvas = $state<HTMLCanvasElement>();
  let critters: Critter[] = [];
  let sparks: { x: number; y: number; color: string; age: number; angle: number }[] = [];
  let powers: PowerUp[] = [];
  let droppedAt = 0;
  let arena: Arena = { width: 0, height: 0, solids: [] };
  let roomy = true;
  let pointer: { point: DeskPoint; at: number } | undefined;
  let wonAt: number | undefined;
  let pending: DeskPoint | "middle" | undefined;

  const images = Object.fromEntries(
    Object.entries(URLS).map(([kind, url]) => {
      const image = new Image();
      image.src = url;
      return [kind, image];
    }),
  ) as Record<Kind, HTMLImageElement>;

  /** Scare every critter away from `at`, or from the middle. */
  export const startle = (at?: DeskPoint) => {
    pending = at ?? "middle";
  };

  // A solid is there only where it shows: inside the nearest `data-cuts`
  // ancestor, such as a tile's screen room. A tile scrolled past its screen's
  // edge lies over the screen beside, cut away.
  const shownOf = (element: Element): DeskRect => {
    const rect = rectOf(element);
    const cut = element.parentElement?.closest("[data-cuts]");
    return cut === null || cut === undefined ? rect : clipped(rect, rectOf(cut));
  };

  const measure = (target: HTMLCanvasElement, now: number) => {
    const box = rectOf(target);
    const scale = devicePixelRatio;
    if (target.width !== Math.round(box.width * scale) || target.height !== Math.round(box.height * scale)) {
      target.width = Math.round(box.width * scale);
      target.height = Math.round(box.height * scale);
    }
    const root = scope === "parent" ? (target.parentElement ?? document) : document;
    const solids: Rect[] = [...root.querySelectorAll("[data-solid]")]
      .map(shownOf)
      .filter((rect) => {
        const seen = clipped(rect, box);
        return seen.width > 0 && seen.height > 0;
      })
      .map((rect) => {
        const { left, top, width, height } = offsetIn(box, rect);
        return { x: left, y: top, width, height };
      });
    const near = pointer !== undefined && now - pointer.at < POINTER_FOR;
    arena = {
      width: box.width,
      height: box.height,
      solids,
      ...(near && pointer !== undefined ? { pointer: offsetIn(box, pointer.point) } : {}),
    };
    roomy = freeShare(arena) > 0.04;
    // Three breadth-first searches over about 1,600 cells for 1280x720: well under a millisecond.
    arena = { ...arena, routes: routesOf(gridOf(arena), critters) };
    if (pending !== undefined) {
      const from = pending === "middle" ? { x: box.width / 2, y: box.height / 2 } : offsetIn(box, pending);
      critters = burst(critters, from, 400);
      pending = undefined;
    }
  };

  /**
   * What a critter's power-ups look like: speed streaks behind it, a spinning
   * purple arc while nimble, a pulsing red ring in a frenzy, a blue ring for a
   * shield.
   */
  const drawEffects = (context: CanvasRenderingContext2D, critter: Critter, r: number, seconds: number) => {
    const pulse = 0.5 + 0.5 * Math.sin(seconds * 12);
    if (critter.boost > 0) {
      const speed = Math.max(Math.hypot(critter.vx, critter.vy), 1);
      const back = { x: -critter.vx / speed, y: -critter.vy / speed };
      context.strokeStyle = tints.speed;
      context.lineWidth = 2;
      for (const offset of [-0.5, 0, 0.5]) {
        const side = { x: -back.y * r * offset, y: back.x * r * offset };
        context.beginPath();
        context.moveTo(back.x * r + side.x, back.y * r + side.y);
        context.lineTo(back.x * r * 2.2 + side.x, back.y * r * 2.2 + side.y);
        context.stroke();
      }
    }
    if (critter.nimble > 0) {
      context.strokeStyle = tints.nimble;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(0, 0, r * 1.25, seconds * 8, seconds * 8 + Math.PI * 0.8);
      context.stroke();
    }
    if (critter.frenzy > 0) {
      context.strokeStyle = tints.frenzy;
      context.lineWidth = 2 + 3 * pulse;
      context.beginPath();
      context.arc(0, 0, r * (1.15 + 0.15 * pulse), 0, 2 * Math.PI);
      context.stroke();
    }
    if (critter.shield > 0) {
      context.strokeStyle = tints.shield;
      context.globalAlpha = 0.5 + 0.4 * pulse;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(0, 0, r * 1.4, 0, 2 * Math.PI);
      context.stroke();
      context.globalAlpha = 1;
    }
  };

  const drawPower = (context: CanvasRenderingContext2D, power: PowerUp, seconds: number) => {
    const look = POWER_LOOKS[power.kind];
    const fading = TUNING.powerLife - power.age < 3;
    // Blinks for its last three seconds.
    if (fading && Math.floor(seconds * 6) % 2 === 0) {
      return;
    }
    const bob = Math.sin(seconds * 3 + power.x) * 3;
    context.globalAlpha = 0.25;
    context.fillStyle = tints[power.kind];
    context.beginPath();
    context.arc(power.x, power.y + bob, 16, 0, 2 * Math.PI);
    context.fill();
    context.globalAlpha = 1;
    context.font = '22px "Hack Nerd Font", monospace';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(look.glyph, power.x, power.y + bob);
  };

  const drawCritter = (context: CanvasRenderingContext2D, critter: Critter, seconds: number) => {
    const r = radiusOf(critter);
    const image = images[critter.kind];
    const jaw = jawOf(critter.chomp);
    context.save();
    context.translate(critter.x, critter.y);
    drawEffects(context, critter, r, seconds);
    if (jaw === 0) {
      context.rotate(Math.max(Math.min(critter.vx / TUNING.speed, 1), -1) * 0.25);
      context.drawImage(image, -r, -r, 2 * r, 2 * r);
      context.restore();
      return;
    }
    // Mid-bite it faces where it goes, mirrored rather than upside down when
    // that is left, and splits into two jaws around a black mouth.
    if (critter.vx < 0) {
      context.scale(-1, 1);
    }
    context.rotate(Math.atan2(critter.vy, Math.abs(critter.vx)));
    context.fillStyle = "#000";
    context.beginPath();
    context.moveTo(-r * 0.2, 0);
    context.arc(-r * 0.2, 0, r * 1.05, -jaw, jaw);
    context.fill();
    for (const side of [-1, 1]) {
      context.save();
      context.rotate(side * jaw);
      context.beginPath();
      context.rect(-r * 1.5, side < 0 ? -r * 1.5 : 0, r * 3, r * 1.5);
      context.clip();
      context.drawImage(image, -r, -r, 2 * r, 2 * r);
      context.restore();
    }
    context.restore();
  };

  const draw = (context: CanvasRenderingContext2D, seconds: number) => {
    const scale = devicePixelRatio;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, arena.width, arena.height);
    for (const power of powers) {
      drawPower(context, power, seconds);
    }
    for (const spark of sparks) {
      const reach = 10 + spark.age * 90;
      context.globalAlpha = 1 - spark.age / SPARK_LIFE;
      context.fillStyle = spark.color;
      for (let ray = 0; ray < 6; ray += 1) {
        const angle = spark.angle + (ray * Math.PI) / 3;
        context.fillRect(spark.x + Math.cos(angle) * reach - 2, spark.y + Math.sin(angle) * reach - 2, 4, 4);
      }
    }
    context.globalAlpha = 1;
    for (const critter of critters) {
      drawCritter(context, critter, seconds);
    }
  };

  $effect(() => {
    const away = (event: PointerEvent) => {
      pointer = { point: pointerAt(event), at: performance.now() };
    };
    const gone = () => {
      pointer = undefined;
    };
    window.addEventListener("pointermove", away, { passive: true });
    document.addEventListener("pointerleave", gone);
    return () => {
      window.removeEventListener("pointermove", away);
      document.removeEventListener("pointerleave", gone);
    };
  });

  $effect(() => {
    const target = canvas;
    const context = target?.getContext("2d");
    if (target === undefined || context === undefined || context === null || !running) {
      return;
    }
    const still = reducedMotion();
    tints = tintsNow();
    let handle = 0;
    const timers = new Timers();
    const timer = timers.slot();
    let last = performance.now();
    let measuredAt = -Infinity;
    let cleared = false;
    // A timer, then one animation frame: requestAnimationFrame alone runs the
    // page's main frame at the monitor's rate (measured: 136 a second at
    // 144 Hz) even when it skips the drawing.
    const after = (delay: number) => {
      timer.start(delay, () => {
        handle = requestAnimationFrame(frame);
      });
    };
    // With no room it asks for no frame at all: a timer measures the layout,
    // and the animation resumes only once there is room.
    const waitForRoom = () => {
      timer.start(ROOM_EVERY, () => {
        const now = performance.now();
        measure(target, now);
        measuredAt = now;
        if (roomy) {
          last = now;
          handle = requestAnimationFrame(frame);
        } else {
          waitForRoom();
        }
      });
    };
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (now - measuredAt > MEASURE_EVERY) {
        measure(target, now);
        measuredAt = now;
      }
      // Cleared once: clearing an empty canvas still damages the screen.
      if (!roomy) {
        if (!cleared) {
          context.clearRect(0, 0, target.width, target.height);
          cleared = true;
        }
        waitForRoom();
        return;
      }
      cleared = false;
      if (!still) {
        after(1000 / fps);
      }
      if (critters.length === 0) {
        powers = [];
        droppedAt = now;
        critters = spawn(perKind, arena, Math.random);
        // A new round bursts out of the middle.
        critters = burst(critters, { x: arena.width / 2, y: arena.height / 2 }, 120);
      }
      if (now - droppedAt > POWER_EVERY && powers.length < POWER_MAX) {
        powers = [...powers, dropPower(arena, Math.random)];
        droppedAt = now;
      }
      const moved = step(critters, arena, dt, Math.random, powers);
      critters = moved.critters;
      powers = moved.powers;
      sparks = [
        ...sparks.map((spark) => ({ ...spark, age: spark.age + dt })).filter((spark) => spark.age < SPARK_LIFE),
        ...moved.meals.map(({ kind, x, y }) => ({ x, y, color: COLORS[kind], age: 0, angle: Math.random() * Math.PI })),
        ...moved.pickups.map(({ power, x, y }) => ({
          x,
          y,
          color: tints[power],
          age: 0,
          angle: Math.random() * Math.PI,
        })),
      ];
      const won = winner(critters);
      wonAt = won === undefined ? undefined : (wonAt ?? now);
      if (wonAt !== undefined && now - wonAt > ROUND_PAUSE) {
        critters = [];
        wonAt = undefined;
      }
      draw(context, now / 1000);
    };
    handle = requestAnimationFrame(frame);
    return () => {
      timers.end();
      cancelAnimationFrame(handle);
      context.clearRect(0, 0, target.width, target.height);
    };
  });
</script>

<canvas bind:this={canvas} class="chase" aria-hidden="true"></canvas>

<style>
  .chase {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
