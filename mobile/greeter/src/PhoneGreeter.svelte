<!-- The login screen on a phone: the greeter above the on-screen keyboard,
     which types into its fields. With `pinPad`, a passphrase field draws the
     lock screen's PIN pad, and the keyboard gives way to it. With `pinLength`
     set, a passphrase of that length logs in with no Enter. -->
<script lang="ts">
  import { watchShellOptions } from "@domicile-desktop/sdk/options";
  import Greeter from "@domicile-svelte/greeter";
  import { ScreenKeyboard } from "@domicile-svelte/screen-keyboard";
  import { provideKeyboardStandIns, useDomicile } from "@domicile-svelte/svelte";

  import { options } from "./options";

  const domicile = useDomicile();
  provideKeyboardStandIns();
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
</script>

<Greeter bottom={keyboardHeight} {pinPad} {pinLength} />
<div class="keyboard">
  <ScreenKeyboard
    onheight={(height) => (keyboardHeight = height)}
    language={keyboardLanguage}
    longPress={keyboardLongPress}
  />
</div>

<style>
  .keyboard {
    position: fixed;
    inset: auto 0 0;
    z-index: var(--layer-bar);
  }
</style>
