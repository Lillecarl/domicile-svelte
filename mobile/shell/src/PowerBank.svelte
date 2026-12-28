<!-- Power bank mode from quick settings: the phone charges another device
     over USB-C. plugd stops it at its battery floor or when hot. Hidden
     where plugd's power plugin does not run. -->
<script lang="ts">
  import { type PowerDetails, setPowerBank, watchPlugd } from "@domicile-svelte/bar-battery/plugd";
  import { acrossLocks, failed, listen, useDomicile } from "@domicile-svelte/svelte";
  import { mdBatteryArrowUp, mdBatteryArrowUpOutline } from "@domicile-svelte/theme/glyphs";

  const domicile = useDomicile();
  const plugd = listen(acrossLocks<PowerDetails>(domicile.session, (on) => watchPlugd(domicile, on)));
  const on = $derived(plugd.current?.powerBank ?? false);
  let busy = $state(false);
  let refused = $state("");

  const toggle = async () => {
    busy = true;
    refused = "";
    const error = await setPowerBank(domicile, !on).catch((reason: unknown) => {
      failed("[power bank] toggle")(reason);
      return undefined;
    });
    refused = error?.message ?? "";
    busy = false;
  };
</script>

{#if plugd.current !== undefined}
  <button
    class="bank"
    class:on
    type="button"
    aria-pressed={on}
    aria-label="Power bank"
    title={refused === "" ? "Charge another device over USB-C" : refused}
    disabled={busy}
    onclick={() => void toggle()}
  >
    {on ? mdBatteryArrowUp : mdBatteryArrowUpOutline}
  </button>
{/if}

<style>
  .bank {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font-size: 20px;
  }

  .on {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }
</style>
