<!-- A question over the page it is about; the rest of the desktop stays usable. -->
<script lang="ts">
  import { useKeyboard } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";

  import type { Answer, Ask } from "./ask";

  const {
    ask,
    active,
    onlink,
    onanswered,
  }: {
    ask: Ask;
    /** Whether its window has the keyboard. */
    active: boolean;
    onlink: (url: string) => void;
    /** Answered: `answer` tells the page. */
    onanswered: (answer: () => void) => void;
  } = $props();

  const keyboard = useKeyboard();
  let form = $state<HTMLFormElement>();

  // Keyed by question: one that changes while it is up keeps what is typed.
  const texts = $state(untrack(() => (ask.fields ?? []).map(({ value }) => value)));
  let wanted = $state(untrack(() => ask.picked));
  let ticked = $state(untrack(() => ask.ticked === true));
  const choice = $derived(ask.choices?.some(({ value }) => value === wanted) === true ? wanted : undefined);

  // A click or key meant for the page must not answer.
  const HOLD_MS = 500;
  let read = $state(untrack(() => ask.grants !== true));
  $effect(() => {
    const timer = setTimeout(() => (read = true), HOLD_MS);
    return () => clearTimeout(timer);
  });
  const ready = $derived(read && (ask.choices === undefined || choice !== undefined));

  /** Take the keyboard. */
  export const focus = () => {
    keyboard.inWindow(() => {
      const field = form?.querySelector<HTMLInputElement>("label.field input");
      if (field !== null && field !== undefined) {
        field.focus();
        field.select();
        return;
      }
      const [first, second] = ask.grants === true ? [".no", ".yes:enabled"] : [".yes:enabled", ".no"];
      const target = form?.querySelector<HTMLElement>(first) ?? form?.querySelector<HTMLElement>(second) ?? form;
      target?.focus();
    });
  };
  $effect(() => {
    if (form !== undefined) {
      untrack(() => {
        if (active && ask.aside !== true) {
          focus();
        }
      });
    }
  });

  const answers = (run: (answer: Answer) => void) => {
    const answer = { texts: $state.snapshot(texts), choice: choice ?? 0, ticked };
    onanswered(() => run(answer));
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (ready && ask.yes !== undefined) {
      answers((answer) => ask.accept(answer));
    }
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && (ask.no !== undefined || ask.yes !== undefined)) {
      event.preventDefault();
      answers((answer) => ask.dismiss(answer));
    }
  };
</script>

<div class="cover" class:aside={ask.aside}>
  <!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role (the form is the question: Enter submits it) -->
  <form bind:this={form} role="alertdialog" aria-label={ask.title} tabindex="-1" onsubmit={submit} onkeydown={keydown}>
    <header>
      {#if ask.icon}<img src={ask.icon} alt="" />{/if}
      <span>{ask.title}</span>
      {#if ask.aside && ask.no !== undefined}
        <button
          type="button"
          aria-label={ask.no}
          title={ask.no}
          onclick={() => answers((answer) => ask.dismiss(answer))}
        >
          ✕
        </button>
      {/if}
    </header>
    {#if ask.message}<p class="message">{ask.message}</p>{/if}
    {#each ask.details ?? [] as detail, at (at)}<p class="detail">{detail}</p>{/each}
    {#each ask.fields ?? [] as field, at (at)}
      <label class="field">
        {field.label}
        <input
          type={field.kind}
          bind:value={texts[at]}
          aria-label={field.label || ask.title}
          autocomplete="off"
          spellcheck="false"
        />
      </label>
    {/each}
    {#if ask.choices !== undefined}
      <div class="choices" role="radiogroup" aria-label={ask.title}>
        {#each ask.choices as each (each.value)}
          <label>
            <input type="radio" name="choice" value={each.value} bind:group={wanted} />
            {#if each.icon}<img src={each.icon} alt="" />{/if}
            <span>
              {each.label}{#if each.detail}<small>{each.detail}</small>{/if}
            </span>
          </label>
        {/each}
      </div>
    {/if}
    {#if ask.tick}<label><input type="checkbox" bind:checked={ticked} />{ask.tick}</label>{/if}
    {#if ask.note}
      <p class="note">
        {ask.note}
        {#each ask.links ?? [] as link (link.url)}
          <button type="button" class="link" onclick={() => onlink(link.url)}>{link.label}</button>
        {/each}
      </p>
    {/if}
    <footer>
      {#each ask.extra ?? [] as extra, at (at)}
        <button type="button" onclick={() => answers(extra.run)}>{extra.label}</button>
      {/each}
      <span class="space"></span>
      {#if ask.no !== undefined && !ask.aside}
        <button type="button" class="no" onclick={() => answers((answer) => ask.dismiss(answer))}>{ask.no}</button>
      {/if}
      {#if ask.yes !== undefined}<button type="submit" class="yes" disabled={!ready}>{ask.yes}</button>{/if}
    </footer>
  </form>
</div>

<style>
  .cover {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: grid;
    justify-items: center;
    align-items: start;
    padding: 24px 12px;
    background: var(--ui-scrim);
    overflow: hidden;
  }

  .aside {
    inset: 0 0 auto auto;
    padding: 8px;
    background: none;
  }

  .aside form {
    width: min(340px, 100%);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    box-sizing: border-box;
    width: min(480px, 100%);
    max-height: 100%;
    padding: 14px;
    border: 2px solid var(--ui-accent-normal);
    border-radius: 10px;
    background: var(--ui-global-normal-background);
    box-shadow: var(--ui-shadow-xl);
    color: var(--ui-global-normal-foreground);
    font: 13px var(--ui-font);
    outline: none;
    overflow-y: auto;
  }

  header {
    display: flex;
    gap: 8px;
    align-items: center;
    font-weight: bold;
    overflow-wrap: anywhere;
  }

  header span {
    flex: 1;
    min-width: 0;
  }

  img {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    object-fit: contain;
  }

  p {
    margin: 0;
  }

  /* A page's own words keep their lines; many scroll. */
  .message {
    flex-shrink: 0;
    max-height: 40cqh;
    overflow-y: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .detail {
    flex-shrink: 0;
    color: var(--ui-global-dark-foreground);
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  .note,
  small {
    color: var(--ui-global-dark-foreground);
    font-size: 12px;
  }

  small {
    display: block;
  }

  label {
    display: flex;
    gap: 8px;
    align-items: center;
    overflow-wrap: anywhere;
  }

  .field {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }

  .field input {
    padding: 5px 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .space {
    flex: 1;
  }

  button {
    padding: 4px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
  }

  .link {
    padding: 0;
    background: none;
    color: var(--ui-accent-normal);
    text-decoration: underline;
  }

  .yes {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  button:disabled {
    opacity: 0.5;
  }

  form:focus-visible,
  form :focus-visible {
    outline: 2px solid var(--ui-global-normal-foreground);
  }
</style>
