<!-- A link's details, folded away: each row's label and values, which can be selected and copied. -->
<script lang="ts">
  import type { Detail } from "./network";

  const { rows }: { rows: readonly Detail[] } = $props();
</script>

{#if rows.length > 0}
  <details>
    <summary>Details</summary>
    <dl>
      {#each rows as [label, values] (label)}
        <dt>{label}</dt>
        <dd>
          {#each values as value (value)}<span>{value}</span>{/each}
        </dd>
      {/each}
    </dl>
  </details>
{/if}

<style>
  details {
    margin: 0 8px;
  }

  summary {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
    cursor: pointer;
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 12px;
    margin: 6px 0 0;
    font-size: var(--ui-text-small);
  }

  dt {
    color: var(--ui-global-dark-foreground);
  }

  dd {
    display: flex;
    flex-direction: column;
    margin: 0;
    overflow-wrap: anywhere;
    user-select: text;
  }
</style>
