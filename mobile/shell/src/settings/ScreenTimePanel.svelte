<!-- Screen time: each day's use as a column, and each app's share of the
     span as a bar, over the last 1, 3 or 14 days. -->
<script lang="ts">
  import { perDay, type ScreenTime, spoken, totals } from "../screen-time";

  const SPANS = [1, 3, 14] as const;

  const {
    time,
    today,
    nameOf,
  }: {
    time: ScreenTime;
    today: Date;
    /** The app's name as the drawer shows it. */
    nameOf: (app: string) => string;
  } = $props();

  let days = $state<(typeof SPANS)[number]>(1);

  const apps = $derived(totals(time, today, days));
  const daily = $derived(perDay(time, today, days));
  const total = $derived(apps.reduce((sum, { ms }) => sum + ms, 0));
  const longestDay = $derived(Math.max(1, ...daily.map(({ ms }) => ms)));
  const longestApp = $derived(apps[0]?.ms ?? 1);
  const weekday = (day: string) => new Date(`${day}T12:00`).toLocaleDateString([], { weekday: "narrow" });
</script>

<div class="spans">
  {#each SPANS as span (span)}
    <button type="button" aria-pressed={days === span} onclick={() => (days = span)}>
      {span === 1 ? "Today" : `${span} days`}
    </button>
  {/each}
</div>

<p class="total">{spoken(total)}</p>

{#if days > 1}
  <div class="days" aria-label="Each day">
    {#each daily as { day, ms } (day)}
      <div class="day" title="{day}: {spoken(ms)}">
        <div class="column" style:height="{(ms / longestDay) * 100}%"></div>
        <span>{weekday(day)}</span>
      </div>
    {/each}
  </div>
{/if}

{#if apps.length === 0}
  <p class="none">No app in front yet.</p>
{:else}
  <ul>
    {#each apps as { app, ms } (app)}
      <li>
        <span class="name">{nameOf(app)}</span>
        <span class="time">{spoken(ms)}</span>
        <div class="bar" style:width="{(ms / longestApp) * 100}%"></div>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .spans {
    display: flex;
    gap: 8px;
    padding: 12px 16px 0;
  }

  .spans button {
    flex: 1;
    min-height: var(--ui-target);
    border: 1px solid var(--ui-border-normal);
    border-radius: 8px;
    background: none;
    color: inherit;
    font: inherit;
  }

  .spans button[aria-pressed="true"] {
    border-color: var(--ui-accent-normal);
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .total {
    margin: 12px 16px 0;
    font-size: var(--ui-text-display);
  }

  .days {
    display: flex;
    gap: 4px;
    align-items: flex-end;
    height: 96px;
    padding: 8px 16px 0;
  }

  .day {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    height: 100%;
    font-size: var(--ui-text-small);
  }

  .column {
    width: 100%;
    border-radius: 4px 4px 0 0;
    background: var(--ui-accent-normal);
  }

  ul {
    margin: 0;
    padding: 8px 16px 12px;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 8px;
    padding: 6px 0;
  }

  .time {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  .bar {
    grid-column: 1 / -1;
    height: 6px;
    border-radius: 3px;
    background: var(--ui-accent-normal);
  }

  .none {
    margin: 12px 16px;
    color: var(--ui-global-dark-foreground);
  }
</style>
