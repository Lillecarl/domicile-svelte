<!-- One setting: its title and short line, and the control its value takes.
     A control too big for a row (a long list, text) opens a page of its own
     through `onopen`. -->
<script lang="ts">
  import { picture } from "@domicile-svelte/portals";
  import { after } from "@domicile-svelte/svelte";
  import { mdChevronRight, mdMinus, mdPlus, mdRestore } from "@domicile-svelte/theme/glyphs";
  import Slider from "@domicile-svelte/theme/slider";
  import Switch from "@domicile-svelte/theme/switch";

  import { actionTapped, type Entry, fitted, offTrack, onTrack, shown, track } from "./registry";

  const {
    entry,
    trail,
    icon,
    onopen,
  }: {
    entry: Entry;
    /** The pages it is on, for a search result. */
    trail?: string;
    icon?: string;
    onopen: (entry: Entry) => void;
  } = $props();

  // Only the choice lists short enough for buttons stay in the row.
  const SEGMENTS = 3;
  // How long an action's question waits for the second tap.
  const CONFIRM_MS = 5000;

  let asking = $state(false);
  $effect(() => {
    if (asking) {
      return after(CONFIRM_MS, () => (asking = false));
    }
  });
  const act = (action: { run: () => void; confirm?: string }) => {
    const tapped = actionTapped(asking, action.confirm);
    asking = tapped.asking;
    if (tapped.run) {
      action.run();
    }
  };

  const control = $derived(entry.control);
  const value = $derived(entry.value());
  const overridden = $derived(entry.overridden?.() ?? false);
  // The slider's value while a finger moves it: set only on release.
  let moving = $state<number | undefined>();
  let typing = $state(false);

  const set = (next: unknown) => entry.set?.(next as never);
  const numeric = $derived(typeof value === "number" ? value : undefined);
  const typed = (text: string, limits: { min: number; max: number; step: number }) => {
    typing = false;
    const number = Number(text.replace(",", "."));
    if (text.trim() !== "" && Number.isFinite(number)) {
      set(fitted(limits, number));
    }
  };
  const nudge = (limits: { min: number; max: number; step: number }, by: number) => {
    if (numeric !== undefined) {
      set(fitted(limits, numeric + by * limits.step));
    }
  };
  const readout = $derived(shown(control, moving ?? value));
  const still = picture(() =>
    control.kind === "file" && typeof value === "string" && value !== "" ? value : undefined,
  );
  const percent = (at: number, min: number, max: number) => `${(((at - min) / (max - min)) * 100).toString()}%`;
  const focus = (node: HTMLInputElement) => {
    node.focus();
    node.select();
  };
</script>

{#snippet text(sub: string | undefined)}
  <span class="text">
    {#if trail !== undefined}<span class="trail">{trail}</span>{/if}
    <span class="title">{entry.title}</span>
    {#if sub !== undefined && sub !== ""}<span class="sub">{sub}</span>{/if}
  </span>
{/snippet}

{#snippet reset()}
  {#if overridden && entry.reset !== undefined}
    <button
      class="reset"
      type="button"
      aria-label="Reset {entry.title}"
      title="Back to the config's value"
      onclick={entry.reset}
    >
      {mdRestore}
    </button>
  {/if}
{/snippet}

<div class="setting" data-setting={entry.key}>
  {#if control.kind === "toggle"}
    <div class="row">
      <button class="main" type="button" onclick={() => set(value !== true)}>{@render text(entry.about)}</button>
      {@render reset()}
      <Switch checked={value === true} label={entry.title} onchange={() => set(value !== true)} />
    </div>
  {:else if control.kind === "choice" && control.choices.length <= SEGMENTS}
    <div class="row">
      <span class="main">{@render text(entry.about)}</span>
      {@render reset()}
    </div>
    <div class="segments" role="radiogroup" aria-label={entry.title}>
      {#each control.choices as choice (choice.value)}
        <button
          type="button"
          role="radio"
          aria-checked={choice.value === value}
          class={{ on: choice.value === value }}
          onclick={() => set(choice.value)}
        >
          {choice.label}
        </button>
      {/each}
    </div>
  {:else if control.kind === "stepper"}
    {const limits = $derived(control)}
    <div class="row">
      <span class="main">{@render text(entry.about)}</span>
      {@render reset()}
      <span class="stepper">
        <button
          type="button"
          aria-label="Less"
          disabled={numeric === undefined || numeric <= limits.min}
          onclick={() => nudge(limits, -1)}
        >
          {mdMinus}
        </button>
        {#if typing}
          <input
            class="number"
            type="number"
            value={numeric}
            aria-label={entry.title}
            {@attach focus}
            onblur={(event) => typed(event.currentTarget.value, limits)}
            onkeydown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          />
        {:else}
          <button class="number" type="button" aria-label="Type {entry.title}" onclick={() => (typing = true)}>
            {readout}
          </button>
        {/if}
        <button
          type="button"
          aria-label="More"
          disabled={numeric === undefined || numeric >= limits.max}
          onclick={() => nudge(limits, 1)}
        >
          {mdPlus}
        </button>
      </span>
    </div>
  {:else if control.kind === "slider"}
    {const limits = $derived(control)}
    <div class="row">
      <span class="main">{@render text(entry.about)}</span>
      {@render reset()}
      {#if control.precise && typing}
        <input
          class="number"
          type="number"
          step="any"
          value={numeric}
          aria-label={entry.title}
          {@attach focus}
          onblur={(event) => typed(event.currentTarget.value, limits)}
          onkeydown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        />
      {:else if control.precise}
        <button class="number" type="button" aria-label="Type {entry.title}" onclick={() => (typing = true)}>
          {readout}
        </button>
      {:else}
        <span class="readout">{readout}</span>
      {/if}
    </div>
    <div class="track">
      {#if control.precise}
        <button type="button" aria-label="Less" onclick={() => nudge(limits, -1)}>{mdMinus}</button>
      {/if}
      <div class="slider">
        {const along = $derived(track(control))}
        <Slider
          label={entry.title}
          min={along.min}
          max={along.max}
          step={along.step}
          value={onTrack(control, moving ?? numeric ?? control.min)}
          disabled={numeric === undefined}
          oninput={(next) => (moving = offTrack(limits, next))}
          onchange={(next) => {
            moving = undefined;
            set(offTrack(limits, next));
          }}
        />
        {#if control.marks !== undefined}
          <div class="marks" aria-hidden="true">
            {#each control.marks as mark (mark.value)}
              {const at = $derived(onTrack(control, mark.value))}
              <button
                type="button"
                tabindex="-1"
                class="mark"
                style:left={percent(at, along.min, along.max)}
                style:translate={at <= along.min ? "0" : at >= along.max ? "-100%" : "-50%"}
                onclick={() => set(mark.value)}
              >
                {mark.label}
              </button>
            {/each}
          </div>
        {/if}
      </div>
      {#if control.precise}
        <button type="button" aria-label="More" onclick={() => nudge(limits, 1)}>{mdPlus}</button>
      {/if}
    </div>
  {:else if control.kind === "info"}
    <div class="row">
      <span class="main">{@render text(shown(control, value))}</span>
    </div>
  {:else if control.kind === "action"}
    <div class="row">
      <button class="main" type="button" onclick={() => act(control)}>
        {@render text(asking ? control.confirm : value === undefined ? entry.about : shown(control, value))}
      </button>
    </div>
  {:else if control.kind === "file"}
    <div class="row">
      <button class="main" type="button" onclick={() => onopen(entry)}>
        {@render text(readout || entry.about)}
      </button>
      {#if still.url !== undefined}<img class="still" src={still.url} alt="" />{/if}
      {@render reset()}
    </div>
  {:else}
    <div class="row">
      <button class="main" type="button" onclick={() => onopen(entry)}>
        {#if icon !== undefined}<span class="icon" aria-hidden="true">{icon}</span>{/if}
        {@render text(control.kind === "page" ? entry.about : readout || entry.about)}
      </button>
      {@render reset()}
      {#if control.kind === "page"}<span class="chevron" aria-hidden="true">{mdChevronRight}</span>{/if}
    </div>
  {/if}
  {#if overridden && entry.note !== undefined}
    <p class="note">{entry.note}</p>
  {/if}
  {#if entry.readBy !== undefined}
    <p class="read-by">Read by {entry.readBy}</p>
  {/if}
</div>

<style>
  .still {
    flex: none;
    height: var(--ui-row);
    aspect-ratio: 1;
    border-radius: 8px;
    object-fit: cover;
  }

  .setting {
    display: flex;
    flex-direction: column;
    padding: 4px 16px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 56px;
  }

  .main {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 16px;
    min-width: 0;
    min-height: 56px;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .title {
    font-size: var(--ui-text);
  }

  .sub,
  .trail {
    display: -webkit-box;
    overflow: hidden;
    font-size: var(--ui-text-small);
    color: var(--ui-global-dark-foreground);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .trail {
    font-size: var(--ui-text-small);
    color: var(--ui-accent-normal);
  }

  .icon {
    flex: none;
    width: 28px;
    font-size: calc(var(--ui-icon) * 1.2);
    text-align: center;
    color: var(--ui-accent-normal);
  }

  .chevron {
    font-size: var(--ui-icon);
    color: var(--ui-global-dark-foreground);
  }

  .reset {
    flex: none;
    width: 40px;
    height: 40px;
    border: none;
    border-radius: 20px;
    background: none;
    color: var(--ui-accent-normal);
    font-size: var(--ui-icon);
  }

  .segments {
    display: flex;
    gap: 2px;
    margin-bottom: 10px;
    padding: 3px;
    border-radius: 22px;
    background: var(--ui-global-light-background);
  }

  .segments button {
    flex: 1;
    min-height: 38px;
    border: none;
    border-radius: 19px;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--ui-text);
  }

  .segments button.on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .stepper,
  .track {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .stepper button,
  .track > button {
    flex: none;
    width: 40px;
    height: 40px;
    border: none;
    border-radius: 20px;
    background: var(--ui-global-light-background);
    color: inherit;
    font-size: var(--ui-icon);
  }

  .stepper button:disabled {
    opacity: 0.4;
  }

  .number {
    box-sizing: border-box;
    min-width: 64px;
    height: 40px;
    padding: 0 10px;
    border: none;
    border-radius: 12px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  input.number {
    width: 88px;
    outline: 2px solid var(--ui-accent-normal);
    appearance: textfield;
  }

  input.number::-webkit-inner-spin-button {
    appearance: none;
  }

  .stepper .number {
    width: 64px;
    border-radius: 12px;
  }

  .readout {
    font-size: var(--ui-text);
    font-variant-numeric: tabular-nums;
    color: var(--ui-accent-normal);
  }

  .track {
    margin-bottom: 8px;
  }

  .slider {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    padding: 0 6px;
  }

  .marks {
    position: relative;
    height: 28px;
  }

  .mark {
    position: absolute;
    top: 0;
    padding: 4px 6px;
    border: none;
    background: none;
    color: var(--ui-global-dark-foreground);
    font: inherit;
    font-size: var(--ui-text-small);
    white-space: nowrap;
  }

  .read-by {
    margin: 0 0 10px;
    font-size: var(--ui-text-small);
    color: var(--ui-global-dark-foreground);
  }

  .note {
    margin: 0 0 10px;
    font-size: var(--ui-text-small);
    color: var(--ui-status-warning);
  }
</style>
