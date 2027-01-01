<!-- The T9 launcher: a keypad where each digit stands for its letters, as on
     an old phone. It finds apps by name and contacts by name or number, and
     calls or texts what it found. -->
<script lang="ts">
  import type { Item } from "@domicile-svelte/launcher";
  import type { Contact } from "@domicile-svelte/modem";
  import { tapFeedback } from "@domicile-svelte/screen-keyboard/feedback";
  import { tapOrHold, useDomicile } from "@domicile-svelte/svelte";

  import { DIGIT_ROWS, t9 } from "./t9";

  const {
    apps,
    frequent,
    contacts,
    top,
    bottom,
    onrun,
    oncall,
    ontext,
    onclose,
  }: {
    apps: readonly Item[];
    /** The apps it offers before a key is pressed. */
    frequent: readonly Item[];
    contacts: readonly Contact[];
    /** Pixels at the top it keeps clear: the status bar. */
    top: number;
    /** Pixels at the bottom it keeps clear: the navigation bar. */
    bottom: number;
    onrun: (item: Item) => void;
    oncall: (number: string) => void;
    ontext: (number: string) => void;
    onclose: () => void;
  } = $props();

  let typed = $state("");
  const hits = $derived(t9(typed, apps, contacts));
  const shown = $derived(typed === "" ? frequent : hits.apps.slice(0, 6));
  // A number typed in full can be called before it is anyone's.
  const DIAL_FROM = 3;
  const dial = $derived(typed.length >= DIAL_FROM ? typed : undefined);

  const { dbus } = useDomicile();
  const press = (digit: string) => {
    tapFeedback(dbus, "org.domicile.Phone");
    typed += digit;
  };
  const erase = () => {
    tapFeedback(dbus, "org.domicile.Phone");
    typed = typed.slice(0, -1);
  };
</script>

<div class="t9" style:padding-top="{top + 12}px" style:padding-bottom="{bottom + 12}px">
  <ul class="hits" aria-label={typed === "" ? "Most used" : "Found"}>
    {#each shown as item (item.key)}
      <li>
        <button class="hit" type="button" onclick={() => onrun(item)}>
          {#if item.icon !== undefined}
            <img src={item.icon} alt="" />
          {:else}
            <span class="badge" aria-hidden="true">{item.label.charAt(0).toLocaleUpperCase()}</span>
          {/if}
          <span class="name">{item.label}</span>
        </button>
      </li>
    {/each}
    {#each hits.contacts.slice(0, 6) as { contact, number } (`${contact.name} ${number}`)}
      <li class="contact">
        <span class="badge" aria-hidden="true">{contact.name.charAt(0).toLocaleUpperCase()}</span>
        <span class="who">
          <span class="name">{contact.name}</span>
          <span class="number">{number}</span>
        </span>
        {#if number !== ""}
          <button class="act" type="button" onclick={() => ontext(number)}>Text</button>
          <button class="act call" type="button" onclick={() => oncall(number)}>Call</button>
        {/if}
      </li>
    {/each}
    {#if dial !== undefined}
      <li class="contact">
        <span class="badge" aria-hidden="true">#</span>
        <span class="who"><span class="name">{dial}</span></span>
        <button class="act" type="button" onclick={() => ontext(dial)}>Text</button>
        <button class="act call" type="button" onclick={() => oncall(dial)}>Call</button>
      </li>
    {/if}
    {#if typed !== "" && hits.apps.length === 0 && hits.contacts.length === 0 && dial === undefined}
      <li class="none">Nothing yet</li>
    {/if}
    {#if typed === "" && frequent.length > 0}
      <li class="none" aria-hidden="true">Most used</li>
    {/if}
  </ul>

  <output class="typed" aria-live="polite">{typed}</output>

  <div class="keypad fixed-text" role="group" aria-label="Keypad">
    {#each DIGIT_ROWS as [digit, letters] (digit)}
      <button class="key" type="button" onclick={() => press(digit)}>
        <span class="digit">{digit}</span>
        <span class="letters">{letters}</span>
      </button>
    {/each}
    <button class="key" type="button" aria-label="Close" onclick={onclose}>
      <span class="digit">✕</span>
    </button>
    <!-- Holding 0 types "+", as on any phone's keypad. -->
    <button class="key" type="button" {@attach tapOrHold({ tap: () => press("0"), hold: () => press("+") })}>
      <span class="digit">0</span>
      <span class="letters">+</span>
    </button>
    <button class="key" type="button" aria-label="Erase" disabled={typed === ""} onclick={erase}>
      <span class="digit">⌫</span>
    </button>
  </div>
</div>

<style>
  .t9 {
    position: absolute;
    inset: 0;
    /* Over home, under the drawer and the bars. */
    z-index: var(--layer-drawer);
    display: flex;
    flex-direction: column;
    padding-inline: 16px;
    box-sizing: border-box;
    background: var(--ui-global-normal-background);
    color: var(--ui-global-normal-foreground);
  }

  .hits {
    flex: 1;
    display: flex;
    /* Best first, from the bottom: next to the keypad, in thumb reach. */
    flex-direction: column-reverse;
    gap: 4px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  /* A phone on its side: what is found left, the keys right. */
  @media (orientation: landscape) and (max-height: 500px) {
    .t9 {
      display: grid;
      grid-template: "hits typed" auto "hits keypad" minmax(0, 1fr) / 1fr 1fr;
      column-gap: 16px;
    }

    .hits {
      grid-area: hits;
    }

    .typed {
      grid-area: typed;
    }

    .keypad {
      grid-area: keypad;
      align-content: start;
    }

    .keypad .key {
      height: 56px;
    }
  }

  .hit,
  .contact {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 8px 10px;
    border: none;
    border-radius: 16px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    box-sizing: border-box;
  }

  .hit:active {
    background: var(--ui-global-light-background);
  }

  img,
  .badge {
    flex: none;
    width: 40px;
    height: 40px;
  }

  img {
    object-fit: contain;
  }

  .badge {
    display: inline-grid;
    place-items: center;
    border-radius: 50%;
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
    font-size: var(--ui-text-title);
  }

  .who {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    font-size: var(--ui-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .number {
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
  }

  .act {
    padding: 8px 14px;
    border: none;
    border-radius: 18px;
    background: var(--ui-global-light-background);
    color: inherit;
    font: inherit;
    font-size: var(--ui-text-small);
  }

  .act.call {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .none {
    padding: 8px 10px;
    color: var(--ui-global-dark-foreground);
  }

  .typed {
    min-height: 44px;
    margin: 8px 0;
    font-size: 34px;
    font-weight: 300;
    letter-spacing: 2px;
    text-align: center;
  }

  .keypad {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }

  .key {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 64px;
    border: none;
    border-radius: 32px;
    background: var(--ui-global-dark-background);
    color: inherit;
    font: inherit;
  }

  .key:active {
    background: var(--ui-global-light-background);
  }

  .key:disabled {
    opacity: 0.4;
  }

  .digit {
    font-size: var(--ui-text-display);
    line-height: 1.1;
  }

  .letters {
    min-height: 14px;
    color: var(--ui-global-dark-foreground);
    font-size: var(--ui-text-small);
    letter-spacing: 1px;
    text-transform: uppercase;
  }
</style>
