<!--
  A phone call on the lock screen: who calls, and with `answerLocked` the
  keys to answer, decline or hang up. domicile's lock screen readouts let a
  locked desk read the calls and answer or end one, and nothing of the texts.
  The keys never take the focus from the passphrase field.
-->
<script lang="ts">
  import { type Call, CallState, type Contact } from "@domicile-svelte/modem";

  import { senderOf, shownOverLock } from "./incoming";

  const {
    calls,
    contacts,
    answerLocked,
    onanswer,
    onend,
  }: {
    calls: readonly Call[];
    /** Names for the numbers, as read before the lock. */
    contacts: readonly Contact[];
    /** Whether the call is answered and ended here; off, only after unlocking. */
    answerLocked: boolean;
    onanswer: (path: string) => void;
    onend: (path: string) => void;
  } = $props();

  const id = $props.id();
  const shown = $derived(shownOverLock(calls));
  const ringing = $derived(shown?.state === CallState.RingingIn);
  const keepFocus = (event: PointerEvent) => event.preventDefault();
</script>

{#if shown !== undefined}
  <section class="call" data-solid aria-labelledby="{id}-who" aria-live="assertive">
    <p class="what">{ringing ? "Incoming call" : "On a call"}</p>
    <p class="who" id="{id}-who">{senderOf(shown.number, contacts)}</p>
    {#if !answerLocked}
      <p class="what">Unlock to {ringing ? "answer" : "hang up"}</p>
    {:else}
      <div class="keys">
        {#if ringing}
          <button class="end" type="button" tabindex="-1" onpointerdown={keepFocus} onclick={() => onend(shown.path)}>
            Decline
          </button>
          <button
            class="answer"
            type="button"
            tabindex="-1"
            onpointerdown={keepFocus}
            onclick={() => onanswer(shown.path)}
          >
            Answer
          </button>
        {:else}
          <button class="end" type="button" tabindex="-1" onpointerdown={keepFocus} onclick={() => onend(shown.path)}>
            Hang up
          </button>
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

  .end {
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }
</style>
