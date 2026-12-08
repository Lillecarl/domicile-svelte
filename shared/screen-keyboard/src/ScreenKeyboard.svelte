<!-- The desk's on-screen keyboard: while it is mounted the shell is the seat's
     input method, and it shows for a focused editor that takes text. See
     domicile's docs/architecture/TEXT-INPUT.md#on-screen-keyboard. -->
<script lang="ts">
  import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";

  import { tapFeedback } from "./haptics";
  import { firstPage, type Key, type Language, layoutOf, type Page, pickAt } from "./layouts";
  import { afterLetter, cased, type Shift, shiftFor, shiftPressed } from "./typing";

  let {
    height = $bindable(0),
    passwordPage = "letters",
    language = "english",
    longPress = 300,
    suppressed = false,
    keysOnly = false,
  }: {
    /** How much of the screen it covers from the bottom, 0 while hidden. */
    height?: number;
    /** The page a password field opens on: "digits" for a PIN; its ABC key goes to the letters. */
    passwordPage?: Page;
    /** The letters it types: "swedish" adds å, ä and ö. */
    language?: Language;
    /** How long a key is held before it offers its other characters, in ms. */
    longPress?: number;
    /** Hidden whatever the editor wants, such as while the desk is locked. */
    suppressed?: boolean;
    /**
     * Shown for an editor that tells no input method of its fields, such as an
     * Android app under Waydroid: each character goes as a key tap.
     */
    keysOnly?: boolean;
  } = $props();

  const { keyboard, dbus } = useDomicile();
  const heard = listen(fromListening(() => keyboard.screen(), "the on-screen keyboard's editor"));
  const field = $derived<KeyboardField | undefined>(heard.current);

  let page = $state<Page>("letters");
  let shift = $state<Shift>("off");
  let lastShift = 0;
  // Hidden by hand until the editor goes.
  let dismissed = $state(false);
  /** Hide it until the next editor, as the hide key does. */
  export const hide = () => {
    // With no editor open there is nothing to hide; dismissed then would hide
    // the next editor too, as Home did to an extension popup's first field.
    if (field?.enabled === true) {
      dismissed = true;
    }
  };
  const typing = $derived(field?.enabled === true);
  const shown = $derived((typing || keysOnly) && !dismissed && !suppressed);
  let drawn = $state(0);
  $effect(() => {
    height = shown ? drawn : 0;
  });

  // A new editor opens on its own page; each state of it may ask for a capital.
  let purpose = $state<KeyboardField["purpose"]>();
  $effect(() => {
    if (field === undefined) {
      return;
    }
    if (!field.enabled) {
      dismissed = false;
      purpose = undefined;
      return;
    }
    if (purpose !== field.purpose) {
      purpose = field.purpose;
      page = firstPage(field.purpose, passwordPage);
    }
    const next = field;
    // Only the editor's state runs this: shift pressed by hand stays.
    untrack(() => (shift = shiftFor(next, shift)));
  });

  const layout = $derived(layoutOf(page, field?.purpose ?? "normal", language));

  const failed = (what: string) => (error: unknown) => console.error(`[screen-keyboard] ${what}`, error);

  const tap = (key: string) => {
    keyboard
      .tapOnScreen(key)
      .then((result) => result.match({ Ok: () => undefined, Err: failed(`tap ${key}`) }))
      .catch(failed(`tap ${key}`));
  };

  const typeText = (text: string) => {
    const commit = page === "letters" ? cased(text, shift) : text;
    if (typing) {
      keyboard
        .typeOnScreen({ commit })
        .then((result) => result.match({ Ok: () => undefined, Err: failed("type") }))
        .catch(failed("type"));
    } else {
      // The compositor types a single character with the Shift it needs.
      for (const character of commit) {
        tap(character);
      }
    }
    shift = afterLetter(shift);
  };

  const press = (key: Key) => {
    switch (key.kind) {
      case "text":
        typeText(key.text);
        return;
      case "tap":
        tap(key.key);
        return;
      case "shift": {
        const at = performance.now();
        shift = shiftPressed(shift, at - lastShift < 400);
        lastShift = at;
        return;
      }
      case "page":
        page = key.to;
        shift = "off";
        return;
    }
  };

  // A held repeating key presses again after a pause, then quickly.
  let repeat: ReturnType<typeof setTimeout> | undefined;
  const stopRepeat = () => {
    clearTimeout(repeat);
    repeat = undefined;
  };

  /**
   * A text key types when it is let go, not when it is touched: held for
   * `longPress` ms it offers its other characters instead, and the one the
   * finger is on when it lets go is typed.
   */
  type Held = {
    key: Extract<Key, { kind: "text" }>;
    pointer: number;
    /** Where the key is, in the keyboard. */
    box: { x: number; y: number; width: number; height: number };
    timer: ReturnType<typeof setTimeout> | undefined;
    popup: { choices: readonly string[]; selected: number } | undefined;
  };
  // Raw: the timer compares the key it was set for, which a proxy would not equal.
  let held = $state.raw<Held>();
  let board = $state<HTMLElement>();
  let boardWidth = $state(0);
  let cells = $state<HTMLElement[]>([]);

  const commit = (holding: Held) => {
    clearTimeout(holding.timer);
    held = undefined;
    typeText(
      holding.popup === undefined
        ? holding.key.text
        : (holding.popup.choices[holding.popup.selected] ?? holding.key.text),
    );
  };
  const drop = () => {
    if (held !== undefined) {
      clearTimeout(held.timer);
      held = undefined;
    }
  };

  const down = (event: PointerEvent, key: Key) => {
    // The editor keeps the keyboard focus.
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    tapFeedback(dbus);
    // A second finger lets the first key go: fast typing overlaps presses.
    if (held !== undefined) {
      commit(held);
    }
    if (key.kind === "text") {
      const at = target.getBoundingClientRect();
      const origin = board?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const more = key.more;
      held = {
        key,
        pointer: event.pointerId,
        box: { x: at.left - origin.left, y: at.top - origin.top, width: at.width, height: at.height },
        timer:
          more === undefined
            ? undefined
            : setTimeout(() => {
                if (held?.key === key && held.popup === undefined) {
                  held = { ...held, popup: { choices: more, selected: 0 } };
                  tapFeedback(dbus);
                }
              }, longPress),
        popup: undefined,
      };
      return;
    }
    press(key);
    if (key.kind === "tap" && key.repeats === true) {
      const again = () => {
        press(key);
        repeat = setTimeout(again, 60);
      };
      repeat = setTimeout(again, 400);
    }
  };
  const move = (event: PointerEvent) => {
    if (held?.popup !== undefined && held.pointer === event.pointerId) {
      const selected = pickAt(
        event.clientX,
        cells.map((cell) => cell.getBoundingClientRect()),
      );
      if (selected !== held.popup.selected) {
        held = { ...held, popup: { ...held.popup, selected } };
      }
    }
  };
  const up = (event: PointerEvent) => {
    stopRepeat();
    if (held !== undefined && held.pointer === event.pointerId) {
      commit(held);
    }
  };
  const cancel = () => {
    stopRepeat();
    drop();
  };
  $effect(() => cancel);

  /** A popup cell's width: at least a key's, so a finger can pick one. */
  const CELL = 40;
  const popupBox = $derived.by(() => {
    if (held?.popup === undefined) {
      return undefined;
    }
    const cell = Math.max(held.box.width, CELL);
    const width = cell * held.popup.choices.length;
    const left = Math.min(
      Math.max(4, held.box.x + held.box.width / 2 - width / 2),
      Math.max(4, boardWidth - width - 4),
    );
    return { left, top: held.box.y - held.box.height - 8, cell, height: held.box.height };
  });
  /** A character as the key shows it: capital while shifted on the letters. */
  const glyph = (text: string) => (page === "letters" ? cased(text, shift) : text);

  const labelOf = (key: Key): string =>
    key.kind === "text"
      ? key.text === " "
        ? "space"
        : page === "letters"
          ? cased(key.text, shift)
          : key.text
      : key.kind === "shift"
        ? shift === "locked"
          ? "⇪"
          : "⇧"
        : key.label;
</script>

{#if shown}
  <div
    class="keyboard"
    data-keeps-popups
    role="group"
    aria-label="On-screen keyboard"
    bind:clientHeight={drawn}
    bind:clientWidth={boardWidth}
    bind:this={board}
  >
    <button
      class="hide"
      aria-label="Hide the keyboard"
      onpointerdown={(event) => {
        event.preventDefault();
        dismissed = true;
      }}
    >
      ⌄
    </button>
    {#each layout as row, index (index)}
      <div class="row">
        {#each row as key, at (at)}
          <button
            class="key"
            class:wide={key.kind !== "text"}
            class:on={key.kind === "shift" && shift !== "off"}
            style:flex-grow={key.width ?? 1}
            onpointerdown={(event) => down(event, key)}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={cancel}
            oncontextmenu={(event) => event.preventDefault()}
          >
            {labelOf(key)}
            {#if key.kind === "text" && key.corners !== undefined}
              <span class="corner left" aria-hidden="true">{key.corners[0]}</span>
              <span class="corner right" aria-hidden="true">{key.corners[1]}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/each}
    {#if held !== undefined && popupBox !== undefined && held.popup !== undefined}
      <div class="popup" style:left="{popupBox.left}px" style:top="{popupBox.top}px" style:height="{popupBox.height}px">
        {#each held.popup.choices as choice, at (at)}
          <span
            class="choice"
            class:selected={at === held.popup.selected}
            style:width="{popupBox.cell}px"
            bind:this={cells[at]}
          >
            {glyph(choice)}
          </span>
        {/each}
      </div>
    {:else if held !== undefined && held.key.text !== " "}
      <div
        class="preview"
        style:left="{held.box.x}px"
        style:top="{held.box.y - held.box.height - 8}px"
        style:width="{held.box.width}px"
        style:height="{held.box.height}px"
      >
        {glyph(held.key.text)}
      </div>
    {/if}
  </div>
{/if}

<style>
  .keyboard {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 18px 4px 8px;
    background: var(--ui-global-dark-background);
    border-top: 1px solid var(--ui-border-normal);
    touch-action: none;
    user-select: none;
  }

  .row {
    display: flex;
    gap: 4px;
  }

  .key {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    height: 54px;
    border: none;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: 20px;
  }

  .key:active {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .corner {
    position: absolute;
    top: 3px;
    font-size: 11px;
    line-height: 1;
    color: var(--ui-global-dark-foreground);
    pointer-events: none;
  }

  .corner.left {
    left: 4px;
  }

  .corner.right {
    right: 4px;
  }

  .key:active .corner {
    color: inherit;
  }

  .wide {
    font-size: 16px;
    background: var(--ui-global-normal-background);
  }

  .on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .preview,
  .popup {
    position: absolute;
    z-index: 1;
    display: flex;
    border-radius: 8px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    box-shadow: 0 2px 10px rgb(0 0 0 / 45%);
    pointer-events: none;
    font-size: 26px;
  }

  .preview {
    align-items: center;
    justify-content: center;
  }

  .choice {
    display: grid;
    place-items: center;
    border-radius: 8px;
  }

  .choice.selected {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .hide {
    position: absolute;
    top: 0;
    left: 50%;
    translate: -50% 0;
    width: 64px;
    height: 18px;
    padding: 0;
    border: none;
    background: none;
    color: var(--ui-global-dark-foreground);
    line-height: 1;
  }
</style>
