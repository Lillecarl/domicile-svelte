<!--
  The battery on the bar: an icon that fills with the charge, and the percent.
  The tooltip says how long it lasts. Red at 15% while draining, bold at 5%.
  With `warn`, a notification says when the charge falls to 15% and to 5%.
  Hidden on a machine with no battery.
-->
<script lang="ts">
  import { Bus } from "@domicile-desktop/sdk/system";
  import { type Battery, watchBattery } from "@domicile-desktop/system-battery/battery";
  import { BarItem } from "@domicile-svelte/bar";
  import { fromListening, listen, useDomicile } from "@domicile-svelte/svelte";

  import { iconOf, isCritical, isLow, labelOf, percentOf, warningOf } from "./battery";

  const {
    warn = false,
  }: {
    /** Notify when the charge falls low. Set it on one item per desk. */
    warn?: boolean;
  } = $props();

  const domicile = useDomicile();
  const reading = listen(fromListening(() => watchBattery(domicile), "the battery"));
  const battery = $derived(reading.current?.match({ Some: (read) => read, None: () => undefined }));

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
      Err: (error) => console.error("[battery] notify", error),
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

{#if battery !== undefined}
  <span class="battery">
    <BarItem title={labelOf(battery)}>
      <span class:low={isLow(battery)} class:critical={isCritical(battery)}>
        {iconOf(battery)}
        {percentOf(battery)}%
      </span>
    </BarItem>
  </span>
{/if}

<style>
  /* A long window title squeezes the bar's right side; the percent must stay. */
  .battery {
    display: inline-flex;
    flex-shrink: 0;
  }

  .low {
    color: var(--palette-red);
  }

  .critical {
    color: var(--palette-red-bright);
    font-weight: bold;
  }
</style>
