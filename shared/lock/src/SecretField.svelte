<!-- A passphrase field, as the lock screen and the greeters take one: Ctrl+U
     clears it, an optional PIN pad types into it, and a fixed-length PIN
     enters itself. The parent owns the form, so Enter submits it. -->
<script lang="ts">
  import { useKeyboardStandIns } from "@domicile-svelte/svelte";

  import PinPad, { type PadKey } from "./PinPad.svelte";

  let {
    value = $bindable(""),
    field = $bindable(),
    label,
    placeholder = label,
    pending = false,
    pinPad = false,
    pinLength = 0,
    enterLabel,
    autocomplete = "current-password",
    describedby,
    onenter,
    ontap,
  }: {
    value?: string;
    /** The input, for the parent to focus; null once it unmounts. */
    field?: HTMLInputElement | null;
    label: string;
    placeholder?: string;
    /** Read-only while the passphrase is checked. Not disabled: that loses the focus. */
    pending?: boolean;
    /** Digit keys under the field, for a touchscreen; the on-screen keyboard gives way to them. */
    pinPad?: boolean;
    /** Enter as soon as the passphrase is this long; 0 waits for Enter. */
    pinLength?: number;
    /** The pad's Enter key, read aloud. */
    enterLabel?: string;
    autocomplete?: "current-password" | "one-time-code" | "off";
    describedby?: string;
    /** The pad's Enter, or a fixed-length PIN reached its length. Enter on a keyboard submits the parent's form. */
    onenter: () => void;
    /** Each PIN pad key pressed, such as for a vibration. */
    ontap?: () => void;
  } = $props();

  const id = $props.id();
  const standIns = useKeyboardStandIns();
  let focused = $state(false);
  $effect(() => {
    if (pinPad && focused) {
      return standIns?.take();
    }
  });

  const complete = () => {
    if (pinLength > 0 && value.length === pinLength) {
      onenter();
    }
  };

  const padKey = (key: PadKey) => {
    if (pending) {
      return;
    }
    ontap?.();
    if (key === "enter") {
      onenter();
    } else if (key === "erase") {
      value = value.slice(0, -1);
    } else {
      value += key;
      complete();
    }
  };

  // As in swaylock and a terminal's password prompt.
  const clear = (event: KeyboardEvent) => {
    const { ctrlKey, altKey, shiftKey, metaKey, key } = event;
    if (ctrlKey && !altKey && !shiftKey && !metaKey && key.toLowerCase() === "u") {
      event.preventDefault();
      if (!pending) {
        value = "";
      }
    }
  };
</script>

<label class="visually-hidden" for={id}>{label}</label>
<input
  bind:this={field}
  bind:value
  oninput={complete}
  onkeydown={clear}
  onfocus={() => (focused = true)}
  onblur={() => (focused = false)}
  {id}
  type="password"
  inputmode={pinPad ? "none" : undefined}
  {autocomplete}
  placeholder={pending ? "Checking…" : placeholder}
  readonly={pending}
  aria-describedby={describedby}
/>
{#if pinPad}
  <PinPad onkey={padKey} {enterLabel} />
{/if}

<style>
  input {
    width: min(320px, 80vw);
    padding: 10px 14px;
    border: 2px solid var(--ui-global-light-background);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text-title);
    text-align: center;
    outline: none;
  }

  input:focus-visible {
    border-color: var(--ui-accent-normal);
  }

  input:read-only {
    opacity: 0.6;
  }
</style>
