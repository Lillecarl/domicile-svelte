<!-- The desk's on-screen keyboard: while it is mounted the shell is the seat's
     input method, and it shows for a focused editor that takes text. See
     domicile's docs/architecture/TEXT-INPUT.md#on-screen-keyboard. -->
<script lang="ts">
  import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";

  import { tapFeedback } from "./haptics";
  import { firstPage, type Key, layoutOf, type Page } from "./layouts";
  import { afterLetter, cased, type Shift, shiftFor, shiftPressed } from "./typing";

  let {
    height = $bindable(0),
    passwordPage = "letters",
  }: {
    /** How much of the screen it covers from the bottom, 0 while hidden. */
    height?: number;
    /** The page a password field opens on: "digits" for a PIN; its ABC key goes to the letters. */
    passwordPage?: Page;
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
    dismissed = true;
  };
  const shown = $derived(field?.enabled === true && !dismissed);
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

  const layout = $derived(layoutOf(page, field?.purpose ?? "normal"));

  const failed = (what: string) => (error: unknown) => console.error(`[screen-keyboard] ${what}`, error);

  const typeText = (text: string) => {
    keyboard
      .typeOnScreen({ commit: page === "letters" ? cased(text, shift) : text })
      .then((result) => result.match({ Ok: () => undefined, Err: failed("type") }))
      .catch(failed("type"));
    shift = afterLetter(shift);
  };

  const tap = (key: string) => {
    keyboard
      .tapOnScreen(key)
      .then((result) => result.match({ Ok: () => undefined, Err: failed(`tap ${key}`) }))
      .catch(failed(`tap ${key}`));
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
  const release = () => {
    clearTimeout(repeat);
    repeat = undefined;
  };
  const down = (event: PointerEvent, key: Key) => {
    // The editor keeps the keyboard focus.
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    tapFeedback(dbus);
    press(key);
    if (key.kind === "tap" && key.repeats === true) {
      const again = () => {
        press(key);
        repeat = setTimeout(again, 60);
      };
      repeat = setTimeout(again, 400);
    }
  };
  $effect(() => release);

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
  <div class="keyboard" role="group" aria-label="On-screen keyboard" bind:clientHeight={drawn}>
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
            onpointerup={release}
            onpointercancel={release}
            oncontextmenu={(event) => event.preventDefault()}
          >
            {labelOf(key)}
          </button>
        {/each}
      </div>
    {/each}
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

  .wide {
    font-size: 16px;
    background: var(--ui-global-normal-background);
  }

  .on {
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
