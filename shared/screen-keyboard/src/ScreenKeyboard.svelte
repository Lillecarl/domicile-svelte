<!-- The desk's on-screen keyboard: while it is mounted the shell is the seat's
     input method, and it shows for a focused editor that takes text. See
     domicile's docs/architecture/TEXT-INPUT.md#on-screen-keyboard. -->
<script lang="ts">
  import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
  import {
    type Cancel,
    fromListening,
    listen,
    offsetIn,
    pointerAt,
    rectOf,
    rightOf,
    useDomicile,
    useKeyboardStandIns,
    useTimers,
  } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";

  import {
    dismissed,
    glyphOf,
    heard as fieldHeard,
    hiddenFor,
    initialBoard,
    labelOf,
    paged,
    shiftTapped,
    typed,
  } from "./board";
  import { tapFeedback } from "./feedback";
  import { type Key, type Language, layoutOf, type Page, pickAt, popupPlace } from "./layouts";
  import { suggests, wordBefore } from "./predict";
  import { afterLetter, markAfterPick, tappedAsText, textBefore, wordDeletion } from "./typing";

  const {
    onheight,
    passwordPage = "letters",
    language = "english",
    longPress = 300,
    suppressed = false,
    keysOnly = false,
    returnAsNewline = false,
    complete,
    onword,
    forgetting,
    deleteWords = true,
    markReplacesSpace = true,
  }: {
    /**
     * Told how much of the screen it covers from the bottom, 0 while hidden, and whether a text
     * field has it, not `keysOnly`, each time that changes.
     */
    onheight?: (height: number, field: boolean) => void;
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
    /**
     * Return commits a new line through the field instead of a key press, so the field's input
     * method gets it: an Android app's turns it into the field's action, as search or go.
     */
    returnAsNewline?: boolean;
    /**
     * Words for the text before the cursor, best first: ones that finish the word being typed,
     * or with nothing typed the words that may come next. Without it the keyboard suggests nothing.
     */
    complete?: (before: string) => readonly string[];
    /**
     * Told each word finished in a field that takes suggestions, and the text before it,
     * to learn it; never a password's.
     */
    onword?: (word: string, before: string) => void;
    /**
     * What holding a suggestion offers: a choice for each way to forget the
     * word, none for a word that was not learned. Without it a hold takes the
     * word as a tap does.
     */
    forgetting?: (word: string) => readonly { readonly label: string; readonly forget: () => void }[];
    /** Whether a held backspace deletes whole words, in a field that says its text. */
    deleteWords?: boolean;
    /** Whether a mark typed right after a picked word takes the place of the space the pick added. */
    markReplacesSpace?: boolean;
  } = $props();

  const { keyboard, dbus } = useDomicile();
  const heard = listen(fromListening(() => keyboard.screen(), "the on-screen keyboard's editor"));
  const field = $derived<KeyboardField | undefined>(heard.current);

  let board = $state.raw(initialBoard);
  const { page, shift } = $derived(board);
  /** Hide it until the next editor, as the hide key does. */
  export const hide = () => {
    board = hiddenFor(board, field);
  };
  const typing = $derived(field?.enabled === true);
  // A field that draws its own keys, such as a PIN pad, has them instead.
  const standIns = useKeyboardStandIns();
  const shown = $derived((typing || keysOnly) && !board.dismissed && !suppressed && standIns?.active !== true);
  let drawn = $state(0);
  const height = $derived(shown ? drawn : 0);
  $effect(() => onheight?.(height, typing));

  $effect(() => {
    board = fieldHeard(
      untrack(() => board),
      field,
      passwordPage,
    );
  });

  const layout = $derived(layoutOf(page, field?.purpose ?? "normal", language));

  // The strip shows for every field that takes suggestions, empty or not, so
  // the keyboard keeps its height as the words come and go.
  const suggesting = $derived(complete !== undefined && typing && field !== undefined && suggests(field));
  const before = $derived(suggesting && field !== undefined ? (textBefore(field) ?? "") : "");
  const current = $derived(wordBefore(before));
  const beforeCurrent = $derived(before.slice(0, before.length - current.length));
  const suggestions = $derived(suggesting ? (complete?.(before) ?? []) : []);
  /** A character after a word that ends it. */
  const ENDS_WORD = /^[\s.,!?;:]/u;

  const failed = (what: string) => (error: unknown) =>
    console.error(
      `[screen-keyboard] ${what}:`,
      error instanceof Error || typeof (error as { message?: unknown })?.message === "string"
        ? (error as { message: string }).message
        : String(error),
    );

  const tap = (key: string) => {
    keyboard
      .tapOnScreen(key)
      .then((result) => result.match({ Ok: () => undefined, Err: failed(`tap ${key}`) }))
      .catch(failed(`tap ${key}`));
  };

  // The space a pick typed, until anything else is typed: a mark then replaces it.
  let afterPick = false;
  const edit = (change: { delete?: [number, number]; commit?: string }, what: string) => {
    keyboard
      .typeOnScreen(change)
      .then((result) => result.match({ Ok: () => undefined, Err: failed(what) }))
      .catch(failed(what));
  };

  const typeText = (text: string) => {
    const mark = afterPick && typing && markReplacesSpace ? markAfterPick(text, before) : undefined;
    afterPick = false;
    if (mark !== undefined) {
      edit({ delete: [mark.delete, 0], commit: mark.commit }, "type");
      return;
    }
    if (suggesting && current !== "" && ENDS_WORD.test(text)) {
      onword?.(current, beforeCurrent);
    }
    const [commit, after] = typed(board, text);
    board = after;
    if (typing) {
      edit({ commit }, "type");
    } else {
      // The compositor types a single character with the Shift it needs.
      for (const character of commit) {
        tap(character);
      }
    }
  };

  /** The word being typed becomes `word`, and a space follows. */
  const take = (word: string) => {
    board = { ...board, shift: afterLetter(board.shift) };
    onword?.(word, beforeCurrent);
    edit({ delete: [new TextEncoder().encode(current).length, 0], commit: `${word} ` }, "suggestion");
    afterPick = true;
  };

  const press = (key: Key) => {
    if (key.kind !== "text") afterPick = false;
    switch (key.kind) {
      case "text":
        typeText(key.text);
        return;
      case "tap": {
        const text = typing ? tappedAsText(key.key, returnAsNewline) : undefined;
        if (text === undefined) {
          tap(key.key);
        } else {
          typeText(text);
        }
        return;
      }
      case "shift":
        board = shiftTapped(board, performance.now());
        return;
      case "page":
        board = paged(board, key.to);
        return;
    }
  };

  // A held repeating key presses again after a pause, then quickly. A held
  // backspace in a field that says its text then deletes whole words (Stevia's
  // timing: docs/design/keyboard-prior-art.md).
  const WORDS_AFTER = 700;
  const WORD_EVERY = 150;
  const timers = useTimers();
  const repeat = timers.slot();
  const stopRepeat = () => repeat.cancel();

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
    timer: Cancel | undefined;
    popup: { choices: readonly string[]; selected: number } | undefined;
  };
  // Raw: the timer compares the key it was set for, which a proxy would not equal.
  let held = $state.raw<Held>();
  let surface = $state<HTMLElement>();
  let boardWidth = $state(0);
  const cells = $state<HTMLElement[]>([]);

  const commit = (holding: Held) => {
    holding.timer?.();
    held = undefined;
    typeText(
      holding.popup === undefined
        ? holding.key.text
        : (holding.popup.choices[holding.popup.selected] ?? holding.key.text),
    );
  };
  const drop = () => {
    if (held !== undefined) {
      held.timer?.();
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
      const at = surface === undefined ? rectOf(target) : offsetIn(rectOf(surface), rectOf(target));
      const more = key.more;
      held = {
        key,
        pointer: event.pointerId,
        box: { x: at.left, y: at.top, width: at.width, height: at.height },
        timer:
          more === undefined
            ? undefined
            : timers.after(longPress, () => {
                if (held?.key === key && held.popup === undefined) {
                  held = { ...held, popup: { choices: more, selected: 0 } };
                  tapFeedback(dbus);
                }
              }),
        popup: undefined,
      };
      return;
    }
    press(key);
    if (key.kind === "tap" && key.repeats === true) {
      const since = performance.now();
      const again = () => {
        if (
          key.key === "BackSpace" &&
          deleteWords &&
          typing &&
          field?.surrounding !== undefined &&
          performance.now() - since >= WORDS_AFTER
        ) {
          const bytes = wordDeletion(textBefore(field) ?? "");
          if (bytes > 0) edit({ delete: [bytes, 0] }, "delete word");
          repeat.start(WORD_EVERY, again);
          return;
        }
        press(key);
        repeat.start(60, again);
      };
      repeat.start(400, again);
    }
  };
  const move = (event: PointerEvent) => {
    if (held?.popup !== undefined && held.pointer === event.pointerId) {
      const selected = pickAt(
        pointerAt(event).x,
        cells.map((cell) => {
          const box = rectOf(cell);
          return { left: box.left, right: rightOf(box) };
        }),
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

  /**
   * A suggestion is taken when it is let go: held for `longPress` ms, the
   * strip offers to forget it instead, until the text changes.
   */
  let pressed = $state.raw<{ word: string; pointer: number; timer: Cancel | undefined }>();
  let offered = $state.raw<{
    word: string;
    before: string;
    choices: readonly { readonly label: string; readonly forget: () => void }[];
  }>();
  const offering = $derived(offered?.before === before ? offered : undefined);
  const pressSuggestion = (event: PointerEvent, word: string) => {
    // The editor keeps the keyboard focus.
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    tapFeedback(dbus);
    pressed?.timer?.();
    pressed = {
      word,
      pointer: event.pointerId,
      timer:
        forgetting === undefined
          ? undefined
          : timers.after(longPress, () => {
              if (pressed?.word !== word) return;
              pressed = undefined;
              offered = { word, before, choices: forgetting(word) };
              tapFeedback(dbus);
            }),
    };
  };
  const letSuggestionGo = (event: PointerEvent) => {
    if (pressed?.pointer !== event.pointerId) return;
    const { word, timer } = pressed;
    timer?.();
    pressed = undefined;
    take(word);
  };
  const dropSuggestion = () => {
    pressed?.timer?.();
    pressed = undefined;
  };
  $effect(() => dropSuggestion);
  /** A tap on the forget row, which keeps the editor's focus. */
  const answer = (event: PointerEvent, then: () => void) => {
    event.preventDefault();
    tapFeedback(dbus);
    offered = undefined;
    then();
  };

  /** A popup cell's width: at least a key's, so a finger can pick one. */
  const CELL = 40;
  const popupBox = $derived.by(() => {
    if (held?.popup === undefined) {
      return undefined;
    }
    const cell = Math.max(held.box.width, CELL);
    const { left, reversed } = popupPlace(held.box.x + held.box.width / 2, cell, held.popup.choices.length, boardWidth);
    return { left, reversed, top: held.box.y - held.box.height - 8, cell, height: held.box.height };
  });
</script>

{#if shown}
  <div
    class="keyboard"
    data-keeps-popups
    role="group"
    aria-label="On-screen keyboard"
    bind:clientHeight={drawn}
    bind:clientWidth={boardWidth}
    bind:this={surface}
  >
    <button
      class="hide"
      aria-label="Hide the keyboard"
      onpointerdown={(event) => {
        event.preventDefault();
        board = dismissed(board);
      }}
    >
      ⌄
    </button>
    {#if suggesting && offering !== undefined}
      <div class="suggestions forget" role="group" aria-label="Forget {offering.word}">
        <span class="asked">
          {offering.choices.length === 0
            ? `“${offering.word}” is not learned`
            : offering.choices.length === 1
              ? `“${offering.word}”`
              : `Forget “${offering.word}”`}
        </span>
        {#each offering.choices as choice (choice.label)}
          <button class="suggestion choice-button" onpointerdown={(event) => answer(event, choice.forget)}>
            {choice.label}
          </button>
        {/each}
        <button class="suggestion keep" aria-label="Keep it" onpointerdown={(event) => answer(event, () => undefined)}>
          ✕
        </button>
      </div>
    {:else if suggesting}
      <div class="suggestions">
        {#each suggestions as word (word)}
          <button
            class="suggestion"
            onpointerdown={(event) => pressSuggestion(event, word)}
            onpointerup={letSuggestionGo}
            onpointercancel={dropSuggestion}
            oncontextmenu={(event) => event.preventDefault()}
          >
            {word}
          </button>
        {/each}
      </div>
    {/if}
    {#each layout as row (row)}
      <div class="row fixed-text">
        {#each row as key (key)}
          <button
            class={["key", { wide: key.kind !== "text", on: key.kind === "shift" && shift !== "off" }]}
            aria-label={key.kind === "shift" ? "Shift" : key.kind === "tap" ? key.key : undefined}
            aria-pressed={key.kind === "shift" ? shift !== "off" : undefined}
            style:flex-grow={key.width ?? 1}
            onpointerdown={(event) => down(event, key)}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={cancel}
            oncontextmenu={(event) => event.preventDefault()}
          >
            {labelOf(board, key)}
            {#if key.kind === "text" && key.corners !== undefined}
              <span class="corner left" aria-hidden="true">{key.corners[0]}</span>
              <span class="corner right" aria-hidden="true">{key.corners[1]}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/each}
    {#if held !== undefined && popupBox !== undefined && held.popup !== undefined}
      <div
        class={["popup fixed-text", { reversed: popupBox.reversed }]}
        style:left="{popupBox.left}px"
        style:top="{popupBox.top}px"
        style:height="{popupBox.height}px"
      >
        {#each held.popup.choices as choice, at (choice)}
          <span
            class={["choice", { selected: at === held.popup.selected }]}
            style:width="{popupBox.cell}px"
            bind:this={cells[at]}
          >
            {glyphOf(board, choice)}
          </span>
        {/each}
      </div>
    {:else if held !== undefined && held.key.text !== " "}
      <div
        class="preview fixed-text"
        style:left="{held.box.x}px"
        style:top="{held.box.y - held.box.height - 8}px"
        style:width="{held.box.width}px"
        style:height="{held.box.height}px"
      >
        {glyphOf(board, held.key.text)}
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

  .suggestions {
    display: flex;
    height: 40px;
  }

  .suggestion {
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
    border: none;
    border-radius: 6px;
    background: none;
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .forget {
    align-items: center;
    gap: 4px;
  }

  .asked {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    padding: 0 4px;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A choice keeps its whole name; the question shortens first. */
  .choice-button {
    flex: 0 0 auto;
    height: 100%;
    padding: 0 8px;
    background: var(--ui-global-light-background);
  }

  .keep {
    flex: 0 0 32px;
  }

  .suggestion:active {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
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
    font-size: var(--ui-text-heading);
  }

  /* A phone on its side: the text typed into keeps some of the height. */
  @media (orientation: landscape) and (max-height: 500px) {
    .keyboard {
      gap: 4px;
      padding-bottom: 4px;
    }

    .suggestions {
      height: 32px;
    }

    .key {
      height: 36px;
    }
  }

  .key:active {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .corner {
    position: absolute;
    top: 3px;
    font-size: var(--ui-text-small);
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
    font-size: var(--ui-text-title);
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
    box-shadow: var(--ui-shadow-sm);
    pointer-events: none;
    font-size: var(--ui-text-display);
  }

  .preview {
    align-items: center;
    justify-content: center;
  }

  .popup.reversed {
    flex-direction: row-reverse;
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
