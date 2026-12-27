<!-- NFC: scan one card and show what it is, or read an ID document's chip
     with the CAN from a photo. The reader is Android's except while a scan
     or a read runs. -->
<script lang="ts">
  import { reducedMotion } from "@domicile-svelte/svelte";
  import { followPageTheme } from "@domicile-svelte/theme";
  import { mdCardAccountDetails, mdNfcTap } from "@domicile-svelte/theme/glyphs";
  import Root from "@domicile-svelte/theme/root";

  import { hex } from "./apdu";
  import { canOf, mrzOf } from "./identify";
  import { type Identity, Step } from "./identity.svelte";
  import { kindOf } from "./names";
  import { SCAN_SECONDS } from "./scan";
  import { Phase, type Scanner } from "./scanner.svelte";
  import { CheckState, commonName, HEADLINES, stepName } from "./verdict";
  import Viewfinder from "./Viewfinder.svelte";

  const { scanner, identity }: { scanner: Scanner; identity: Identity } = $props();
  followPageTheme();

  const STATES: Readonly<Record<CheckState, string>> = {
    [CheckState.Pass]: "Passed",
    [CheckState.Fail]: "Failed",
    [CheckState.Skipped]: "Not checked",
  };

  // Closing the app ends a scan, so the reader goes back to Android.
  $effect(() => () => {
    scanner.stop();
    identity.stop();
  });

  const scan = () => {
    identity.stop();
    void scanner.scan();
  };
  const readDocument = () => {
    scanner.stop();
    identity.frame();
  };
  // Typed by hand where the camera can't read the CAN, as on the Fairphone 4.
  let typedCan = $state("");
  const typed = $derived(canOf(typedCan));
  const readTyped = (event: SubmitEvent) => {
    event.preventDefault();
    if (typed === undefined) return;
    scanner.stop();
    void identity.typed(typed);
  };
  // Passports and older cards have no CAN; their MRZ opens the chip instead.
  let mrzDocument = $state("");
  let mrzBirth = $state("");
  let mrzExpiry = $state("");
  const typedMrz = $derived(mrzOf(mrzDocument, mrzBirth, mrzExpiry));
  const readMrz = (event: SubmitEvent) => {
    event.preventDefault();
    if (typedMrz === undefined) return;
    scanner.stop();
    void identity.typedMrz(typedMrz);
  };
</script>

<Root />
{#if identity.step === Step.Framing}
  <Viewfinder
    hint={identity.problem}
    onphoto={(jpeg) => void identity.photographed(jpeg)}
    oncancel={() => identity.stop()}
  />
{:else}
  <main class="app">
    <h1>NFC</h1>

    <section class="scan" aria-live="polite">
      <span
        class="glyph"
        class:active={scanner.scanning}
        class:pulse={scanner.scanning && !reducedMotion()}
        aria-hidden="true"
      >
        {mdNfcTap}
      </span>
      {#if scanner.phase === Phase.Waiting}
        <p>Hold a card to the back of the phone, near the camera.</p>
        <p class="muted">Stops after {SCAN_SECONDS} seconds.</p>
      {:else if scanner.phase === Phase.Reading}
        <p>Reading the card. Keep it still.</p>
      {:else if scanner.phase === Phase.Failed}
        <p class="problem">{scanner.problem}</p>
      {:else if scanner.phase === Phase.Idle}
        <p class="muted">Scan reads an NFC card, tag or ID document.</p>
      {/if}
      {#if scanner.scanning}
        <button type="button" class="action" onclick={() => scanner.stop()}>Stop</button>
      {:else}
        <button type="button" class="action primary" disabled={identity.pending} onclick={scan}>
          {scanner.phase === Phase.Done ? "Scan another" : "Scan"}
        </button>
      {/if}
    </section>

    <section class="scan" aria-live="polite">
      <span
        class="glyph"
        class:active={identity.pending}
        class:pulse={identity.pending && !reducedMotion()}
        aria-hidden="true"
      >
        {mdCardAccountDetails}
      </span>
      {#if identity.step === Step.Finding}
        <p>Looking for the CAN on the photo.</p>
      {:else if identity.step === Step.Holding}
        {#if identity.mrz}
          <p>Document {identity.mrz.document}.</p>
        {:else}
          <p>CAN {identity.cans.join(" or ")}.</p>
        {/if}
        <p>Hold the card to the back of the phone, near the camera, and keep it still.</p>
      {:else if identity.step === Step.Failed}
        <p class="problem">{identity.problem}</p>
      {:else if identity.step === Step.Done && identity.document}
        {#if identity.document.opened.kind === "can"}
          <p>The chip opened with CAN {identity.document.opened.can}.</p>
        {:else}
          <p>The chip opened with the MRZ of document {identity.document.opened.mrz.document}.</p>
        {/if}
      {:else}
        <p class="muted">
          Read an ID card or passport: photograph its front or type its CAN, then hold it to the phone.
        </p>
      {/if}
      {#if identity.step === Step.Finding || identity.step === Step.Holding}
        <button type="button" class="action" onclick={() => identity.stop()}>Stop</button>
      {:else}
        <button
          type="button"
          class="action primary"
          disabled={identity.pending || scanner.scanning}
          onclick={readDocument}
        >
          {identity.step === Step.Idle ? "Read an ID document" : "Take another photo"}
        </button>
        <form class="can" onsubmit={readTyped}>
          <label for="can">Or type the CAN, the six digits on the card's front</label>
          <div class="row">
            <input id="can" bind:value={typedCan} inputmode="numeric" autocomplete="off" maxlength="7" />
            <button type="submit" class="action" disabled={typed === undefined || identity.pending || scanner.scanning}>
              Read
            </button>
          </div>
        </form>
        <details class="mrz">
          <summary>A passport, or a card without a CAN?</summary>
          <form onsubmit={readMrz}>
            <p class="muted">Type what the MRZ, the machine-readable lines, holds.</p>
            <label for="mrz-document">Document number</label>
            <input id="mrz-document" bind:value={mrzDocument} autocomplete="off" maxlength="12" />
            <label for="mrz-birth">Date of birth (YYYY-MM-DD)</label>
            <input id="mrz-birth" bind:value={mrzBirth} inputmode="numeric" autocomplete="off" maxlength="10" />
            <label for="mrz-expiry">Date of expiry (YYYY-MM-DD)</label>
            <input id="mrz-expiry" bind:value={mrzExpiry} inputmode="numeric" autocomplete="off" maxlength="10" />
            <button
              type="submit"
              class="action"
              disabled={typedMrz === undefined || identity.pending || scanner.scanning}
            >
              Read with the MRZ
            </button>
          </form>
        </details>
      {/if}
    </section>

    {#if identity.step === Step.Done && identity.document}
      {@const verdict = identity.document.verdict}
      <section class="result">
        <h2>Is it genuine?</h2>
        <p class="verdict {verdict.authenticity}">{HEADLINES[verdict.authenticity]}</p>
        <dl>
          <dt>Signed by</dt>
          <dd>{commonName(verdict.signer)}</dd>
          <dt>Issued by</dt>
          <dd>{verdict.issuer ? commonName(verdict.issuer) : "no trusted CA"}</dd>
        </dl>
        <ul class="records">
          {#each verdict.checks as check (check.step)}
            <li class={check.state}>
              <span class="label">{STATES[check.state]}</span>
              <span>{stepName(check.step)}</span>
              {#if check.detail}<span class="label">{check.detail}</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if scanner.tag}
      <section class="result">
        <h2>Card</h2>
        <dl>
          <dt>Kind</dt>
          <dd>{kindOf(scanner.tag)}</dd>
          <dt>UID</dt>
          <dd class="mono">{hex(scanner.tag.uid, ":")}</dd>
          {#if scanner.card?.emrtd}
            <dt>Chip</dt>
            <dd>Passport or ID card (eMRTD)</dd>
          {/if}
        </dl>
        {#if scanner.card}
          <h2>NDEF</h2>
          {#if scanner.card.ndef === undefined}
            <p class="muted">No NDEF message on this card.</p>
          {:else if scanner.card.ndef.length === 0}
            <p class="muted">The NDEF message is empty.</p>
          {:else}
            <ul class="records">
              {#each scanner.card.ndef as record, index (`${index}:${record.type}`)}
                <li>
                  {#if record.content.kind === "uri"}
                    <span class="label">Link</span><span class="mono">{record.content.uri}</span>
                  {:else if record.content.kind === "text"}
                    <span class="label">Text ({record.content.language})</span><span>{record.content.text}</span>
                  {:else}
                    <span class="label">{record.content.type}</span><span>{record.content.size} bytes</span>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        {/if}
      </section>
    {/if}
  </main>
{/if}

<style>
  .app {
    --bg: var(--ui-global-dark-background);
    --surface: var(--ui-global-normal-background);
    --text: var(--ui-global-normal-foreground);
    --muted: var(--ui-global-dark-foreground);
    --accent: var(--ui-accent-normal);
    --danger: var(--ui-status-error);
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem;
    overflow-y: auto;
    background: var(--bg);
    color: var(--text);
    font: 16px/1.35 var(--ui-font);
  }
  h1 {
    margin: 0;
    font-size: 1.4rem;
  }
  h2 {
    margin: 0.75rem 0 0.25rem;
    font-size: 1rem;
    color: var(--muted);
  }
  .scan {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    padding: 1.5rem 1rem;
    border-radius: 1rem;
    background: var(--surface);
    text-align: center;
  }
  .scan p {
    margin: 0;
  }
  .glyph {
    font-family: system-ui, sans-serif, "Hack Nerd Font";
    font-size: 4rem;
    color: var(--muted);
  }
  .glyph.active {
    color: var(--accent);
  }
  .glyph.pulse {
    animation: pulse 1.6s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.4;
    }
  }
  .action {
    margin-block-start: 0.5rem;
    min-inline-size: 10rem;
    padding: 0.75rem 1.5rem;
    border: 0;
    border-radius: 999px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .action.primary {
    background: var(--accent);
    color: var(--ui-accent-on);
  }
  .can {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-block-start: 0.5rem;
    color: var(--muted);
  }
  .can .row {
    display: flex;
    gap: 0.5rem;
    justify-content: center;
  }
  .can input {
    inline-size: 7em;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--ui-border-normal);
    border-radius: 0.5rem;
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-family: monospace;
    letter-spacing: 0.15em;
    text-align: center;
  }
  .can input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .can .action {
    margin-block-start: 0;
    min-inline-size: 0;
  }
  .mrz {
    inline-size: 100%;
    margin-block-start: 0.5rem;
    color: var(--muted);
  }
  .mrz summary {
    cursor: pointer;
  }
  .mrz form {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    margin-block-start: 0.5rem;
  }
  .mrz input {
    inline-size: 12em;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--ui-border-normal);
    border-radius: 0.5rem;
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-family: monospace;
    text-align: center;
  }
  .mrz input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .action:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .action:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .muted {
    color: var(--muted);
  }
  .problem {
    color: var(--danger);
  }
  .result {
    padding: 0 0.25rem;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.25rem 1rem;
    margin: 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .mono {
    font-family: monospace;
  }
  .records {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .records li {
    display: flex;
    flex-direction: column;
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--surface);
    overflow-wrap: anywhere;
  }
  .label {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .verdict {
    margin: 0 0 0.5rem;
    font-weight: bold;
  }
  .verdict.valid,
  .records li.pass .label:first-child {
    color: var(--ui-status-success);
  }
  .verdict.invalid,
  .records li.fail .label:first-child {
    color: var(--danger);
  }
  .verdict.incomplete,
  .records li.skipped .label:first-child {
    color: var(--ui-status-warning);
  }
</style>
