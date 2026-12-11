<!--
  Removable drives on the bar, in place of udiskie: shown while one is
  plugged in, with the count of mounted volumes. A click opens the panel. A
  drive plugged in while the shell runs raises a notification whose "Mount
  and open" mounts its volumes and opens the first; one that goes away
  replaces it, with a warning when a volume was still mounted.
-->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import { Bus, ListenedKind, type SystemError } from "@domicile-desktop/sdk/system";
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { useDomicile } from "@domicile-svelte/svelte";
  import { untrack } from "svelte";
  import { mdHarddisk } from "@domicile-svelte/theme/glyphs";

  import { type Drive, plugged, removalOf, sizeOf, volumeName } from "./drives";
  import DrivesPanel from "./DrivesPanel.svelte";
  import { mount, watchDrives } from "./udisks";

  const {
    onclose,
  }: {
    /** The panel closed with the keyboard in the shell: hand it back. */
    onclose?: () => void;
  } = $props();

  const domicile = useDomicile();
  let reading = $state.raw<Result<Drive[], SystemError>>();
  const drives = $derived(reading?.match({ Ok: (found) => found, Err: () => [] }) ?? []);
  const mounted = $derived(
    drives.flatMap(({ volumes }) => volumes).filter(({ mountPoints }) => mountPoints.length > 0),
  );

  const open = (where: string) => domicile.processes.launch(["xdg-open", where]);

  /** Mount each volume that is not locked, then open the first. */
  const mountAndOpen = async (drive: Drive) => {
    let first: string | undefined;
    for (const volume of drive.volumes) {
      if (volume.encrypted && volume.cleartext === undefined) {
        continue;
      }
      const where =
        volume.mountPoints[0] ??
        (await mount(domicile, volume)).match({
          Ok: (point) => point,
          Err: (error) => {
            console.error("[drives] mount", volume.device, error);
            return undefined;
          },
        });
      first ??= where;
    }
    if (first !== undefined && first !== "") {
      open(first);
    }
  };

  // Each notification this shell raised, by its id, and its drive's path; and
  // the last one of each drive, which the next one replaces.
  const notified = new Map<number, string>();
  const lastNotice = new Map<string, number>();
  const notify = async (drive: Drive, summary: string, body: string, actions: readonly string[]) => {
    const sent = await domicile.dbus.call({
      bus: Bus.Session,
      destination: "org.freedesktop.Notifications",
      path: "/org/freedesktop/Notifications",
      interface: "org.freedesktop.Notifications",
      member: "Notify",
      signature: "susssasa{sv}i",
      body: ["Drives", lastNotice.get(drive.path) ?? 0, "drive-removable-media", summary, body, actions, {}, -1],
    });
    sent.match({
      Ok: ({ body: [id] }) => {
        if (typeof id === "number") {
          notified.set(id, drive.path);
          lastNotice.set(drive.path, id);
        }
      },
      Err: (error) => console.error("[drives] notify", error),
    });
  };

  // The drives, and a notification for each plugged in after the first reading.
  let before: Drive[] | undefined;
  $effect(() =>
    watchDrives(domicile, (now) => {
      reading = now;
      now.match({
        Ok: (found) => {
          if (before !== undefined) {
            for (const drive of plugged(before, found)) {
              const volumes = drive.volumes.map(volumeName).join(", ");
              void notify(drive, `${drive.name} plugged in`, `${sizeOf(drive.size)}: ${volumes}`, [
                "mount",
                "Mount and open",
              ]);
            }
            // Gone, as last seen: replacing its plug-in notice, whose button
            // would mount nothing now.
            for (const drive of plugged(found, before)) {
              const { summary, body } = removalOf(drive);
              void notify(drive, summary, body, []).finally(() => lastNotice.delete(drive.path));
            }
          }
          before = found;
        },
        Err: (error) => console.error("[drives] UDisks2", error),
      });
    }),
  );

  // "Mount and open" on a notification this shell raised.
  $effect(() => {
    let stop = () => undefined as void;
    let stopped = false;
    void domicile.dbus
      .match({ bus: Bus.Session, interface: "org.freedesktop.Notifications", member: "ActionInvoked" })
      .then((matched) =>
        matched.match({
          Err: async (error) => console.error("[drives] notification actions", error),
          Ok: async (listening) => {
            stop = listening.stop;
            if (stopped) {
              listening.stop();
              return;
            }
            const reader = listening.items.getReader();
            for (let next = await reader.read(); !next.done; next = await reader.read()) {
              if (next.value.kind !== ListenedKind.Heard) {
                continue;
              }
              const [id, key] = next.value.item.body;
              const path = typeof id === "number" ? notified.get(id) : undefined;
              const drive = untrack(() => drives.find((each) => each.path === path));
              if (key === "mount" && drive !== undefined) {
                void mountAndOpen(drive);
              }
            }
          },
        }),
      );
    return () => {
      stopped = true;
      stop();
    };
  });

  let shown = $state(false);
  let item = $state<HTMLElement>();
  const shut = () => {
    shown = false;
    onclose?.();
  };
</script>

{#if drives.length > 0}
  <span class="drives" bind:this={item}>
    <BarItem
      title={drives.map(({ name, volumes }) => `${name}: ${volumes.map(volumeName).join(", ")}`).join("\n")}
      expanded={shown}
      onclick={() => (shown ? shut() : (shown = true))}
    >
      <span>
        <span role="img" aria-label="Drives">{mdHarddisk}</span>{#if mounted.length > 0}<span class="count">
            {mounted.length}
          </span>{/if}
      </span>
    </BarItem>
  </span>
{/if}

{#if shown && drives.length > 0}
  <BarPanel {item} label="Drives" width="400px" onclose={shut}>
    <DrivesPanel {drives} onopen={open} />
  </BarPanel>
{/if}

<style>
  .drives {
    display: inline-flex;
  }

  .count {
    margin-left: 4px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
</style>
