<!--
  The power menu on the bar: lock, log out, suspend, restart, power off. Log
  out, restart and power off count down first, with Cancel and a button to
  act now. `ask` is for the launcher and keys: it opens the menu on that
  countdown, or acts at once for the others.
-->
<script lang="ts">
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { useDomicile } from "@domicile-svelte/svelte";
  import { mdPower } from "@domicile-svelte/theme/glyphs";

  import { type Action, ACTIONS, COUNTDOWN_S } from "./power";

  const {
    onclose,
  }: {
    /** The menu closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  let open = $state(false);
  let item = $state<HTMLElement>();
  let pending = $state<{ action: Action; left: number }>();
  let tick: ReturnType<typeof setInterval> | undefined;

  const cancel = () => {
    clearInterval(tick);
    tick = undefined;
    pending = undefined;
  };
  const shut = () => {
    cancel();
    open = false;
    onclose?.();
  };
  $effect(() => () => clearInterval(tick));

  const failed = (what: string) => (error: unknown) => console.error(`[power] ${what}`, error);
  const act = (action: Action) => {
    shut();
    if (action.argv === undefined) {
      domicile.session.lock();
      return;
    }
    domicile.processes
      .run(action.argv)
      .then((result) =>
        result.match({
          Ok: ({ code, stderr }) => (code === 0 ? undefined : failed(action.label)(stderr)),
          Err: failed(action.label),
        }),
      )
      .catch(failed(action.label));
  };

  /** Choose the action `id`: count down first when it ends the session. */
  export const ask = (id: Action["id"]) => {
    const action = ACTIONS.find((each) => each.id === id);
    if (action === undefined) {
      return;
    }
    if (!action.countdown) {
      act(action);
      return;
    }
    cancel();
    open = true;
    pending = { action, left: COUNTDOWN_S };
    tick = setInterval(() => {
      if (pending !== undefined) {
        if (pending.left <= 1) {
          act(pending.action);
        } else {
          pending = { action: pending.action, left: pending.left - 1 };
        }
      }
    }, 1000);
  };
</script>

<span class="power" bind:this={item}>
  <BarItem title="Power" expanded={open} onclick={() => (open ? shut() : (open = true))}>
    <span role="img" aria-label="Power">{mdPower}</span>
  </BarItem>
</span>

{#if open}
  <BarPanel {item} label="Power" width="240px" onclose={shut}>
    {#if pending !== undefined}
      {@const { action, left } = pending}
      <div class="pending" role="alert">
        <p>{action.doing} in {left} s</p>
        <div class="row">
          <button type="button" class="cancel" onclick={cancel}>Cancel</button>
          <button type="button" class="now" onclick={() => act(action)}>{action.label} now</button>
        </div>
      </div>
    {:else}
      <div class="menu" role="menu" aria-label="Power">
        {#each ACTIONS as action (action.id)}
          <button type="button" role="menuitem" onclick={() => ask(action.id)}>
            <span class="icon" aria-hidden="true">{action.icon}</span>{action.label}
          </button>
        {/each}
      </div>
    {/if}
  </BarPanel>
{/if}

<style>
  .power {
    display: inline-flex;
  }

  .menu {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  button {
    border: 0;
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
  }

  .menu button {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 6px 8px;
    background: none;
    color: var(--ui-global-normal-foreground);
    text-align: left;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--ui-global-light-background);
  }

  .icon {
    width: 1.5em;
    color: var(--ui-accent-normal);
    font-size: 16px;
  }

  .pending p {
    margin: 4px 0 10px;
    font-weight: bold;
  }

  .row {
    display: flex;
    gap: 8px;
  }

  .row button {
    flex: 1;
    padding: 4px 10px;
  }

  .cancel {
    background: var(--ui-border-normal);
    color: var(--ui-global-normal-foreground);
  }

  .now {
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }
</style>
