<!-- The login screen on a phone: the greeter above the on-screen keyboard,
     which types into its fields. With `pinLength` set, a passphrase of that
     length logs in with no Enter. -->
<script lang="ts">
  import { watchShellOptions } from "@domicile-desktop/sdk/options";
  import Greeter from "@domicile-svelte/greeter";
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

<svelte:document oninput={typed} />

<Greeter bottom={keyboardHeight} />
<div class="keyboard">
  <ScreenKeyboard
    bind:height={keyboardHeight}
    passwordPage={pinPad ? "digits" : "letters"}
    language={keyboardLanguage}
    longPress={keyboardLongPress}
  />
</div>

<style>
  /* The engine's default face is a serif, and a page that names none gets it.
     The icons are Nerd Font glyphs, which the sans face lacks. */
  :global(html) {
    font-family: system-ui, sans-serif, "Hack Nerd Font";
  }

  /* A button takes the engine's own face, not the page's, so its icon glyph
     would have no font. */
  :global(button) {
    font-family: inherit;
  }

  .keyboard {
    position: fixed;
    inset: auto 0 0;
    z-index: 10;
  }
</style>
