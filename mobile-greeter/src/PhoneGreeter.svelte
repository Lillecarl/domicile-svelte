<!-- The login screen on a phone: the greeter above the on-screen keyboard,
     which types into its fields. -->
<script lang="ts">
  import Greeter from "@domicile-svelte/greeter";
  import { ScreenKeyboard } from "@domicile-svelte/screen-keyboard";

  let keyboardHeight = $state(0);
</script>

<Greeter bottom={keyboardHeight} />
<div class="keyboard">
  <ScreenKeyboard bind:height={keyboardHeight} />
</div>

<style>
  .keyboard {
    position: fixed;
    inset: auto 0 0;
    z-index: 10;
  }
</style>
