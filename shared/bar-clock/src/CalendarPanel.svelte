<!-- A month of the calendar, Monday first, with today marked. -->
<script lang="ts">
  import { addMonths, day, weeksOf } from "@domicile-svelte/calendar";
  import { mdChevronLeft, mdChevronRight } from "@domicile-svelte/theme/glyphs";

  const { today }: { today: Date } = $props();

  // A day is a UTC date: today's local date, as the calendar counts it.
  const todays = $derived(day(today.getFullYear(), today.getMonth() + 1, today.getDate()));
  let shift = $state(0);
  const shown = $derived(addMonths(todays, shift));
  const weeks = $derived(weeksOf(shown));
  const title = $derived(shown.toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" }));
  const names = $derived(
    (weeks[0] ?? []).map((of) => of.toLocaleDateString([], { weekday: "short", timeZone: "UTC" })),
  );
</script>

<div class="calendar">
  <div class="head">
    <button type="button" aria-label="Previous month" onclick={() => (shift -= 1)}>{mdChevronLeft}</button>
    <span class="title">{title}</span>
    <button type="button" aria-label="Next month" onclick={() => (shift += 1)}>{mdChevronRight}</button>
  </div>
  <table>
    <thead>
      <tr>
        {#each names as name (name)}<th scope="col">{name}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each weeks as week (week[0]?.getTime())}
        <tr>
          {#each week as of (of.getTime())}
            <td
              class={{ other: of.getUTCMonth() !== shown.getUTCMonth(), today: of.getTime() === todays.getTime() }}
              aria-current={of.getTime() === todays.getTime() ? "date" : undefined}
            >
              {of.getUTCDate()}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .calendar {
    padding: 8px;
    font-variant-numeric: tabular-nums;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .head button {
    border: 0;
    border-radius: 6px;
    padding: 4px 8px;
    background: transparent;
    color: inherit;
    font: inherit;
  }

  .head button:hover {
    background: var(--ui-global-light-background);
  }

  .title {
    font-weight: bold;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  th {
    color: var(--ui-global-dark-foreground);
    font-weight: normal;
    padding: 4px;
  }

  td {
    text-align: center;
    padding: 4px;
    border-radius: 6px;
  }

  .other {
    color: var(--ui-muted-foreground);
  }

  .today {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-weight: bold;
  }
</style>
