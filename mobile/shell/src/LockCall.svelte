<!--
  A phone call on the lock screen: who calls, and with `answerLocked` the
  keys to answer, decline, mute or hang up. domicile's lock screen readouts let a
  locked desk read the calls and answer or end one, and nothing of the texts.
  The keys never take the focus from the passphrase field.
-->
<script lang="ts">
  import { type Call, CallState, comesIn, type Contact } from "@domicile-svelte/modem";
  import { mdMicrophoneOff, mdStop } from "@domicile-svelte/theme/glyphs";

  import { senderOf, shownOverLock } from "./incoming";

  const {
    calls,
    contacts,
    answerLocked,
    speaker,
    muted,
    onanswer,
    onend,
    onspeaker,
    onmute,
    onstoprecording,
    onresume,
  }: {
    calls: readonly Call[];
    /** Names for the numbers, as read before the lock. */
    contacts: readonly Contact[];
    /** Whether the call is answered and ended here; off, only after unlocking. */
    answerLocked: boolean;
    onanswer: (call: Call) => void;
    onend: (call: Call) => void;
    /** Whether the call is on the loudspeaker. */
    speaker: boolean;
    /** Whether the call is muted. Only one with a mute of its own is opened here: a locked desk may not touch the microphone's. */
    muted: boolean;
    onspeaker: () => void;
    onmute: (call: Call, muted: boolean) => void;
    /** Ends the recording. One is started on the open phone only. */
    onstoprecording: (call: Call) => void;
    /** Takes a call off hold. */
    onresume: () => void;
  } = $props();

  const id = $props.id();
  const shown = $derived(shownOverLock(calls));
  const ringing = $derived(shown !== undefined && comesIn(shown));
  const held = $derived(shown?.state === CallState.Held);
  const status = $derived.by(() => {
    if (ringing) return "Incoming call";
    const state = held ? "On hold" : "On a call";
    if (!muted) return state;
    return `${state} · ${shown?.muted === undefined ? "Muted. Unlock to unmute" : "Muted"}`;
  });
  const keepFocus = (event: PointerEvent) => event.preventDefault();
</script>

{#if shown !== undefined}
  <section class="call" data-solid aria-labelledby="{id}-who" aria-live="assertive">
    <!-- One line: a taller card covers the last row of the PIN pad. -->
    <p class="what">
      {status}
      {#if shown.recording === true}· <span class="recording">Recording this call</span>{/if}
    </p>
    <p class="who" id="{id}-who">{senderOf(shown.number, contacts)}</p>
    {#if !answerLocked}
      <p class="what">Unlock to {ringing ? "answer" : "hang up"}</p>
    {:else}
      <div class="keys">
        {#if shown.recording === true}
          <button
            class="round stop"
            type="button"
            tabindex="-1"
            aria-label="Stop recording"
            onpointerdown={keepFocus}
            onclick={() => onstoprecording(shown)}
          >
            {mdStop}
          </button>
        {/if}
        {#if ringing}
          <button class="end" type="button" tabindex="-1" onpointerdown={keepFocus} onclick={() => onend(shown)}>
            Decline
          </button>
          <button class="answer" type="button" tabindex="-1" onpointerdown={keepFocus} onclick={() => onanswer(shown)}>
            Answer
          </button>
        {:else}
          <button class="end" type="button" tabindex="-1" onpointerdown={keepFocus} onclick={() => onend(shown)}>
            Hang up
          </button>
          <!-- Where Answer was: a second touch there must not end the call. -->
          {#if held}
            <button class="answer" type="button" tabindex="-1" onpointerdown={keepFocus} onclick={onresume}>
              Resume
            </button>
          {:else}
            <button
              class={["speaker", { on: speaker }]}
              type="button"
              tabindex="-1"
              aria-pressed={speaker}
              onpointerdown={keepFocus}
              onclick={onspeaker}
            >
              Speaker
            </button>
            {#if shown.muted !== undefined}
              <!-- Clear of where Answer was: a second touch there must not mute. -->
              <button
                class={["speaker", "round", "mute", { on: shown.muted }]}
                type="button"
                tabindex="-1"
                aria-label="Mute"
                aria-pressed={shown.muted}
                onpointerdown={keepFocus}
                onclick={() => onmute(shown, shown.muted !== true)}
              >
                {mdMicrophoneOff}
              </button>
            {/if}
          {/if}
        {/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .call {
    position: absolute;
    /* Under the PIN pad, by the thumb: the clock stays free. */
    bottom: 24px;
    left: 16px;
    right: 16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px;
    border-radius: 16px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
  }

  /* On its side the pad has the right half. */
  @media (orientation: landscape) and (max-height: 500px) {
    .call {
      right: calc(50% + 16px);
    }
  }

  p {
    margin: 0;
  }

  .what {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  .recording {
    color: var(--ui-status-error);
    font-weight: bold;
  }

  .who {
    font-size: var(--ui-text-heading);
    overflow-wrap: anywhere;
  }

  .keys {
    display: flex;
    gap: 16px;
    margin-top: 8px;
  }

  button {
    min-width: 112px;
    min-height: 48px;
    border: none;
    border-radius: 24px;
    font: inherit;
    font-size: var(--ui-text);
  }

  .answer {
    background: var(--ui-status-success);
    color: var(--ui-status-success-on);
  }

  .speaker {
    background: var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
  }

  .speaker.on {
    background: var(--ui-global-normal-foreground);
    color: var(--ui-global-normal-background);
  }

  .round {
    position: absolute;
    min-width: 48px;
    padding: 0;
    font-size: var(--ui-icon);
  }

  .mute {
    inset-inline-end: 16px;
  }

  .stop {
    inset-inline-start: 16px;
    background: var(--ui-global-normal-background);
    color: var(--ui-status-error);
  }

  .end {
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }
</style>
