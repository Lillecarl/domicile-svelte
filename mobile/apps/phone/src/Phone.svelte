<script module lang="ts">
  // Material Design icons (Apache 2.0).
  const PHONE =
    "M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02z";
  const HANGUP =
    "M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.96.96 0 0 1 0-1.36C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.72c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.3 11.3 0 0 0-2.67-1.85.99.99 0 0 1-.56-.9v-3.1A15.3 15.3 0 0 0 12 9z";
  const MIC_OFF =
    "M19 11h-1.7c0 .74-.16 1.43-.43 2.05l1.23 1.23c.56-.98.9-2.09.9-3.28zm-4.02.17c0-.06.02-.11.02-.17V5c0-1.66-1.34-3-3-3S9 3.34 9 5v.18zM4.27 3 3 4.27l6.01 6.01V11c0 1.66 1.33 3 2.99 3 .22 0 .44-.03.65-.08l1.66 1.66c-.71.33-1.5.52-2.31.52-2.76 0-5.3-2.1-5.3-5.1H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c.91-.13 1.77-.45 2.54-.9L19.73 21 21 19.73z";
  const SPEAKER =
    "M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z";
  const RECORD = "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z";
  const DIALPAD =
    "M12 19a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 1a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm12-8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm-6 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z";
  const CLOCK =
    "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z";
  const PERSON =
    "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z";
  const BACKSPACE =
    "M22 3H7c-.69 0-1.23.35-1.59.88L0 12l5.41 8.11c.36.53.9.89 1.59.89h15a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-3 12.59L17.59 17 14 13.41 10.41 17 9 15.59 12.59 12 9 8.41 10.41 7 14 10.59 17.59 7 19 8.41 15.41 12z";
  const INCOMING = "M20 5.41 18.59 4 7 15.59V9H5v10h10v-2H8.41z";
  const OUTGOING = "M9 5v2h6.59L4 18.59 5.41 20 17 8.41V15h2V5z";
</script>

<!-- Phone: a keypad, the recent calls and the contacts, and over them the
     call screen while a call is on. -->
<script lang="ts">
  import {
    CallOutcome,
    CallState,
    CallStateReason,
    comesIn,
    dialable,
    duration,
    isRegistered,
    KEYPAD,
    when,
  } from "@domicile-svelte/modem";
  import { every, followRequests, tapOrHold, useCopying } from "@domicile-svelte/svelte";
  import { onDestroy } from "svelte";
  import { followPageTheme } from "@domicile-svelte/theme";
  import CopyBar from "@domicile-svelte/theme/copy-bar";
  import CopyNote from "@domicile-svelte/theme/copy-note";
  import Root from "@domicile-svelte/theme/root";

  import type { Dialer } from "./dialer.svelte";

  const { dialer }: { dialer: Dialer } = $props();
  followPageTheme();

  $effect(() => dialer.start());

  type Tab = "keypad" | "recents" | "contacts";
  let tab = $state<Tab>("keypad");
  let number = $state("");
  /** The call whose tones are open: the next one starts without. */
  let tonesFor = $state<string>();
  const tones = $derived(tonesFor !== undefined && tonesFor === dialer.current?.path);

  let now = $state(new Date());
  $effect(() => every(1000, () => (now = new Date())));

  const online = $derived(dialer.modem !== undefined && isRegistered(dialer.modem));
  const network = $derived(
    !dialer.heard
      ? "Looking for the modem…"
      : dialer.modem === undefined
        ? "No modem"
        : online
          ? dialer.modem.operator || "Network"
          : dialer.modem.emergencyOnly
            ? "Emergency calls only"
            : "No network",
  );

  // Holding 0 types "+", as on any phone.
  const pressed = (key: string) => tapOrHold({ tap: () => type(key), hold: () => (key === "0" ? plus() : type(key)) });
  const plus = () => {
    dialer.tapped();
    number += "+";
  };
  const type = (key: string) => {
    dialer.tapped();
    const call = dialer.current;
    if (tones && call !== undefined) {
      void dialer.tone(call, key);
    } else {
      number += key;
    }
  };

  const call = (to: string) => {
    const dialled = dialable(to);
    if (dialled === "") {
      return;
    }
    void dialer.dial(dialled);
    number = "";
  };

  const HELD = "held";
  /**
   * The row held, by its list's key, and its number, which the bar on top
   * copies. An entry of the page's history, so the phone's Back lets go of it.
   */
  let held = $state.raw<{ readonly row: string; readonly number: string }>();
  const hold = (event: MouseEvent, row: string, to: string) => {
    event.preventDefault();
    if (held === undefined) {
      history.pushState(HELD, "");
    }
    held = { row, number: to };
  };
  /** Let go of the row, and go back from `entries` more of the history. */
  const release = (entries = 0) => {
    const all = entries + (held === undefined ? 0 : 1);
    held = undefined;
    if (all > 0) {
      history.go(-all);
    }
  };
  const copying = useCopying("phone");

  const show = (next: Tab) => {
    release();
    tab = next;
  };
  /** Put `to` on the keypad, to call or change first. */
  const pick = (to: string) => {
    number = to;
    show("keypad");
  };

  // Opened as `phone.js#tel:<number>`, as the shell's T9 keypad does: the
  // number waits on the keypad for a press of Call.
  onDestroy(
    followRequests((request, added) => {
      // A number on the keypad is no view: the phone's Back leaves for Home at once.
      release(added ? 1 : 0);
      if (request.startsWith("tel:")) {
        pick(request.slice("tel:".length));
      }
    }),
  );

  const nameOrNumber = (n: string) => dialer.nameOf(n) ?? n;

  const status = $derived.by(() => {
    const call = dialer.current;
    if (call === undefined) {
      return "";
    }
    switch (call.state) {
      case CallState.Dialing:
        return "Calling…";
      case CallState.RingingOut:
        return "Ringing…";
      case CallState.RingingIn:
        return "Incoming call";
      case CallState.Waiting:
        return "Call waiting";
      case CallState.Held:
        return "On hold";
      case CallState.Active:
        return dialer.answeredAt === undefined
          ? "Connected"
          : duration((now.getTime() - dialer.answeredAt.getTime()) / 1000);
      default: {
        const record = dialer.ended?.record;
        if (call.reason === CallStateReason.RefusedOrBusy) {
          return "Busy";
        }
        if (record?.outcome === CallOutcome.Failed) {
          return "Call failed";
        }
        return record !== undefined && record.seconds > 0 ? `Call ended · ${duration(record.seconds)}` : "Call ended";
      }
    }
  });

  const outcomeText = {
    [CallOutcome.Answered]: "",
    [CallOutcome.Missed]: "Missed",
    [CallOutcome.Declined]: "Declined",
    [CallOutcome.Unanswered]: "No answer",
    [CallOutcome.Failed]: "Failed",
  };

  const contactList = $derived(
    dialer.contacts
      .flatMap((contact) => contact.numbers.map((n) => ({ name: contact.name, number: n })))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  const match = $derived(number === "" ? undefined : dialer.nameOf(number));
</script>

<svelte:head><title>Phone</title></svelte:head>

<svelte:window
  onpopstate={() => {
    if (history.state !== HELD) {
      held = undefined;
    }
  }}
/>

<Root touch />

<div class="app">
  {#if dialer.current !== undefined}
    {const call = $derived(dialer.current)}
    {const name = $derived(dialer.nameOf(call.number))}
    <section class={["in-call", { ended: call.state === CallState.Terminated }]}>
      <div class="who">
        <span class="avatar big" aria-hidden="true">{(name ?? "#").slice(0, 1).toUpperCase()}</span>
        <h1>{name ?? call.number}</h1>
        {#if name !== undefined}<span class="sub">{call.number}</span>{/if}
        <!-- On one line: the buttons below must not move under a finger as a recording starts. -->
        <span class="status">
          {status}
          {#if call.recording === true}· <span class="recording">Recording this call</span>{/if}
        </span>
        {#if dialer.other !== undefined}
          {const other = $derived(dialer.other)}
          {const held = $derived(other.state === CallState.Held)}
          <span class="other">
            {nameOrNumber(other.number)} · {held ? "On hold" : "On a call"}
            {#if held && call.state === CallState.Active}
              <button class="text" onclick={() => void dialer.swap()}>Swap</button>
            {/if}
          </span>
        {/if}
      </div>

      {#if comesIn(call)}
        <div class="answer-row">
          <button class="round red" aria-label="Decline" onclick={() => void dialer.hangup(call)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={HANGUP} /></svg>
          </button>
          <button class="round green" aria-label="Answer" onclick={() => void dialer.answer(call)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PHONE} /></svg>
          </button>
        </div>
      {:else if call.state !== CallState.Terminated}
        {#if tones}
          <div class="pad small fixed-text">
            {#each KEYPAD as [key] (key)}
              <button class="key" onclick={() => void dialer.tone(call, key)}><span class="digit">{key}</span></button>
            {/each}
          </div>
        {:else}
          <div class="controls">
            <button
              class={["control", { on: dialer.muted }]}
              aria-pressed={dialer.muted}
              onclick={() => void dialer.toggleMute()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={MIC_OFF} /></svg>Mute
            </button>
            <button class="control" onclick={() => (tonesFor = call.path)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={DIALPAD} /></svg>Keypad
            </button>
            <button
              class={["control", { on: dialer.speaker }]}
              aria-pressed={dialer.speaker}
              onclick={() => void dialer.toggleSpeaker()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SPEAKER} /></svg>Speaker
            </button>
            {#if call.recording !== undefined && call.state === CallState.Active}
              <button
                class={["control", { on: call.recording }]}
                aria-pressed={call.recording}
                onclick={() => void dialer.toggleRecording(call)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={RECORD} /></svg>Record
              </button>
            {/if}
          </div>
        {/if}
        <div class="answer-row">
          {#if tones}
            <button class="text" onclick={() => (tonesFor = undefined)}>Hide keypad</button>
          {/if}
          {#if call.state === CallState.Held}
            <button class="round green" aria-label="Resume" onclick={() => void dialer.swap()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PHONE} /></svg>
            </button>
          {/if}
          <button class="round red" aria-label="Hang up" onclick={() => void dialer.hangup(call)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={HANGUP} /></svg>
          </button>
        </div>
      {/if}
    </section>
  {:else}
    <header>
      {#if held !== undefined}
        {const { number: copied } = $derived(held)}
        <CopyBar
          what={copied}
          onclose={() => release()}
          oncopy={() => {
            copying.copy(copied);
            release();
          }}
        />
      {:else}
        <h1>Phone</h1>
        <span class={["network", { offline: dialer.heard && !online }]}>{network}</span>
      {/if}
    </header>
    {#if dialer.problem !== undefined}
      <button class="problem" onclick={() => dialer.dismissProblem()}>{dialer.problem}</button>
    {/if}

    <main>
      {#if tab === "keypad"}
        <div class="keypad">
          <div class="number">
            <span class="typed">{number}</span>
            <span class="match">{match ?? ""}</span>
          </div>
          <div class="pad fixed-text">
            {#each KEYPAD as [key, letters] (key)}
              <button class="key" {@attach pressed(key)}>
                <span class="digit">{key}</span><span class="letters">{letters}</span>
              </button>
            {/each}
          </div>
          <div class="dial-row">
            <span></span>
            <button class="round green" aria-label="Call" disabled={number === ""} onclick={() => call(number)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PHONE} /></svg>
            </button>
            <button
              class="erase"
              aria-label="Delete"
              disabled={number === ""}
              onclick={() => {
                dialer.tapped();
                number = number.slice(0, -1);
              }}
              oncontextmenu={(event) => {
                event.preventDefault();
                number = "";
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={BACKSPACE} /></svg>
            </button>
          </div>
        </div>
      {:else if tab === "recents"}
        <ul class="list">
          {#each dialer.recents as record (record.id)}
            {const missed = $derived(record.outcome === CallOutcome.Missed)}
            <li>
              <div class={["row", { held: held?.row === record.id }]}>
                <button
                  class="pick"
                  onclick={() => pick(record.number)}
                  oncontextmenu={(event) => hold(event, record.id, record.number)}
                >
                  <span class={["direction", { missed }]}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={record.incoming ? INCOMING : OUTGOING} /></svg>
                  </span>
                  <span class="lines">
                    <span class={["name", { missed }]}>{nameOrNumber(record.number)}</span>
                    <span class="sub">
                      {when(record.at, now)}{record.seconds > 0 ? ` · ${duration(record.seconds)}` : ""}{outcomeText[
                        record.outcome
                      ]
                        ? ` · ${outcomeText[record.outcome]}`
                        : ""}
                    </span>
                  </span>
                </button>
                <button class="dial" aria-label="Call back" onclick={() => call(record.number)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PHONE} /></svg>
                </button>
              </div>
            </li>
          {:else}
            <li class="empty">{dialer.loaded ? "No calls yet." : ""}</li>
          {/each}
        </ul>
      {:else}
        <ul class="list">
          {#each contactList as contact (`${contact.name}:${contact.number}`)}
            {const row = $derived(`${contact.name}:${contact.number}`)}
            <li>
              <div class={["row", { held: held?.row === row }]}>
                <button
                  class="pick"
                  onclick={() => pick(contact.number)}
                  oncontextmenu={(event) => hold(event, row, contact.number)}
                >
                  <span class="avatar" aria-hidden="true">{contact.name.slice(0, 1).toUpperCase()}</span>
                  <span class="lines">
                    <span class="name">{contact.name}</span><span class="sub">{contact.number}</span>
                  </span>
                </button>
                <button class="dial" aria-label="Call" onclick={() => call(contact.number)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PHONE} /></svg>
                </button>
              </div>
            </li>
          {:else}
            <li class="empty">No contacts in ~/.local/share/contacts.</li>
          {/each}
        </ul>
      {/if}
    </main>
    <CopyNote note={copying.note} />

    <nav>
      {#each [["keypad", "Keypad", DIALPAD], ["recents", "Recents", CLOCK], ["contacts", "Contacts", PERSON]] as const as [key, label, icon] (key)}
        <button class={{ on: tab === key }} aria-current={tab === key ? "page" : undefined} onclick={() => show(key)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
          {label}
        </button>
      {/each}
    </nav>
  {/if}
</div>

<style>
  .app {
    --bg: var(--ui-global-dark-background);
    --surface: var(--ui-global-normal-background);
    --raised: var(--ui-global-light-background);
    --text: var(--ui-global-normal-foreground);
    --muted: var(--ui-global-dark-foreground);
    --accent: var(--ui-accent-normal);
    --green: var(--ui-status-success);
    --red: var(--ui-status-error);
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    color: var(--text);
    font: var(--ui-text)/1.35 var(--ui-font);
    overflow: hidden;
    user-select: none;
  }
  button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
  svg {
    width: 24px;
    height: 24px;
    fill: currentColor;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 0 16px;
  }
  h1 {
    margin: 0;
    font-size: var(--ui-text-heading);
    font-weight: 600;
    flex: 1;
  }
  .network {
    font-size: var(--ui-text-small);
    color: var(--muted);
  }
  .network.offline {
    color: var(--red);
  }
  .problem {
    margin: 0 16px 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--red) 20%, transparent);
    text-align: left;
    font-size: var(--ui-text-small);
  }
  main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .keypad {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 0 24px 16px;
    gap: 16px;
  }
  .number {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: 72px;
    justify-content: flex-end;
  }
  .typed {
    font-size: 34px;
    letter-spacing: 1px;
    overflow-wrap: anywhere;
    text-align: center;
  }
  .match {
    color: var(--muted);
    min-height: 20px;
  }
  .pad {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px 24px;
  }
  .key {
    height: 64px;
    border-radius: 32px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: var(--surface);
  }
  .key:active {
    background: var(--raised);
  }
  .digit {
    font-size: var(--ui-text-display);
    line-height: 1;
  }
  .letters {
    font-size: var(--ui-text-small);
    letter-spacing: 2px;
    text-transform: uppercase;
    color: var(--muted);
    min-height: 12px;
  }
  .pad.small .key {
    height: 56px;
  }
  .dial-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    align-items: center;
    justify-items: center;
  }
  .round {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    display: grid;
    place-items: center;
  }
  .round svg {
    width: 30px;
    height: 30px;
  }
  .green {
    background: var(--green);
    color: var(--ui-status-success-on);
  }
  .red {
    background: var(--red);
    color: var(--ui-status-error-on);
  }
  .round:disabled {
    opacity: 0.4;
  }
  .erase {
    width: 56px;
    height: 56px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .erase:disabled {
    visibility: hidden;
  }
  /* Left-handed: erase goes under the left thumb, the call button stays in the middle. */
  :global(:root[data-hand="left"]) .erase {
    grid-area: 1 / 1;
  }
  :global(:root[data-hand="left"]) .dial-row > span {
    grid-area: 1 / 3;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list {
    flex: 1;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    padding-right: 8px;
  }
  .pick {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 16px;
    min-height: 64px;
    text-align: left;
  }
  .pick:active,
  .row.held {
    background: var(--surface);
  }
  .direction {
    width: 40px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .direction svg {
    width: 20px;
    height: 20px;
  }
  .missed {
    color: var(--red);
  }
  .lines {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub {
    color: var(--muted);
    font-size: var(--ui-text-small);
  }
  .dial {
    width: 48px;
    height: 48px;
    display: grid;
    place-items: center;
    color: var(--green);
  }
  .avatar {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--raised);
    font-weight: 600;
  }
  .avatar.big {
    width: 96px;
    height: 96px;
    font-size: 40px;
    margin-bottom: 12px;
  }
  .empty {
    padding: 48px 16px;
    text-align: center;
    color: var(--muted);
  }
  nav {
    display: flex;
    border-top: 1px solid var(--surface);
  }
  nav button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 8px 0 10px;
    font-size: var(--ui-text-small);
    color: var(--muted);
  }
  nav button.on {
    color: var(--accent);
  }
  .in-call {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 48px 24px 40px;
    background: linear-gradient(color-mix(in srgb, var(--accent) 15%, var(--bg)), var(--bg));
  }
  .in-call.ended .status {
    color: var(--red);
  }
  .who {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }
  .who h1 {
    font-size: var(--ui-text-display);
    flex: none;
  }
  .status {
    margin-top: 8px;
    font-size: var(--ui-text-title);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .recording {
    color: var(--ui-status-error);
    font-weight: bold;
  }
  .controls {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }
  .control {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px 0;
    border-radius: 16px;
    font-size: var(--ui-text-small);
  }
  .control.on {
    background: var(--text);
    color: var(--bg);
  }
  .answer-row {
    display: flex;
    justify-content: space-around;
    align-items: center;
  }
  .text {
    color: var(--muted);
  }
  .other {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
    color: var(--muted);
  }
  .other .text {
    min-height: 48px;
    padding: 0 16px;
    color: var(--accent);
  }
</style>
