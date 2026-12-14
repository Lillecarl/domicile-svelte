<!--
  The keybindings, to learn them: a keyboard drawn in the layout the desktop
  types on, whose keys light up with what they do, and a list to search. With
  no modifier held every bound key lights up; holding Meta, Shift, Ctrl or
  Alt, or clicking one to pin it, shows the chords with exactly those. A chord
  the shell grabs, pressed while this is open, is shown rather than run
  (`heard`). Escape, or focus leaving, closes.
-->
<script lang="ts">
  import { useDomicile } from "@domicile-svelte/svelte";
  import { SvelteSet } from "svelte/reactivity";

  import {
    type Binding,
    firesWith,
    type Group,
    matching,
    MODIFIERS,
    type Modifier,
    onKeys,
    partsOf,
    shownChord,
  } from "./binding";
  import { capOf, keyboardFor, keysymOf, MODIFIER_KEYS, readLayout, US_LAYOUT } from "./keyboard";

  const {
    bindings,
    onclose,
  }: {
    bindings: readonly Binding[];
    onclose: () => void;
  } = $props();

  const id = $props.id();
  const { windows } = useDomicile();

  const held = new SvelteSet<Modifier>();
  const pinned = new SvelteSet<Modifier>();
  let query = $state("");
  let picked = $state<readonly Binding[]>([]);
  // bind:this sets null, not undefined, when the field goes.
  let input = $state<HTMLInputElement | null>();
  // What each key types on the desktop's layout. The engine answers from the
  // keymap the compositor sent; US until it does, or where it cannot.
  let layout = $state<ReadonlyMap<string, string>>(US_LAYOUT);

  const modifiers = $derived<ReadonlySet<Modifier>>(held.size > 0 ? held : pinned);
  const bound = $derived(onKeys(bindings, modifiers));
  const keyboard = $derived(keyboardFor(layout.has("IntlBackslash")));
  const listed = $derived(
    matching(bindings, query).filter((binding) => modifiers.size === 0 || firesWith(binding, modifiers)),
  );

  /** A chord the shell grabs was pressed: show what it does. */
  export const heard = (chord: string) => {
    picked = bindings.filter((binding) => binding.chord === chord);
  };

  $effect(() => {
    readLayout()
      .then((read) => {
        layout = read ?? US_LAYOUT;
      })
      .catch((error: unknown) => console.error("[keybinds] reading the layout", error));
  });

  // A page has the keyboard until the shell takes it.
  $effect(() => {
    if (input !== undefined && input !== null) {
      windows.focusShell();
      input.focus();
    }
  });

  const MODIFIER_NAMES: Readonly<Record<string, Modifier>> = {
    Alt: "Alt",
    Control: "Ctrl",
    Meta: "Meta",
    OS: "Meta",
    Shift: "Shift",
  };

  const keydown = (event: KeyboardEvent) => {
    const modifier = MODIFIER_NAMES[event.key];
    if (modifier !== undefined) {
      held.add(modifier);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onclose();
    }
  };

  const keyup = (event: KeyboardEvent) => {
    const modifier = MODIFIER_NAMES[event.key];
    if (modifier !== undefined) {
      held.delete(modifier);
    }
  };

  const toggle = (modifier: Modifier) => {
    if (pinned.has(modifier)) {
      pinned.delete(modifier);
    } else {
      pinned.add(modifier);
    }
  };

  const focusout = (event: FocusEvent) => {
    const to = event.relatedTarget;
    if (!(to instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(to))) {
      held.clear();
      onclose();
    }
  };

  const COLORS: Readonly<Record<Group, string>> = {
    Apps: "var(--palette-green)",
    Desktop: "var(--palette-yellow)",
    Focus: "var(--palette-blue)",
    Media: "var(--palette-magenta-bright)",
    Move: "var(--palette-orange)",
    Stacks: "var(--palette-cyan)",
    Windows: "var(--palette-red)",
    Workspaces: "var(--palette-magenta)",
  };

  const isPicked = (on: readonly Binding[]) => on.some((binding) => picked.includes(binding));
</script>

<div
  class="explorer"
  role="dialog"
  aria-label="Keybindings"
  tabindex="-1"
  onkeydown={keydown}
  onkeyup={keyup}
  onfocusout={focusout}
>
  <header>
    {#each MODIFIERS as modifier (modifier)}
      <button
        class="modifier"
        class:on={modifiers.has(modifier)}
        aria-pressed={pinned.has(modifier)}
        tabindex="-1"
        onclick={() => toggle(modifier)}
      >
        {modifier}
      </button>
    {/each}
    <label class="hidden" for="{id}-search">Search the keybindings</label>
    <input
      bind:this={input}
      bind:value={query}
      id="{id}-search"
      placeholder="Search, or hold a modifier"
      spellcheck="false"
    />
  </header>

  <p class="picked" aria-live="polite">
    {#each picked as binding (binding)}
      <span class="chord">
        <kbd>{shownChord(binding.chord)}</kbd>
        <span style:color={COLORS[binding.group]}>{binding.label}</span>
      </span>
    {:else}
      Point at a key, hold Meta, Shift, Ctrl or Alt, or press a chord, to see what it does.
    {/each}
  </p>

  <div class="keyboard">
    <!-- By the key itself: an ISO keyboard has Enter twice. -->
    {#each keyboard as keys (keys)}
      <div class="row">
        {#each keys as key (key)}
          {@const on = bound.get(keysymOf(key, layout) ?? "") ?? []}
          {@const modifier = MODIFIER_KEYS[key.code]}
          {@const first = on[0]}
          <button
            class="key"
            class:bound={first !== undefined}
            class:held={modifier !== undefined && modifiers.has(modifier)}
            class:picked={isPicked(on)}
            style:--width={key.width ?? 1}
            style:--color={first === undefined ? undefined : COLORS[first.group]}
            title={on.map(({ chord, label }) => `${shownChord(chord)}: ${label}`).join("\n")}
            tabindex="-1"
            onpointerenter={() => {
              if (on.length > 0) {
                picked = on;
              }
            }}
            onclick={() => {
              if (modifier !== undefined) {
                toggle(modifier);
              }
            }}
          >
            <span class="cap">{capOf(key, layout)}</span>
            {#if first}<span class="what">{on.length === 1 ? first.label : `${on.length} chords`}</span>{/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>

  <ul class="list">
    <!-- By the binding, not its chord: two tables may bind one chord. -->
    {#each listed as binding (binding)}
      <li>
        <button
          class:picked={picked.includes(binding)}
          tabindex="-1"
          onpointerenter={() => (picked = [binding])}
          onclick={() => {
            const parts = partsOf(binding.chord);
            pinned.clear();
            for (const modifier of parts.modifiers) {
              pinned.add(modifier);
            }
            picked = [binding];
          }}
        >
          <kbd>{shownChord(binding.chord)}</kbd>
          <span class="label">{binding.label}</span>
          <span class="group" style:color={COLORS[binding.group]}>{binding.group}</span>
        </button>
      </li>
    {:else}
      <li class="none">Nothing bound matches.</li>
    {/each}
  </ul>
</div>

<style>
  .explorer {
    /* Every row is 15 keys wide, with up to 14 gaps. */
    /* 60px holds a nine-letter word, such as Workspace, on one line. */
    --unit: min(60px, calc((100cqw - 132px) / 15));
    /* A key's binding wraps to this many lines, and a key is as tall as its
       cap and those lines, so no key has room to spare. */
    --lines: 3;
    --line: 10px;
    --cap: 14px;
    position: fixed;
    top: 50%;
    left: 50%;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(calc(var(--unit) * 15 + 100px), calc(100cqw - 32px));
    max-height: calc(100cqh - 64px);
    padding: 14px;
    translate: -50% -50%;
    border: 2px solid var(--ui-accent-normal);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    box-shadow: var(--ui-shadow-xl);
    box-sizing: border-box;
    font: 13px var(--ui-font);
    color: var(--ui-global-normal-foreground);
  }

  header {
    display: flex;
    gap: 6px;
  }

  button {
    border: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .modifier {
    padding: 4px 10px;
    border-radius: 6px;
    background: var(--ui-global-light-background);
  }

  .modifier.on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  input {
    flex: 1;
    padding: 4px 10px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 6px;
    background: var(--ui-global-dark-background);
    color: inherit;
    font: inherit;
    outline: none;
  }

  input:focus-visible {
    border-color: var(--ui-accent-normal);
  }

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .picked {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    align-items: center;
    min-height: 24px;
    margin: 0;
    color: var(--palette-gray);
  }

  .chord {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  kbd {
    padding: 1px 6px;
    border: 1px solid var(--ui-border-normal);
    border-radius: 4px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    white-space: nowrap;
  }

  .keyboard {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: none;
  }

  .row {
    display: flex;
    gap: 4px;
  }

  .key {
    display: flex;
    flex: none;
    flex-direction: column;
    width: calc(var(--unit) * var(--width) + 4px * (var(--width) - 1));
    /* Padding, border, cap, gap and the binding's lines. */
    height: calc(3px * 2 + 1px * 2 + var(--cap) + 2px + var(--line) * var(--lines));
    gap: 2px;
    padding: 3px 4px;
    border: 1px solid var(--ui-global-light-background);
    border-radius: 6px;
    background: var(--ui-global-dark-background);
    text-align: left;
    overflow: hidden;
  }

  .key.bound {
    border-color: var(--color);
    background: color-mix(in srgb, var(--color) 18%, var(--ui-global-dark-background));
  }

  .key.held {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .key.picked {
    background: color-mix(in srgb, var(--color) 45%, var(--ui-global-dark-background));
  }

  .cap {
    font-weight: bold;
    line-height: var(--cap);
  }

  .what {
    display: -webkit-box;
    overflow: hidden;
    font-size: 9px;
    line-height: var(--line);
    overflow-wrap: break-word;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--lines);
    line-clamp: var(--lines);
  }

  .list {
    flex: 1;
    min-height: 96px;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
  }

  .list button {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 4px 8px;
    border-radius: 6px;
    background: transparent;
    text-align: left;
  }

  .list button.picked {
    background: var(--ui-global-light-background);
  }

  .label {
    flex: 1;
  }

  .group {
    font-size: 11px;
  }

  .none {
    padding: 4px 8px;
    color: var(--palette-gray);
  }
</style>
