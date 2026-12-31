<!-- The SIM's PIN, asked for as soon as the desk is unlocked, or its PUK and a
     new PIN once three wrong ones blocked it. "Not now" leaves the phone
     without a network; the Mobile network panel asks again. -->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import { SecretField } from "@domicile-svelte/lock";
  import {
    type ModemSnapshot,
    SimCode,
    simEntered,
    type SimEntry,
    simProblemOf,
    SimStep,
    simStepOf,
    simTriesOf,
    unlockSim,
    watchModem,
  } from "@domicile-svelte/modem";
  import { acrossLocks, listen, useDomicile } from "@domicile-svelte/svelte";
  import Modal from "@domicile-svelte/theme/modal";

  const { ontap }: { /** Each key pressed, such as for a vibration. */ ontap?: () => void } = $props();

  const domicile = useDomicile();
  let later = $state(false);
  let entry = $state.raw<SimEntry>({});
  let digits = $state("");
  let pending = $state(false);
  let field = $state<HTMLInputElement | null>();

  const reading = listen<Result<ModemSnapshot, SystemError>>(
    acrossLocks(domicile.session, (on) =>
      watchModem(domicile.dbus, (snapshot) => {
        // Open again by itself for the next lock, such as after another SIM went in.
        if (snapshot.match({ Ok: ({ modem }) => modem?.simAsk === undefined, Err: () => false })) {
          later = false;
          entry = {};
          digits = "";
        }
        on(snapshot);
      }),
    ),
  );
  const ask = $derived(reading.current?.match({ Ok: ({ modem }) => modem?.simAsk, Err: () => undefined }));
  const step = $derived(ask === undefined ? undefined : simStepOf(ask, entry));

  /** Ask again after "Not now". */
  export const show = () => {
    later = false;
  };

  const ASKED: Record<SimStep, string> = {
    [SimStep.Pin]: "SIM PIN",
    [SimStep.Puk]: "PUK",
    [SimStep.NewPin]: "New SIM PIN",
    [SimStep.RepeatPin]: "New SIM PIN again",
  };

  const enter = async () => {
    if (ask === undefined || pending) {
      return;
    }
    const now = ask;
    const { entry: next, answer } = simEntered(now, entry, digits);
    entry = next;
    digits = "";
    if (answer !== undefined) {
      pending = true;
      const done = await unlockSim(domicile.dbus, now.sim, answer);
      pending = false;
      done.match({
        Ok: () => undefined,
        Err: (error) => {
          entry = { problem: simProblemOf(now, error) };
          console.warn("[sim] unlock refused", error);
        },
      });
    }
  };
</script>

{#if ask !== undefined && step !== undefined && !later}
  <Modal
    label={ask.code === SimCode.Pin ? "The SIM is locked" : "The SIM is blocked"}
    width="400px"
    focus={() => field?.focus()}
    oncancel={() => (later = true)}
  >
    <form
      onsubmit={(event) => {
        event.preventDefault();
        void enter();
      }}
    >
      <h2>{ask.code === SimCode.Pin ? "The SIM is locked" : "The SIM is blocked"}</h2>
      {#if ask.code === SimCode.Puk}<p>Your operator has the PUK, often on the card that the SIM came in.</p>{/if}
      <SecretField
        bind:value={digits}
        bind:field
        label={ASKED[step]}
        {pending}
        pinPad
        enterLabel="Enter"
        autocomplete="off"
        onenter={() => void enter()}
        {ontap}
      />
      <p class="problem" role="alert">{entry.problem ?? ""}</p>
      <p class="dim">{step === SimStep.Pin || step === SimStep.Puk ? simTriesOf(ask) : ""}</p>
      <button type="button" onclick={() => (later = true)}>Not now</button>
    </form>
  </Modal>
{/if}

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
    padding: 20px;
    text-align: center;
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: var(--ui-text-title);
  }

  p {
    min-height: 1.4em;
  }

  .problem {
    color: var(--ui-status-warning);
  }

  .dim {
    color: var(--ui-global-dark-foreground);
  }

  button {
    min-height: var(--ui-target);
    padding: 0 20px;
    border: none;
    border-radius: 22px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }
</style>
