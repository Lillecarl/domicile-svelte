<!-- NFC: scan one card and show what it is. The reader is Android's except
     while a scan runs. -->
<script lang="ts">
  import { followPageTheme } from "@domicile-svelte/theme";
  import { mdNfcTap } from "@domicile-svelte/theme/glyphs";
  import Root from "@domicile-svelte/theme/root";

  import { hex } from "./apdu";
  import { kindOf } from "./names";
  import { SCAN_SECONDS } from "./scan";
  import { Phase, type Scanner } from "./scanner.svelte";

  const { scanner }: { scanner: Scanner } = $props();
  followPageTheme();

  // Closing the app ends a scan, so the reader goes back to Android.
  $effect(() => () => scanner.stop());
</script>

<Root />
<main class="app">
  <h1>NFC</h1>

  <section class="scan" aria-live="polite">
    <span class="glyph" class:active={scanner.scanning} aria-hidden="true">{mdNfcTap}</span>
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
      <button type="button" class="action primary" onclick={() => void scanner.scan()}>
        {scanner.phase === Phase.Done ? "Scan another" : "Scan"}
      </button>
    {/if}
  </section>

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
    animation: pulse 1.6s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.4;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .glyph.active {
      animation: none;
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
</style>
