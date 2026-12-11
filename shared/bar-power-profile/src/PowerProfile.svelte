<!--
  The power profile on the bar. A press moves to the next one; a toast shows
  each change, whoever made it, when `toasts` is set. Nothing when
  power-profiles-daemon is not installed.
-->
<script lang="ts">
  import { watchProperties } from "@domicile-desktop/sdk/desktop/dbus-properties";
  import { Bus } from "@domicile-desktop/sdk/system";
  import { BarItem, ChangeToast } from "@domicile-svelte/bar";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import { DAEMON, iconOf, labelOf, nextOf, profilesOf } from "./profile";

  const { toasts = false }: { toasts?: boolean } = $props();

  const { dbus } = useDomicile();
  const of = { bus: Bus.System, ...DAEMON };
  const read = listen(fromListening(() => watchProperties(dbus, of), "the power profile"));
  const profiles = $derived(read.current === undefined ? undefined : profilesOf(read.current));

  const step = async () => {
    const next = profiles === undefined ? undefined : nextOf(profiles);
    if (next === undefined) {
      return;
    }
    const set = await dbus.call({
      bus: Bus.System,
      destination: DAEMON.destination,
      path: DAEMON.path,
      interface: "org.freedesktop.DBus.Properties",
      member: "Set",
      signature: "ssv",
      body: [DAEMON.interface, "ActiveProfile", { signature: "s", value: next }],
    });
    set.match({ Ok: () => undefined, Err: (error) => console.error("[power-profile] setting", next, error) });
  };
</script>

{#if profiles !== undefined}
  <BarItem title={`Power profile: ${labelOf(profiles.active)}`} onclick={() => void step()}>
    <span
      class:saver={profiles.active === "power-saver"}
      class:performance={profiles.active === "performance"}
      role="img"
      aria-label="Power profile: {labelOf(profiles.active)}"
    >
      {iconOf(profiles.active)}
    </span>
  </BarItem>
  {#if toasts}
    <ChangeToast value={profiles.active} icon={iconOf} text={labelOf} />
  {/if}
{/if}

<style>
  .saver {
    color: var(--palette-green);
  }

  .performance {
    color: var(--palette-yellow);
  }
</style>
