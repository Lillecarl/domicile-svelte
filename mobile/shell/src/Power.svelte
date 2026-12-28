<!-- The power button in quick settings, and the sheet it opens: lock, log
     out, restart, power off. A tap on one is the choice; the sheet is the
     question, as Android's power menu is. -->
<script lang="ts">
  import { type Action, actionsOf, perform } from "@domicile-svelte/bar-power/power";
  import { useBack, useDomicile } from "@domicile-svelte/svelte";
  import { mdPower } from "@domicile-svelte/theme/glyphs";

  const { onchosen }: { /** The sheet closed on a choice: close what opened it. */ onchosen: () => void } = $props();

  const domicile = useDomicile();
  const back = useBack();
  let open = $state(false);

  // As Android's power menu: no Suspend.
  const CHOICES = actionsOf(["lock", "logout", "restart", "poweroff"]);

  const choose = (choice: Action) => {
    open = false;
    onchosen();
    perform(domicile, choice);
  };
</script>

<button class="power" type="button" aria-label="Power" aria-expanded={open} onclick={() => (open = !open)}>
  {mdPower}
</button>

{#if open}
  <div class="scrim" role="presentation" onclick={() => (open = false)}></div>
  <div class="sheet" role="menu" aria-label="Power" {@attach back?.covering(() => (open = false))}>
    {#each CHOICES as choice (choice.id)}
      <button type="button" role="menuitem" onclick={() => choose(choice)}>
        <span class="icon" aria-hidden="true">{choice.icon}</span>
        {choice.label}
      </button>
    {/each}
  </div>
{/if}

<style>
  .power {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: 20px;
  }

  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--layer-panel);
    background: color-mix(in srgb, var(--palette-black) 45%, transparent);
  }

  .sheet {
    position: fixed;
    inset: auto 16px 50%;
    z-index: var(--layer-panel);
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    padding: 16px;
    translate: 0 50%;
    border-radius: 24px;
    background: var(--ui-global-dark-background);
  }

  .sheet button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 18px 8px;
    border: none;
    border-radius: 18px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: 15px;
  }

  .icon {
    font-size: 26px;
  }
</style>
