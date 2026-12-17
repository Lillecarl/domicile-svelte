<!-- A touchpad the shell draws: while it is mounted the shell borrows the
     desk's pointer, and fingers on it move, click and scroll that pointer
     wherever it is, such as on a screen nobody can touch. See domicile's
     docs/architecture/SCREEN-POINTER.md. -->
<script lang="ts">
  import type { LentPointer } from "@domicile-desktop/sdk/system";
  import { describe, failed, pointerAt, useDomicile, useTimers } from "@domicile-svelte/svelte";
  import type { Snippet } from "svelte";

  import { type Act, deadline, type Feel, FEEL, IDLE, type Pad, type Touch, touched } from "./gestures";

  const {
    feel = {},
    label = "Touchpad",
    children,
  }: {
    /** How the pad feels; what is left out keeps the default. */
    feel?: Partial<Feel>;
    /** The pad's accessible name. */
    label?: string;
    /** Drawn on the pad, such as a hint; it takes no input. */
    children?: Snippet;
  } = $props();

  const { pointer } = useDomicile();
  const timers = useTimers();
  const tick = timers.slot();
  const felt = $derived<Feel>({ ...FEEL, ...feel });

  /** Why the pad does nothing, or `undefined` while it holds the pointer. */
  let unusable = $state<string | undefined>("Borrowing the pointer…");
  let lent: LentPointer | undefined;
  let pad: Pad = IDLE;

  const lend = async (gone: () => boolean) => {
    const borrowed = (await pointer.lend()).match({
      Ok: (it): LentPointer | undefined => it,
      Err: (error) => {
        unusable = error.message;
        return undefined;
      },
    });
    if (borrowed === undefined) {
      return;
    }
    if (gone()) {
      borrowed.giveBack();
      return;
    }
    lent = borrowed;
    unusable = undefined;
    const ended = await borrowed.ended;
    if (lent === borrowed) {
      lent = undefined;
      pad = IDLE;
      tick.cancel();
      unusable = ended.match({ Ok: () => "The pointer was given back", Err: (error) => error.message });
    }
  };

  $effect(() => {
    let gone = false;
    lend(() => gone).catch((error: unknown) => {
      unusable = describe(error);
      failed("[touchpad] borrowing the pointer")(error);
    });
    return () => {
      gone = true;
      tick.cancel();
      const was = lent;
      lent = undefined;
      was?.giveBack();
    };
  });

  const act = (to: LentPointer, act: Act) => {
    switch (act.kind) {
      case "move":
        to.move(act.dx, act.dy);
        break;
      case "scroll":
        to.scroll(act.dx, act.dy);
        break;
      case "press":
        to.press(act.button);
        break;
      case "release":
        to.release(act.button);
        break;
    }
  };

  const feed = (touch: Touch) => {
    const next = touched(pad, touch, felt);
    pad = next.pad;
    const to = lent;
    if (to !== undefined) {
      for (const each of next.acts) {
        act(to, each);
      }
    }
    const due = deadline(pad, felt);
    if (due === undefined) {
      tick.cancel();
    } else {
      tick.start(Math.max(0, due - performance.now()), () => feed({ kind: "tick", t: performance.now() }));
    }
  };

  const finger = (kind: "down" | "move" | "up", event: PointerEvent): Touch => {
    const { x, y } = pointerAt(event);
    return { kind, id: event.pointerId, x, y, t: event.timeStamp };
  };

  // Fingers and pens only: the mouse is the pointer the pad drives, and a
  // click it makes on the pad would feed back into it.
  const touching = (event: PointerEvent) => event.pointerType !== "mouse";

  const pressed = (event: PointerEvent) => {
    if (!touching(event)) {
      return;
    }
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    feed(finger("down", event));
  };
  const dragged = (event: PointerEvent) => {
    if (!touching(event)) {
      return;
    }
    for (const each of event.getCoalescedEvents?.() ?? [event]) {
      feed(finger("move", each));
    }
  };
  const lifted = (event: PointerEvent) => {
    if (touching(event)) {
      feed(finger("up", event));
    }
  };
  const cancelled = (event: PointerEvent) => {
    if (touching(event)) {
      feed({ kind: "cancel", id: event.pointerId, t: event.timeStamp });
    }
  };
</script>

<div
  class="touchpad"
  class:unusable={unusable !== undefined}
  role="application"
  aria-label={label}
  aria-roledescription="touchpad"
  aria-disabled={unusable !== undefined}
  onpointerdown={pressed}
  onpointermove={dragged}
  onpointerup={lifted}
  onpointercancel={cancelled}
  oncontextmenu={(event) => event.preventDefault()}
>
  {#if unusable !== undefined}
    <p class="why">{unusable}</p>
  {:else}
    {@render children?.()}
  {/if}
</div>

<style>
  .touchpad {
    display: grid;
    place-items: center;
    block-size: 100%;
    inline-size: 100%;
    border: 1px solid var(--ui-border-normal);
    border-radius: 1rem;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-dark-foreground);
    touch-action: none;
    user-select: none;
  }

  .touchpad.unusable {
    opacity: 0.6;
  }

  .why {
    margin: 1rem;
    text-align: center;
  }
</style>
