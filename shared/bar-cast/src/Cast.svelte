<!--
  Casting to TVs. The panel lists the casts running and the TVs nearby: Extend
  makes a TV another monitor, Show… asks which window or monitor goes to it.
  TVs are looked for while the panel is open. Blanking waits while one is cast
  to.
-->
<script lang="ts">
  import { casting, CastMode, type Cast, type CastTarget, engineCast } from "@domicile-desktop/sdk/cast";
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { holdAwake, Latest, listen, useDomicile, watch } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";
  import { mdCast, mdCastConnected } from "@domicile-svelte/theme/glyphs";

  const {
    oncasting,
  }: {
    /** Whether anything is cast now. */
    oncasting?: (casting: boolean) => void;
  } = $props();

  const domicile = useDomicile();
  const { dbus, googleCast, session } = domicile;
  const desk = casting(domicile);
  const backend = engineCast(googleCast);
  const casts = listen<readonly Cast[]>((onValue) => desk.watch(onValue));
  const locked = watch(session, "lockchange", () => session.locked !== false);

  const running = $derived(casts.current ?? []);
  const isCasting = $derived(running.length > 0);
  const label = $derived(
    isCasting ? `Casting to ${running.map(({ target }) => target.name).join(", ")}` : "Cast to a TV",
  );

  $effect(() => {
    const on = isCasting;
    untrack(() => oncasting?.(on));
    return on ? holdAwake(dbus, "Casting to a TV") : undefined;
  });

  let open = $state(false);
  let targets = $state.raw<readonly CastTarget[]>([]);
  $effect(() => {
    if (open) {
      return backend.watchTargets((found) => {
        targets = found;
      });
    }
  });
  const idle = $derived(
    targets.filter(({ id }) => !running.some((cast) => cast.backend === backend && cast.target.id === id)),
  );

  let starting = $state<string>();
  let failed = $state<{ id: string; why: string }>();
  const starts = new Latest();
  const start = async (target: CastTarget, mode: CastMode) => {
    const current = starts.take();
    starting = target.id;
    failed = undefined;
    if (mode === CastMode.Pick) {
      // The picker takes the keyboard, and asks about windows this covers.
      open = false;
    }
    // Shown again with the reason, which also takes the keyboard back up.
    const refused = (why: string) => {
      if (current()) {
        failed = { id: target.id, why };
        open = !locked.current;
      }
    };
    try {
      const started = await desk.start(backend, target, mode);
      started.match({ Ok: () => undefined, Err: refused });
    } catch (error) {
      console.error("could not cast to", target.name, error);
      refused(String(error));
    } finally {
      if (current()) {
        starting = undefined;
      }
    }
  };

  $effect(() => {
    if (locked.current) {
      open = false;
    }
  });

  const shut = () => {
    open = false;
    failed = undefined;
  };
  /** Open the panel, or close it. */
  export const toggle = () => {
    if (open) {
      shut();
    } else {
      open = true;
    }
  };

  let item = $state<HTMLElement>();
</script>

<span class="cast" bind:this={item}>
  <BarItem title={label} expanded={open} onclick={toggle}>
    <span class={{ live: isCasting }} role="img" aria-label={label}>{isCasting ? mdCastConnected : mdCast}</span>
  </BarItem>
</span>

{#if open}
  <BarPanel {item} label="Cast to a TV" width="400px" onclose={shut}>
    <div class="body">
      <h2 class="title">Cast to a TV</h2>
      {#if running.length + idle.length > 0}
        <ul>
          {#each running as cast (cast)}
            <li class="row">
              <span class="name">
                {cast.target.name}
                <span class="detail">
                  {cast.mode === CastMode.Extend ? "Another screen" : "Showing a window or screen"}
                </span>
              </span>
              <button type="button" onclick={cast.stop}>Stop</button>
            </li>
          {/each}
          {#each idle as target (target.id)}
            <li class="row">
              <span class="name">
                {target.name}
                {#if target.unreachable !== undefined}<span class="detail">{target.unreachable}</span>{/if}
                {#if failed?.id === target.id}<span class="why">{failed.why}</span>{/if}
              </span>
              {#if target.unreachable === undefined}
                <button
                  type="button"
                  title="Use the TV as another screen"
                  disabled={starting !== undefined}
                  onclick={() => void start(target, CastMode.Extend)}
                >
                  {starting === target.id ? "Starting…" : "Extend"}
                </button>
                <button
                  type="button"
                  title="Pick a window or screen to show on the TV"
                  disabled={starting !== undefined}
                  onclick={() => void start(target, CastMode.Pick)}
                >
                  Show…
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <span class="detail">Looking for TVs…</span>
      {/if}
    </div>
  </BarPanel>
{/if}

<style>
  .cast {
    display: inline-flex;
  }

  .live {
    color: var(--palette-green);
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .title {
    margin: 0;
    font-size: inherit;
    font-weight: bold;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 8px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
  }

  .name {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .detail {
    color: var(--ui-muted-foreground);
    font-size: var(--ui-text-small);
  }

  .why {
    color: var(--ui-status-warning);
    font-size: var(--ui-text-small);
  }

  button {
    padding: 3px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  button:not(:disabled):hover {
    background: var(--ui-border-normal);
  }

  button:disabled {
    opacity: 0.5;
  }
</style>
