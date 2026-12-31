<!--
  The lock screen. The compositor enforces the lock; this only covers the
  desktop and takes the passphrase. It covers the desktop until the
  compositor says it is unlocked, so a reloaded shell shows nothing first.
-->
<script lang="ts">
  import { fromListening, listen, now, useDomicile, useKeyboard, useTimers, watch } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";
  import { on } from "svelte/events";

  import { holdApart } from "./inert";
  import ClockFace from "./ClockFace.svelte";
  import { refusalText } from "./refusal";
  import SecretField from "./SecretField.svelte";

  const {
    background,
    onrefused,
    pinPad = false,
    pinLength = 0,
    ontap,
    news,
    children,
  }: {
    /**
     * An image URL, drawn whole in the middle on black, as swaylock's
     * `scaling = center` does; the clock and the field go below it.
     */
    background?: string;
    /** The compositor refused a passphrase. */
    onrefused?: () => void;
    /** Digit keys under the field, for a touchscreen with no keyboard: they type into it directly. */
    pinPad?: boolean;
    /** Unlock as soon as the passphrase is this long, for a PIN of fixed length; 0 waits for Enter. */
    pinLength?: number;
    /** Each PIN pad key pressed, such as for a vibration. */
    ontap?: () => void;
    /** Drawn above the field under a small clock, in the big one's place and up from it: the field stays where it is. */
    news?: Snippet;
    /** Drawn under the field while locked, such as the battery; it must not take the keyboard. Mark what others must keep off with `data-solid`. */
    children?: Snippet;
  } = $props();

  const id = $props.id();
  const { session } = useDomicile();
  const keyboard = useKeyboard();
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
    }
    wasLocked = isLocked;
  });

  // The page keeps every key while locked; the field must hold the focus.
  // Taken back after a focusin elsewhere finishes, as the docs say.
  const refocus = useTimers().slot();
  // The field's claim ends as it unmounts on unlock, which gives the keys back.
  $effect(() => {
    if (input === undefined || input === null) {
      return;
    }
    const field = input;
    const release = keyboard.claim(() => field.focus());
    const away = (event: FocusEvent) => {
      if (event.target !== field) {
        refocus.start(0, () => field.focus());
      }
    };
    const stopAway = on(document, "focusin", away, { capture: true });
    return () => {
      stopAway();
      release();
    };
  });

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

  const message = $derived(
    refused.current === undefined || refusedAt === 0
      ? undefined
      : refusalText(refused.current, (clock.current.getTime() - refusedAt) / 1000),
  );
</script>

{#if locked.current !== false}
  <div
    bind:this={cover}
    class={["lock", { pictured: background !== undefined, beside: pinPad && background === undefined }]}
    role="dialog"
    aria-label="Locked"
  >
    {#if background !== undefined}
      <div class="picture" style:background-image={`url("${background}")`}></div>
    {/if}
    {#if locked.current === true}
      <div class="head">
        <div class={["face", { covered: news !== undefined }]}><ClockFace small={background !== undefined} /></div>
        {#if news !== undefined}
          <div class="news">
            <ClockFace small />
            <div class="list">{@render news()}</div>
          </div>
        {/if}
      </div>
      <form onsubmit={submit} data-solid>
        <SecretField
          bind:field={input}
          bind:value={passphrase}
          label="Passphrase"
          {pending}
          {pinPad}
          {pinLength}
          {ontap}
          enterLabel="Unlock"
          describedby="{id}-message"
          onenter={send}
        />
      </form>
      <p class="message" id="{id}-message" aria-live="polite">{message ?? ""}</p>
      {@render children?.()}
    {/if}
  </div>
{/if}

<style>
  /* Opaque and over everything, the bar and native windows included. */
  .lock {
    position: fixed;
    inset: 0;
    z-index: var(--layer-lock);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font-family: var(--ui-font);
  }

  /* A phone on its side has no height for the clock over the PIN pad: the
     field and the pad take the right half, everything else the left. */
  @media (orientation: landscape) and (max-height: 500px) {
    .beside {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr repeat(6, auto) 1fr;
      gap: 0;
      justify-items: center;
    }

    /* Takes the first row, so the rest starts at the second. */
    .beside::before {
      content: "";
    }

    .beside::before,
    .beside > :global(*) {
      grid-column: 1;
    }

    .beside > form {
      grid-column: 2;
      grid-row: 1 / -1;
      align-self: center;
      gap: 8px;
    }
  }

  .head {
    position: relative;
    /* In the column, and in the grid of a phone on its side. */
    align-self: stretch;
    justify-self: stretch;
  }

  .face,
  .news {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
  }

  .covered {
    visibility: hidden;
  }

  /* Up to the status bar: the field and the pad under it are centred, so the
     clock ends about 125px above the middle. */
  .news {
    position: absolute;
    inset-inline: 0;
    bottom: 12px;
    gap: 4px;
    max-height: calc(50vh - 170px);
  }

  .list {
    align-self: stretch;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
  }

  @media (orientation: landscape) and (max-height: 500px) {
    .beside .news {
      max-height: calc(50vh + 20px);
    }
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

  form {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .message {
    min-height: 1.5em;
    margin: 0;
    color: var(--ui-status-error);
    font-size: var(--ui-text);
  }
</style>
