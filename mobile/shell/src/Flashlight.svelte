<!-- The flashlight: the camera's flash LEDs, on or off, from quick settings.
     Hidden on a device without them. -->
<script lang="ts">
  import { sysfsLine } from "@domicile-desktop/sdk/sysfs";
  import { Latest, failed, useDomicile } from "@domicile-svelte/svelte";
  import { mdFlashlight, mdFlashlightOff } from "@domicile-svelte/theme/glyphs";

  const {
    leds = ["/sys/class/leds/white:flash", "/sys/class/leds/yellow:flash"],
  }: {
    /** The LED class directories it lights, each at its full brightness. */
    leds?: readonly string[];
  } = $props();

  const domicile = useDomicile();
  // Each LED's full brightness; empty where the device has none.
  let full = $state.raw<readonly { led: string; max: string }[]>([]);
  let on = $state(false);

  const fail = (what: string) => failed(`[flashlight] ${what}`);

  // A file's line; empty for a missing file or one it could not read.
  const line = async (path: string) => (await sysfsLine(domicile, path)).mapOr("", (read) => read.unwrapOr(""));

  // A toggle before the read answers wins over what the read found.
  const reads = new Latest();
  $effect(() => {
    const current = reads.take();
    void Promise.all(
      leds.map(async (led) => {
        const max = await line(`${led}/max_brightness`);
        const now = await line(`${led}/brightness`);
        return max === "" ? undefined : { led, max, lit: now !== "" && now !== "0" };
      }),
    )
      .then((found) => {
        const present = found.filter((each) => each !== undefined);
        full = present.map(({ led, max }) => ({ led, max }));
        if (current()) {
          on = present.some(({ lit }) => lit);
        }
      })
      .catch(fail("read"));
  });

  const toggle = () => {
    reads.take();
    const next = !on;
    on = next;
    for (const { led, max } of full) {
      domicile.files
        .write(`${led}/brightness`, next ? max : "0", { atomic: false })
        .then((result) => result.match({ Ok: () => undefined, Err: fail(`write ${led}`) }))
        .catch(fail(`write ${led}`));
    }
  };
</script>

{#if full.length > 0}
  <button class={["flashlight", { on }]} type="button" aria-pressed={on} aria-label="Flashlight" onclick={toggle}>
    {on ? mdFlashlight : mdFlashlightOff}
  </button>
{/if}

<style>
  .flashlight {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }

  .on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
