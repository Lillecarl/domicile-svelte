<!-- A range slider. One with few steps draws a mark at each, from a datalist
     the engine draws under its track; a continuous one keeps a plain track. -->
<script lang="ts">
  import { marksOf } from "./slider";

  const {
    label,
    min,
    max,
    step = 1,
    value,
    disabled = false,
    oninput,
    onchange,
  }: {
    label: string;
    min: number;
    max: number;
    step?: number | "any";
    value: number;
    disabled?: boolean;
    /** Each move of the thumb. */
    oninput?: (value: number) => void;
    /** The thumb let go at a new value. */
    onchange?: (value: number) => void;
  } = $props();

  const id = $props.id();
  const marks = $derived(marksOf(min, max, step));
</script>

<input
  type="range"
  aria-label={label}
  {min}
  {max}
  {step}
  {value}
  {disabled}
  list={marks.length > 0 ? id : undefined}
  oninput={(event) => oninput?.(Number(event.currentTarget.value))}
  onchange={(event) => onchange?.(Number(event.currentTarget.value))}
/>
{#if marks.length > 0}
  <datalist {id}>
    {#each marks as mark (mark)}<option value={mark}></option>{/each}
  </datalist>
{/if}

<style>
  input {
    flex: 1;
    min-width: 0;
    accent-color: var(--ui-accent-normal);
  }
</style>
