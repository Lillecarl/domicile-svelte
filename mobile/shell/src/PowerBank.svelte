<!-- The USB-C port's role from quick settings, chosen in a sheet: receive
     only (plugd's default, so a dual-role power bank never draws from the
     phone), both ways (a USB stick or keyboard may also draw power), or
     supply as a power bank. plugd ends supplying at its battery floor or
     when hot. Hidden where plugd's power plugin does not run. -->
<script lang="ts">
  import { type PortMode, type PowerDetails, setPortMode, watchPlugd } from "@domicile-svelte/plugd-power/plugd";
  import { acrossLocks, failed, listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdBatteryArrowDown, mdBatteryArrowUp, mdSwapHorizontal } from "@domicile-svelte/theme/glyphs";

  const CHOICES: readonly { mode: PortMode; icon: string; label: string; hint: string }[] = [
    { mode: "sink", icon: mdBatteryArrowDown, label: "Receive", hint: "Charge the phone only" },
    { mode: "dual", icon: mdSwapHorizontal, label: "Both ways", hint: "A USB device may draw power" },
    { mode: "source", icon: mdBatteryArrowUp, label: "Supply", hint: "Charge another device" },
  ];

  const domicile = useDomicile();
  const plugd = listen(acrossLocks<PowerDetails>(domicile.session, (on) => watchPlugd(domicile, on)));
  const mode = $derived(plugd.current?.portMode ?? "sink");
  const shown = $derived(CHOICES.find((choice) => choice.mode === mode) ?? CHOICES[0]);
  let open = $state(false);
  let busy = $state(false);
  let refused = $state("");

  const choose = async (to: PortMode) => {
    busy = true;
    refused = "";
    const error = await setPortMode(domicile, to).catch((reason: unknown) => {
      failed("[power bank] port mode")(reason);
      return undefined;
    });
    refused = error?.message ?? "";
    busy = false;
    open = refused !== "";
  };
</script>

{#if plugd.current !== undefined}
  <button
    class={["bank", { on: mode !== "sink" }]}
    type="button"
    aria-label="USB-C power: {shown.label}"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    {shown.icon}
  </button>

  {#if open}
    <div class="scrim" role="presentation" onclick={() => (open = false)}></div>
    <div class="sheet" role="menu" aria-label="USB-C power">
      {#each CHOICES as choice (choice.mode)}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={choice.mode === mode}
          class={{ chosen: choice.mode === mode }}
          disabled={busy}
          onclick={() => void choose(choice.mode)}
        >
          <span class="icon" aria-hidden="true">{choice.icon}</span>
          {choice.label}
          <span class="small">{choice.hint}</span>
        </button>
      {/each}
      {#if refused !== ""}<p class="hint">{refused}</p>{/if}
    </div>
  {/if}
{/if}

<style>
  .bank {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-icon);
  }

  .on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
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
    grid-template-columns: repeat(3, 1fr);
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
    gap: 6px;
    padding: 16px 6px;
    border: none;
    border-radius: 18px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text);
  }

  .sheet button.chosen {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .icon {
    font-size: calc(var(--ui-icon) * 1.3);
  }

  .small {
    font-size: var(--ui-text-small);
    text-align: center;
    opacity: 0.8;
  }

  .hint {
    grid-column: 1 / -1;
    margin: 0;
    text-align: center;
    color: var(--ui-global-normal-foreground);
    font-size: var(--ui-text-small);
  }
</style>
