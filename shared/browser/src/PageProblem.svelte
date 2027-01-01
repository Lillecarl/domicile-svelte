<!-- In place of a page that failed to load, or crashed, which the engine leaves blank. -->
<script lang="ts">
  import { useKeyboard } from "@domicile-svelte/svelte";

  import type { Problem } from "./problem";

  const {
    problem,
    view,
  }: {
    problem: Problem;
    view: HTMLWebViewElement;
  } = $props();

  const keyboard = useKeyboard();
  let box = $state<HTMLElement>();
  let open = $state(false);

  /** Take the keyboard. */
  export const focus = () => {
    keyboard.inWindow(() => (box?.querySelector("button") ?? box)?.focus());
  };
</script>

<section bind:this={box} tabindex="-1" aria-label={problem.title}>
  <h2>{problem.title}</h2>
  <p>{problem.message}</p>
  {#if problem.code}<p class="code">{problem.code}</p>{/if}
  <div class="answers">
    {#if problem.warning === undefined}
      <button type="button" class="yes" onclick={() => view.reload()}>Reload</button>
    {/if}
    {#if view.canGoBack}
      <button type="button" class={{ yes: problem.warning !== undefined }} onclick={() => view.goBack()}>
        Go back
      </button>
    {/if}
    {#if problem.canProceed && !open}
      <button type="button" onclick={() => (open = true)}>Details</button>
    {/if}
  </div>
  {#if problem.canProceed && open}
    <p>{problem.warning}</p>
    <button type="button" class="risk" onclick={() => view.proceedPastWarning()}>Continue anyway</button>
  {/if}
</section>

<style>
  section {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
    justify-content: safe center;
    padding: 24px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text) var(--ui-font);
    text-align: center;
    outline: none;
    overflow: auto;
  }

  h2,
  p {
    max-width: 40em;
    margin: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .code {
    color: var(--ui-muted-foreground);
    font-size: var(--ui-text-small);
  }

  .answers {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }

  button {
    padding: 4px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  .yes {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .risk {
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
  }

  section:focus-visible {
    outline: 2px solid var(--ui-global-normal-foreground);
    outline-offset: -2px;
  }

  button:focus-visible {
    outline: 2px solid var(--ui-global-normal-foreground);
  }
</style>
