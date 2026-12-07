<!--
  The lock screen. The compositor enforces the lock; this only covers the
  desktop and takes the passphrase. It covers the desktop until the
  compositor says it is unlocked, so a reloaded shell shows nothing first.
-->
<script lang="ts">
  import { fromListening, listen, now, useDomicile, watch } from "@domicile-svelte/svelte";
  import { onDestroy, type Snippet } from "svelte";

  import { holdApart } from "./inert";
  import { refusalText } from "./refusal";

  const {
    background,
    onunlock,
    onrefused,
    pinPad = false,
    pinLength = 0,
    children,
  }: {
    /**
     * An image URL, drawn whole in the middle on black, as swaylock's
     * `scaling = center` does; the clock and the field go below it.
     */
    background?: string;
    /** The desktop unlocked: give the keyboard back to a window. */
    onunlock?: () => void;
    /** The compositor refused a passphrase. */
    onrefused?: () => void;
    /** Digit keys under the field, for a touchscreen with no keyboard: they type into it directly. */
    pinPad?: boolean;
    /** Unlock as soon as the passphrase is this long, for a PIN of fixed length; 0 waits for Enter. */
    pinLength?: number;
    /** Drawn under the field while locked, such as the battery; it must not take the keyboard. Mark what others must keep off with `data-solid`. */
    children?: Snippet;
  } = $props();

  const { session, windows } = useDomicile();
  const locked = watch(session, "lockchange", () => session.locked);
  const refused = listen(fromListening(() => session.unlockRefusals(), "unlock refusals"));
  const clock = now();

  // bind:this sets null, not undefined, when the field goes on unlock.
  let input = $state<HTMLInputElement | null>();
  let cover = $state<HTMLDivElement | null>();

  // Nothing else in the shell can take the focus off the field while locked,
  // not even its own script.
  $effect(() => {
    if (cover !== undefined && cover !== null) {
      return holdApart(cover);
    }
  });
  let passphrase = $state("");
  let pending = $state(false);
  let refusedAt = $state(0);

  // Refusals arrive before their lockchange.
  $effect(() => {
    if (refused.current !== undefined) {
      refusedAt = Date.now();
      onrefused?.();
    }
  });

  // A lockchange that leaves the desktop locked while a passphrase is out is
  // its refusal. `locked` alone cannot tell: it stays true.
  $effect(() =>
    session.on("lockchange", () => {
      if (session.locked === true && pending) {
        pending = false;
        passphrase = "";
      }
    }),
  );

  let wasLocked = false;
  $effect(() => {
    const isLocked = locked.current === true;
    if (wasLocked && !isLocked) {
      passphrase = "";
      pending = false;
      onunlock?.();
    }
    wasLocked = isLocked;
  });

  // The page keeps every key while locked; the field must hold the focus.
  // Taken back after a focusin elsewhere finishes, as the docs say.
  let refocus: ReturnType<typeof setTimeout> | undefined;
  // Run again on unlock with no field, this would take the keyboard from the
  // window `onunlock` just gave it to.
  $effect(() => {
    if (input === undefined || input === null) {
      return;
    }
    const field = input;
    windows.focusShell();
    field.focus();
    const away = (event: FocusEvent) => {
      if (event.target !== field) {
        clearTimeout(refocus);
        refocus = setTimeout(() => field.focus());
      }
    };
    document.addEventListener("focusin", away, true);
    return () => document.removeEventListener("focusin", away, true);
  });
  onDestroy(() => clearTimeout(refocus));

  const send = () => {
    if (pending || passphrase === "") {
      return;
    }
    pending = true;
    session.unlock(passphrase);
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    send();
  };

  const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "erase", "0", "enter"] as const;
  const padKey = (key: (typeof PAD)[number]) => {
    if (pending) {
      return;
    }
    if (key === "erase") {
      passphrase = passphrase.slice(0, -1);
    } else if (key === "enter") {
      send();
    } else {
      passphrase += key;
      if (pinLength > 0 && passphrase.length === pinLength) {
        send();
      }
    }
  };

  // As in swaylock and a terminal's password prompt.
  const clear = (event: KeyboardEvent) => {
    const { ctrlKey, altKey, shiftKey, metaKey, key } = event;
    if (ctrlKey && !altKey && !shiftKey && !metaKey && key.toLowerCase() === "u") {
      event.preventDefault();
      if (!pending) {
        passphrase = "";
      }
    }
  };

  const message = $derived(
    refused.current === undefined || refusedAt === 0
      ? undefined
      : refusalText(refused.current, (clock.current.getTime() - refusedAt) / 1000),
  );
</script>

{#if locked.current !== false}
  <div bind:this={cover} class="lock" class:pictured={background !== undefined} role="dialog" aria-label="Locked">
    {#if background !== undefined}
      <div class="picture" style:background-image={`url("${background}")`}></div>
    {/if}
    {#if locked.current === true}
      <!-- 24-hour, as the bar's clock: the engine's locale comes from LANG
           (en_US, AM/PM), and it does not read LC_TIME. -->
      <time data-solid>
        {clock.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
      </time>
      <p class="date" data-solid>
        {clock.current.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
      </p>
      <form onsubmit={submit} data-solid>
        <input
          bind:this={input}
          bind:value={passphrase}
          onkeydown={clear}
          type="password"
          autocomplete="current-password"
          placeholder={pending ? "Checking…" : "Passphrase"}
          readonly={pending}
          aria-label="Passphrase"
        />
      </form>
      {#if pinPad}
        <div class="pad" role="group" aria-label="PIN" data-solid>
          {#each PAD as key (key)}
            <!-- Presses take no focus: the field keeps it. -->
            <button
              type="button"
              aria-label={key === "erase" ? "Erase" : key === "enter" ? "Unlock" : key}
              onpointerdown={(event) => event.preventDefault()}
              onclick={() => padKey(key)}
            >
              {key === "erase" ? "\u{f006e}" : key === "enter" ? "\u{f0311}" : key}
            </button>
          {/each}
        </div>
      {/if}
      <p class="message" aria-live="polite">{message ?? ""}</p>
      {@render children?.()}
    {/if}
  </div>
{/if}

<style>
  /* Opaque and over everything, the bar and native windows included. */
  .lock {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font-family: "Hack Nerd Font", monospace;
  }

  /* The picture takes the height the clock and the field leave. */
  .pictured {
    padding: 4vh 0;
    background: #000;
  }

  .picture {
    flex: 1;
    align-self: stretch;
    min-height: 0;
    margin-bottom: 2vh;
    background-position: center;
    background-repeat: no-repeat;
    background-size: contain;
  }

  time {
    font-size: 96px;
    font-weight: 300;
    line-height: 1;
  }

  /* Small and low, out of the picture's way. */
  .pictured time {
    font-size: 32px;
  }

  .pictured .date {
    margin-bottom: 8px;
    font-size: 14px;
  }

  .date {
    margin: 0 0 32px;
    color: var(--ui-global-dark-foreground);
    font-size: 18px;
  }

  input {
    width: 320px;
    padding: 10px 14px;
    border: 2px solid var(--ui-global-light-background);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    color: inherit;
    font: inherit;
    font-size: 16px;
    text-align: center;
    outline: none;
  }

  input:focus {
    border-color: var(--ui-accent-normal);
  }

  /* Read-only, not disabled, while the passphrase is checked: disabled, it
     would lose the focus. */
  input:read-only {
    opacity: 0.6;
  }

  .message {
    min-height: 1.5em;
    margin: 0;
    color: var(--palette-red);
    font-size: 14px;
  }

  .pad {
    display: grid;
    grid-template-columns: repeat(3, 72px);
    gap: 12px;
  }

  .pad button {
    height: 72px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: 26px;
  }

  .pad button:active {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
