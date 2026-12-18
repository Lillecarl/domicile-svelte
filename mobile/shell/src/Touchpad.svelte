<!-- Touchpad mode's screen: black over everything but the lock while the
     helper runs. The helper takes every touch and the volume keys, so no bar,
     edge or app sees them, and it turns the backlight off and back on itself:
     a locked desk refuses the shell's logind call. The power key locks, and
     locking ends the mode. Mounted for good: the shade's tile only starts it. -->
<script lang="ts">
  import type { Exit, Subprocess, SystemError } from "@domicile-desktop/sdk/system";
  import type { Result } from "@cprussin/option-result";
  import { failed, useDomicile, watch } from "@domicile-svelte/svelte";

  import { type TouchpadMode, touchpadArgv } from "./touchpad";

  const domicile = useDomicile();
  const locked = watch(domicile.session, "lockchange", () => domicile.session.locked);
  let helper = $state.raw<Subprocess>();

  const fail = (what: string) => failed(`[touchpad] ${what}`);

  /** Starts the mode, unless it runs already. */
  export const start = async (mode: TouchpadMode): Promise<void> => {
    if (helper !== undefined) {
      return;
    }
    const spawned = await domicile.processes.spawn(touchpadArgv(mode), { stdin: true });
    spawned.match({
      Ok: (process) => {
        helper = process;
        void new Response(process.stdout).text();
        const errors = new Response(process.stderr).text();
        void process.exited.then(async (exit) => ended(exit, await errors));
      },
      Err: fail("start"),
    });
  };

  const ended = (exit: Result<Exit, SystemError>, errors: string) => {
    helper = undefined;
    exit.match({
      Ok: ({ code, signal }) => {
        if (code !== 0) {
          console.error("[touchpad] the helper ended", { code, signal }, errors);
        }
      },
      Err: fail("helper"),
    });
  };

  // Closing its stdin ends the helper, which puts the USB gadget and the
  // backlight back.
  $effect(() => {
    if (locked.current === true) {
      helper?.closeStdin();
    }
  });
</script>

{#if helper !== undefined}
  <div class="touchpad" role="img" aria-label="Touchpad mode: lock the phone to end it"></div>
{/if}

<style>
  .touchpad {
    position: fixed;
    inset: 0;
    z-index: var(--layer-takeover);
    background: var(--palette-black);
  }
</style>
