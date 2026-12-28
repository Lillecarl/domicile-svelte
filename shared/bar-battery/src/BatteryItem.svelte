<!--
  The battery on the bar, from whatever source reads it: an icon that fills
  with the charge, and the percent. The tooltip says how long it lasts, or how
  long to full. Red at 15% while draining, bold at 5%. With `warn`, a
  notification says when the charge falls to 15% and to 5%. A press opens a
  panel with the other devices that report a charge, such as a mouse or a
  headset, and the source's own rows. With neither a battery nor such a
  device, nothing shows.
-->
<script lang="ts">
  import { Bus } from "@domicile-desktop/sdk/system";
  import type { Battery } from "@domicile-desktop/system-battery/battery";
  import { BarItem, BarPanel, Readout } from "@domicile-svelte/bar";
  import { useDomicile, failed } from "@domicile-svelte/svelte";
  import { mdDevices } from "@domicile-svelte/theme/glyphs";
  import type { Snippet } from "svelte";

  import { type Flow, flowOf, iconOf, isCritical, isLow, labelOf, percentOf, warningOf } from "./battery";
  import type { Device } from "./devices";
  import DevicesPanel from "./DevicesPanel.svelte";

  const {
    battery,
    secondsToFull,
    devices,
    warn = false,
    details,
    flow,
  }: {
    battery: Battery | undefined;
    secondsToFull: number | undefined;
    devices: readonly Device[];
    /** Notify when the charge falls low. Set it on one item per desk. */
    warn?: boolean;
    /** The source's own rows in the panel, under the battery's line. */
    details?: Snippet;
    /** Where the charge goes, for a source that knows more than charging or not. */
    flow?: Flow;
  } = $props();

  const shown = $derived(flow ?? (battery === undefined ? "draining" : flowOf(battery)));

  const domicile = useDomicile();

  let open = $state(false);
  let item = $state<HTMLElement>();

  // The last warning's id, which the next one replaces.
  let notice = 0;
  const notify = async (now: Battery, level: "low" | "critical") => {
    const sent = await domicile.dbus.call({
      bus: Bus.Session,
      destination: "org.freedesktop.Notifications",
      path: "/org/freedesktop/Notifications",
      interface: "org.freedesktop.Notifications",
      member: "Notify",
      signature: "susssasa{sv}i",
      body: [
        "Battery",
        notice,
        level === "critical" ? "battery-caution" : "battery-low",
        level === "critical" ? "Battery critical" : "Battery low",
        `${labelOf(now)}. Plug in a charger.`,
        [],
        {},
        -1,
      ],
    });
    sent.match({
      Ok: ({ body: [id] }) => {
        if (typeof id === "number") {
          notice = id;
        }
      },
      Err: failed("[battery] notify"),
    });
  };
  let before: Battery | undefined;
  $effect(() => {
    const now = battery;
    if (now === undefined || !warn) {
      return;
    }
    const level = warningOf(before, now);
    before = now;
    if (level !== undefined) {
      void notify(now, level);
    }
  });
</script>

{#if battery !== undefined || devices.length > 0}
  <span class="battery" bind:this={item}>
    <BarItem
      title={battery === undefined ? "Device batteries" : labelOf(battery, secondsToFull, shown)}
      expanded={open}
      onclick={() => (open = !open)}
    >
      {#if battery === undefined}
        <span role="img" aria-label="Device batteries">{mdDevices}</span>
      {:else}
        <span class={{ low: isLow(battery), critical: isCritical(battery) }}>
          <span role="img" aria-label="Battery">{iconOf(battery, shown)}</span>
          <Readout text={`${percentOf(battery)}%`} />
        </span>
      {/if}
    </BarItem>
  </span>
  {#if open}
    <BarPanel {item} label="Batteries" width="320px" onclose={() => (open = false)}>
      <DevicesPanel {battery} {secondsToFull} {devices} {details} flow={shown} />
    </BarPanel>
  {/if}
{/if}

<style>
  /* A long window title squeezes the bar's right side; the percent must stay. */
  .battery {
    display: inline-flex;
    flex-shrink: 0;
  }

  .low {
    color: var(--ui-status-error);
  }

  .critical {
    color: var(--palette-red-bright);
    font-weight: bold;
  }
</style>
