<!--
  Warmer screens by a schedule, from sunset to sunrise or between two times,
  and by hand: a press goes against the schedule until it next changes. A
  reloaded shell keeps a press. Mount it once per desk.
-->
<script lang="ts">
  import { BarItem } from "@domicile-svelte/bar";
  import { useDomicile } from "@domicile-svelte/svelte";
  import { mdWeatherNight } from "@domicile-svelte/theme/glyphs";

  import { nightLight, type Override, parseOverride } from "./light";
  import { type NightLightOptions, scheduleOf } from "./schedule";

  const {
    options,
    onclicked,
  }: {
    options: NightLightOptions;
    onclicked?: () => void;
  } = $props();

  const { displays } = useDomicile();
  const KEY = "night-light:v1";
  // An earlier shell's switch, held on for good while set.
  const HELD_ON = "night-light.on";

  const read = (): Override | undefined => {
    try {
      if (localStorage.getItem(HELD_ON) !== null) {
        localStorage.removeItem(HELD_ON);
        localStorage.setItem(KEY, JSON.stringify({ on: true }));
      }
      return parseOverride(localStorage.getItem(KEY));
    } catch {
      return undefined;
    }
  };

  let on = $state(false);
  const light = nightLight({
    tint: (kelvin) => {
      displays
        .setColorTemperature(kelvin)
        .then((done) => done.match({ Ok: () => undefined, Err: (error) => console.error("[night-light]", error) }))
        .catch((error: unknown) => console.error("[night-light]", error));
    },
    now: () => new Date(),
    every: (ms, tick) => {
      const interval = setInterval(tick, ms);
      return () => clearInterval(interval);
    },
    stored: read,
    store: (override) => {
      try {
        if (override === undefined) {
          localStorage.removeItem(KEY);
        } else {
          localStorage.setItem(KEY, JSON.stringify(override));
        }
      } catch (error) {
        console.error("[night-light] storing", error);
      }
    },
    changed: (now) => (on = now),
  });

  // The engine keeps no temperature over a restart of the desktop, so the
  // light tints again whenever it runs.
  $effect(() =>
    light.run({
      schedule: scheduleOf(options, Intl.DateTimeFormat().resolvedOptions().timeZone),
      warmth: options.warmth,
    }),
  );

  /** Turn the night light on or off, against its schedule. */
  export const toggle = () => light.toggle();
</script>

<BarItem
  title={on ? "Night light, on" : "Night light, off"}
  pressed={on}
  onclick={() => {
    toggle();
    onclicked?.();
  }}
>
  <span class:on role="img" aria-label="Night light">{mdWeatherNight}</span>
</BarItem>

<style>
  .on {
    color: var(--palette-orange);
  }
</style>
