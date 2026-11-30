<!--
  Nix, Python and Chromium chase and eat each other on a canvas that fills
  the parent element. They bounce off every element marked `data-solid`: the
  shell's windows, its bar, the lock screen's clock and field. A shell can do
  this because windows are elements of its own page.

  It draws at most `fps` frames a second, stops while `running` is false or
  nearly every spot is covered, and draws one still frame for reduced motion.
-->
<script lang="ts">
  import chromiumUrl from "./assets/chromium.svg?url";
  import nixUrl from "./assets/nix.svg?url";
  import pythonUrl from "./assets/python.svg?url";
  import {
    type Arena,
    burst,
    type Critter,
    freeShare,
    gridOf,
    jawOf,
    type Kind,
    type Meal,
    type Point,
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
  // The pointer stops scaring once it has been still this long, or left.
  const POINTER_FOR = 2000;
  const ROUND_PAUSE = 2500;
  const SPARK_LIFE = 0.5;

  let canvas = $state<HTMLCanvasElement>();
  let critters: Critter[] = [];
  let sparks: (Meal & { age: number; angle: number })[] = [];
  let arena: Arena = { width: 0, height: 0, solids: [] };
  let roomy = true;
  let pointer: (Point & { at: number }) | undefined;
  let wonAt: number | undefined;
  let pending: Point | "middle" | undefined;

  const images = Object.fromEntries(
    Object.entries(URLS).map(([kind, url]) => {
      const image = new Image();
      image.src = url;
      return [kind, image];
    }),
  ) as Record<Kind, HTMLImageElement>;

  /** Scare every critter away from `at`, in the page's pixels, or from the middle. */
  export const startle = (at?: Point) => {
    pending = at ?? "middle";
  };

  const measure = (target: HTMLCanvasElement, now: number) => {
    const box = target.getBoundingClientRect();
    const scale = devicePixelRatio;
    if (target.width !== Math.round(box.width * scale) || target.height !== Math.round(box.height * scale)) {
      target.width = Math.round(box.width * scale);
      target.height = Math.round(box.height * scale);
    }
    const root = scope === "parent" ? (target.parentElement ?? document) : document;
    const solids: Rect[] = [...root.querySelectorAll("[data-solid]")]
      .map((element) => element.getBoundingClientRect())
      .filter(
        (rect) =>
          rect.width > 0 &&
          rect.height > 0 &&
          rect.right > box.left &&
          rect.left < box.right &&
          rect.bottom > box.top &&
          rect.top < box.bottom,
      )
      .map((rect) => ({ x: rect.left - box.left, y: rect.top - box.top, width: rect.width, height: rect.height }));
    const near = pointer !== undefined && now - pointer.at < POINTER_FOR;
    arena = {
      width: box.width,
      height: box.height,
      solids,
      ...(near && pointer !== undefined ? { pointer: { x: pointer.x - box.left, y: pointer.y - box.top } } : {}),
    };
    roomy = freeShare(arena) > 0.04;
    // Three breadth-first searches over about 1,600 cells for 1280x720: well under a millisecond.
    arena = { ...arena, routes: routesOf(gridOf(arena), critters) };
    if (pending !== undefined) {
      const from =
        pending === "middle"
          ? { x: box.width / 2, y: box.height / 2 }
          : { x: pending.x - box.left, y: pending.y - box.top };
      critters = burst(critters, from, 400);
      pending = undefined;
    }
  };

  const drawCritter = (context: CanvasRenderingContext2D, critter: Critter) => {
    const r = radiusOf(critter);
    const image = images[critter.kind];
    const jaw = jawOf(critter.chomp);
    context.save();
    context.translate(critter.x, critter.y);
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

  const draw = (context: CanvasRenderingContext2D) => {
    const scale = devicePixelRatio;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, arena.width, arena.height);
    for (const spark of sparks) {
      const reach = 10 + spark.age * 90;
      context.globalAlpha = 1 - spark.age / SPARK_LIFE;
      context.fillStyle = COLORS[spark.kind];
      for (let ray = 0; ray < 6; ray += 1) {
        const angle = spark.angle + (ray * Math.PI) / 3;
        context.fillRect(spark.x + Math.cos(angle) * reach - 2, spark.y + Math.sin(angle) * reach - 2, 4, 4);
      }
    }
    context.globalAlpha = 1;
    for (const critter of critters) {
      drawCritter(context, critter);
    }
  };

  $effect(() => {
    const away = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY, at: performance.now() };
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
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let handle = 0;
    let last = performance.now();
    let measuredAt = -Infinity;
    const frame = (now: number) => {
      handle = still ? 0 : requestAnimationFrame(frame);
      if (now - last < 1000 / fps - 2 && !still) {
        return;
      }
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (now - measuredAt > MEASURE_EVERY) {
        measure(target, now);
        measuredAt = now;
      }
      if (!roomy) {
        context.clearRect(0, 0, target.width, target.height);
        return;
      }
      if (critters.length === 0) {
        critters = spawn(perKind, arena, Math.random);
        // A new round bursts out of the middle.
        critters = burst(critters, { x: arena.width / 2, y: arena.height / 2 }, 120);
      }
      const moved = step(critters, arena, dt, Math.random);
      critters = moved.critters;
      sparks = [
        ...sparks.map((spark) => ({ ...spark, age: spark.age + dt })).filter((spark) => spark.age < SPARK_LIFE),
        ...moved.meals.map((meal) => ({ ...meal, age: 0, angle: Math.random() * Math.PI })),
      ];
      const won = winner(critters);
      wonAt = won === undefined ? undefined : (wonAt ?? now);
      if (wonAt !== undefined && now - wonAt > ROUND_PAUSE) {
        critters = [];
        wonAt = undefined;
      }
      draw(context);
    };
    handle = requestAnimationFrame(frame);
    return () => {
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
