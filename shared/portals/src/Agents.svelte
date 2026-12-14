<!--
  One violet pill while agents are in control, amber and "Paused" while the
  user has taken a window from one. Its panel says what each session reaches,
  the windows it uses with Take over or Give back, and what it did last, with
  Change, Stop and Stop all.
-->
<script lang="ts">
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { now, useDomicile, watch } from "@domicile-svelte/svelte";
  import { mdPause, mdRobot } from "@domicile-svelte/theme/glyphs";

  import { type Agent, ago, HOW, isAgent, pillLabel, reach, sessionsName, usesOf } from "./agents";

  const { onclose }: { onclose?: () => void } = $props();

  const { browser, portals, seats, windows } = useDomicile();
  const agents = watch(portals, "change", () => (portals.capturing ?? []).filter(isAgent));
  const seated = watch(seats, "change", () => seats.list);
  const clients = watch(windows, "change", () => windows.list);
  const pages = watch(browser, "change", () => browser.windows);
  const clock = now(15_000);

  // A seat names a client window by its app id, a browser window by its id.
  const title = (appId: string): string => {
    const client = clients.current.find((window) => window.appId === appId);
    if (client !== undefined) {
      return client.title;
    }
    const page = pages.current?.find((window) => window.id === appId);
    return page === undefined ? "" : page.title || page.url;
  };
  const uses = (agent: Agent) => usesOf(agent, seated.current, title);

  const several = $derived(sessionsName(agents.current));
  const paused = $derived(agents.current.some((agent) => uses(agent).some(({ how }) => how === "taken")));
  const label = $derived(pillLabel(agents.current));

  let open = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    open = false;
    onclose?.();
  };
  $effect(() => {
    if (agents.current.length === 0) {
      open = false;
    }
  });
</script>

{#snippet session(agent: Agent, alone: boolean)}
  {@const used = uses(agent)}
  <span class="head">
    <strong>{alone ? `${agent.agent} is in control` : agent.agent}</strong>
    <span class="detail">{alone ? "It can see and use" : "Can see and use"} {reach(agent)}.</span>
  </span>
  {#if used.length > 0}
    <ul class="rows" aria-label="What {agent.agent} is using">
      {#each used as { appId, how, title: named } (appId)}
        {@const name = named === "" ? "an untitled window" : named}
        <li>
          <span class="use">
            <span class="said">{named === "" ? "Untitled window" : named}</span>
            <span class="when">{HOW[how]}</span>
          </span>
          {#if how === "taken"}
            <button class="outline" aria-label="Give {name} back" onclick={() => seats.giveBack(appId)}>
              Give back
            </button>
          {:else}
            <button class="outline" aria-label="Take over {name}" onclick={() => seats.takeOver(appId)}>
              Take over
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if agent.actions.length > 0}
    <ul class="rows" aria-label="What {agent.agent} did">
      {#each agent.actions as action (`${String(action.atMs)}:${action.said}`)}
        <li>
          <span class="said">{action.said}</span>
          <time class="when" datetime={new Date(action.atMs).toISOString()}>
            {ago(action.atMs, clock.current.getTime())}
          </time>
        </li>
      {/each}
    </ul>
  {/if}
  <span class="buttons">
    <button class="outline" onclick={() => portals.changeAgent(agent.id)}>Change</button>
    <button class="danger" class:quiet={!alone} onclick={() => portals.stopCapturing(agent.id)}>Stop</button>
  </span>
{/snippet}

{#if agents.current.length > 0}
  {@const first = agents.current[0]}
  <span class="agents" bind:this={item}>
    <BarItem
      title={several === undefined
        ? `${first?.agent} can see and use ${first ? reach(first) : ""}`
        : `${several} are in control`}
      expanded={open}
      onclick={() => (open ? shut() : (open = true))}
    >
      <span class="pill" class:paused>
        <span aria-hidden="true">{paused ? mdPause : mdRobot}</span>
        {paused ? `${label} · Paused` : label}
        {#if several !== undefined}<span class="count">{agents.current.length}</span>{/if}
      </span>
    </BarItem>
  </span>

  {#if open}
    <BarPanel
      {item}
      label={several === undefined ? `${label} is in control` : `${several} are in control`}
      width="320px"
      onclose={shut}
    >
      <div class="panel">
        {#if several === undefined && first !== undefined}
          {@render session(first, true)}
        {:else}
          <strong>{several} are in control</strong>
          {#each agents.current as agent (agent.id)}
            <section aria-label={agent.agent}>{@render session(agent, false)}</section>
          {/each}
          <span class="buttons">
            <button
              class="danger"
              onclick={() => {
                for (const agent of agents.current) {
                  portals.stopCapturing(agent.id);
                }
              }}
            >
              Stop all
            </button>
          </span>
        {/if}
      </div>
    </BarPanel>
  {/if}
{/if}

<style>
  .agents {
    display: inline-flex;
  }

  /* The agent's violet, apart from the red recording dot. */
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 1px 8px;
    border-radius: 6px;
    background: var(--palette-magenta);
    color: var(--palette-magenta-on);
    font-weight: bold;
  }

  .pill.paused {
    background: var(--ui-status-warning);
  }

  .count {
    min-width: 14px;
    padding: 0 4px;
    border-radius: 7px;
    background: color-mix(in srgb, currentcolor 24%, transparent);
    font-size: 11px;
    text-align: center;
  }

  .panel,
  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  section {
    padding-top: 10px;
    border-top: 1px solid var(--ui-global-light-background);
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .detail,
  .when {
    flex-shrink: 0;
    font-size: 11px;
    color: var(--ui-global-dark-foreground);
  }

  .rows {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 4px;
    border-radius: 8px;
    background: var(--ui-global-normal-background);
    list-style: none;
  }

  .rows li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 6px;
  }

  .use {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .said {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .buttons {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }

  button {
    flex-shrink: 0;
    padding: 3px 10px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  button:hover {
    background: var(--ui-global-light-background);
  }

  .danger {
    border-color: var(--ui-status-error);
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }

  .danger.quiet {
    background: transparent;
    color: var(--ui-status-error);
  }

  .danger:hover {
    background: color-mix(in srgb, var(--ui-status-error) 80%, black);
    color: var(--ui-status-error-on);
  }
</style>
