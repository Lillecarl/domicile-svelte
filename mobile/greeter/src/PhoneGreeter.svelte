<!-- The login screen on a phone: the greeter above the on-screen keyboard,
     which types into its fields. With `pinPad`, a passphrase field gets the
     lock screen's PIN pad instead. With `pinLength` set, a passphrase of that
     length logs in with no Enter. -->
<script lang="ts">
  import { watchShellOptions } from "@domicile-desktop/sdk/options";
  import Greeter from "@domicile-svelte/greeter";
  import { type PadKey, PinPad } from "@domicile-svelte/lock";
  import { ScreenKeyboard } from "@domicile-svelte/screen-keyboard";
  import { useDomicile } from "@domicile-svelte/svelte";

  import { options } from "./options";

  const domicile = useDomicile();
  let keyboardHeight = $state(0);
  let pinPad = $state(options.pinPad.default);
  let pinLength = $state(options.pinLength.default);
  let keyboardLanguage = $state(options.keyboardLanguage.default);
  let keyboardLongPress = $state(options.keyboardLongPressMs.default);
  $effect(() =>
    watchShellOptions(domicile, options, (values) => {
      pinPad = values.pinPad;
      pinLength = values.pinLength;
      keyboardLanguage = values.keyboardLanguage;
      keyboardLongPress = values.keyboardLongPressMs;
    }),
  );

  // The passphrase field that has the focus, which the PIN pad types into.
  let secret = $state<HTMLInputElement>();
  const refocused = () => {
    const field = document.activeElement;
    secret = field instanceof HTMLInputElement && field.type === "password" ? field : undefined;
  };
  const showPad = $derived(pinPad && secret !== undefined);
  let padHeight = $state(0);

  const padKey = (key: PadKey) => {
    const field = secret;
    if (field === undefined || field.readOnly) {
      return;
    }
    if (key === "enter") {
      field.form?.requestSubmit();
      return;
    }
    field.value = key === "erase" ? field.value.slice(0, -1) : field.value + key;
    // As typing does: the greeter's binding and `typed` below both hear it.
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const typed = (event: Event) => {
    const field = event.target;
    if (
      field instanceof HTMLInputElement &&
      field.type === "password" &&
      pinLength > 0 &&
      field.value.length === pinLength
    ) {
      field.form?.requestSubmit();
    }
  };
</script>

<!-- A focus change settles before focusout ends, so read it a task later. -->
<svelte:document oninput={typed} onfocusin={refocused} onfocusout={() => setTimeout(refocused)} />

<Greeter bottom={showPad ? padHeight : keyboardHeight} />
{#if showPad}
  <div class="pin" bind:clientHeight={padHeight}>
    <PinPad onkey={padKey} enterLabel="Log in" />
  </div>
{/if}
<div class="keyboard">
  <ScreenKeyboard
    bind:height={keyboardHeight}
    suppressed={showPad}
    passwordPage={pinPad ? "digits" : "letters"}
    language={keyboardLanguage}
    longPress={keyboardLongPress}
  />
</div>

<style>
  /* The engine's default face is a serif, and a page that names none gets it.
     The icons are Nerd Font glyphs, which the sans face lacks. */
  :global(html) {
    --ui-font: system-ui, sans-serif, "Hack Nerd Font";
    font-family: var(--ui-font);
  }

  /* A button takes the engine's own face, not the page's, so its icon glyph
     would have no font. */
  :global(button) {
    font-family: inherit;
  }

  .pin {
    position: fixed;
    inset: auto 0 0;
    z-index: 10;
    display: flex;
    justify-content: center;
    padding: 16px 0 32px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
  }

  .keyboard {
    position: fixed;
    inset: auto 0 0;
    z-index: 10;
  }
</style>
