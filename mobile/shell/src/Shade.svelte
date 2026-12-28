<!-- The notification center, pulled down from the top edge: the date, quick
     settings and every notification kept. `pull` is how far it is down, from
     0 (gone) to 1 (open); a finger moves it either way, and it settles at
     either end. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { DEFAULT_NOTIFICATION_ACTION, type Notification } from "@domicile-desktop/sdk/notification";
  import Card from "@domicile-svelte/bar-notifications/card";
  import { keyOf } from "@domicile-svelte/bar-notifications/toasting";
  import { minutes, useDomicile, watch } from "@domicile-svelte/svelte";

  import { aboutLine, newestGeneration, prettyName } from "./about";
  import type { Pull } from "./pull";
  import type { Recording } from "./recording";
  import RecordingCard from "./RecordingCard.svelte";
  import { swipe } from "./swipe";

  const {
    pull,
    dragging,
    quick,
    recordings = [],
    onclose,
    onswipe,
    onshow,
    onpress,
  }: {
    pull: number;
    /** A finger moves it, so it follows without easing. */
    dragging: boolean;
    /** The quick settings row. */
    quick: Snippet;
    /** The shell's own screen recordings, each with its controls. */
    recordings?: readonly Recording[];
    onclose: () => void;
    /** A finger pushing it back up from anywhere on it, a step at a time. */
    onswipe: (pull: Pull) => void;
    /** A press on a page's notification: show its browser window. */
    onshow: (id: string) => void;
    /** A press on any other notification's body. */
    onpress?: (notification: Notification) => void;
  } = $props();

  const { notifications, files } = useDomicile();

  // What the phone runs, read on each open: a switch moves the generation.
  let about = $state("");
  $effect(() => {
    if (pull === 0) {
      return;
    }
    const text = async (path: string) => (await files.readText(path)).unwrapOr("");
    void Promise.all([
      text("/etc/os-release"),
      files.readDir("/nix/var/nix/profiles"),
      text("/proc/sys/kernel/osrelease"),
    ]).then(([osRelease, profiles, kernel]) => {
      about = aboutLine({
        os: prettyName(osRelease),
        generation: newestGeneration(
          profiles.match({ Ok: (entries) => entries.map(({ name }) => name), Err: () => [] }),
        ),
        kernel: kernel.trim() || undefined,
      });
    });
  });
  const list = watch(notifications, "change", () => notifications.list);
  const history = $derived((list.current ?? []).toReversed());
  const clock = minutes();
  const date = $derived(
    clock.current.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }),
  );
  const time = $derived(clock.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));

  const pressed = (notification: Notification, key: string) => {
    onclose();
    if (key === DEFAULT_NOTIFICATION_ACTION && notification.browserWindow !== undefined) {
      onshow(notification.browserWindow);
    } else if (key === DEFAULT_NOTIFICATION_ACTION) {
      onpress?.(notification);
    }
  };
</script>

{#if pull > 0}
  <!-- The scrim closes it on a press. -->
  <div
    class="scrim"
    style:opacity={pull * 0.6}
    role="presentation"
    onpointerdown={(event) => {
      event.preventDefault();
      onclose();
    }}
  ></div>
  <div
    class={["shade", { dragging }]}
    role="dialog"
    aria-label="Notification center"
    style:translate="0 {(pull - 1) * 100}%"
    {@attach swipe("up", onswipe)}
  >
    <header>
      <span class="time">{time}</span>
      <span class="date">{date}</span>
    </header>
    <div class="quick">{@render quick()}</div>
    <div class="list">
      {#each recordings as recording (recording.id)}
        <RecordingCard {recording} />
      {/each}
      {#if history.length === 0}
        <p class="empty">No notifications</p>
      {:else}
        {#each history as notification (keyOf(notification))}
          <Card
            {notification}
            closeLabel="Clear"
            onclose={() => notifications.dismiss([notification.id])}
            onpress={(key) => pressed(notification, key)}
          />
        {/each}
        <button class="clear" type="button" onclick={() => notifications.dismiss(history.map(({ id }) => id))}>
          Clear all
        </button>
      {/if}
    </div>
    {#if about !== ""}<p class="about">{about}</p>{/if}
    <button class="handle" type="button" aria-label="Close the notification center" onclick={onclose}></button>
  </div>
{/if}

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: var(--layer-panel);
    background: var(--palette-black);
  }

  .shade {
    position: absolute;
    inset: 0 0 auto;
    z-index: var(--layer-panel);
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: 100%;
    /* Clear of the screen's rounded corners. */
    padding: 16px 24px 8px;
    box-sizing: border-box;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    border-radius: 0 0 16px 16px;
    transition: translate 180ms ease-out;
  }

  .dragging {
    transition: none;
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .time {
    font-size: 28px;
  }

  .date {
    color: var(--ui-global-dark-foreground);
  }

  /* Five tiles a row, each column as wide as a round button, the rest of the
     width spread between them: a tile that spans two columns lines up with
     the circles above and below. --tile and --gap are for the tiles' own
     captions. BarItem takes its height from --bar-height. An item that shows
     only an icon is as wide as it is tall: a circle. */
  .quick {
    --bar-height: 52px;
    --tile: calc(var(--bar-height) - 8px);
    --gap: calc((100cqw - 5 * var(--tile)) / 4);
    container-type: inline-size;
    display: grid;
    grid-template-columns: repeat(5, var(--tile));
    justify-content: space-between;
    align-items: start;
    row-gap: 12px;
  }

  .quick :global(.item) {
    justify-content: center;
    min-width: calc(var(--bar-height) - 8px);
    padding: 0 14px;
    border-radius: 22px;
    background: var(--ui-global-light-background);
  }

  /* Lit as the Mobile tile is while its link is on. */
  .quick :global(.item[data-lit]) {
    background: var(--ui-accent-normal);
    color: var(--ui-accent-on);
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
    min-height: 0;
  }

  .empty {
    color: var(--ui-global-dark-foreground);
    text-align: center;
  }

  .clear {
    align-self: flex-end;
    border: none;
    border-radius: 16px;
    padding: 6px 14px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
  }

  .about {
    margin: 0;
    color: var(--ui-global-dark-foreground);
    font-size: 12px;
    text-align: center;
  }

  .handle {
    align-self: center;
    width: 48px;
    height: 5px;
    margin-top: 4px;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: var(--ui-border-normal);
  }
</style>
