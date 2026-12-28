<!--
  What pages ask for over their windows: a page's context menu, and the files
  a page asks to open, one chooser at a time, oldest first. Drawn on the
  screen with the keyboard, out of any tile, whose transform and clip would
  place them; as a size container, so what is fixed in it is placed on that
  screen.
-->
<script lang="ts">
  import { type PortalAnswer, PortalAnswerKind } from "@domicile-desktop/sdk/portal";
  import { type Entry, Menu } from "@domicile-svelte/menu";
  import type { DeskPoint } from "@domicile-svelte/svelte";
  import { FileChooser } from "@domicile-svelte/portals";

  import type { Box } from "./columns";
  import { chooserOf } from "./page-files";

  const {
    screen,
    box,
    refocus,
  }: {
    /** The screen's name, for what places itself by `data-screen`. */
    screen: string;
    /** The screen's box on the page. */
    box: Box;
    /** Gives the keyboard back to the window, once nothing here has it. */
    refocus: () => void;
  } = $props();

  type Shown = { entries: Entry[]; at: DeskPoint; onclose?: (() => void) | undefined };
  let menu = $state.raw<Shown>();
  let choosing = $state.raw<readonly DomicileFileChooserEvent[]>([]);

  const closeMenu = (which: Shown | undefined) => {
    if (menu === which) {
      menu = undefined;
      refocus();
    }
    which?.onclose?.();
  };

  /** Shows `entries` at `at` in place of any menu shown; the answer closes it. */
  export const openMenu = (entries: Entry[], at: DeskPoint, onclose?: () => void) => {
    const replaced = menu;
    const next = { entries, at, onclose };
    menu = next;
    replaced?.onclose?.();
    return () => closeMenu(next);
  };

  /** Asks for files once the chooser shown before it is answered. */
  export const askFiles = (request: DomicileFileChooserEvent) => {
    choosing = [...choosing, request];
  };

  const answerFiles = (request: DomicileFileChooserEvent) => (answer: PortalAnswer) => {
    choosing = choosing.filter((each) => each !== request);
    try {
      if (answer.kind === PortalAnswerKind.FileChooser) {
        request.choose(answer.chosen.paths);
      } else {
        request.cancel();
      }
    } catch (error) {
      // Its page went meanwhile, or it takes no such paths.
      console.error("[windows] files", error);
    }
    if (choosing.length === 0) {
      refocus();
    }
  };
</script>

<div
  class="here"
  data-screen={screen}
  style:left="{box.x}px"
  style:top="{box.y}px"
  style:width="{box.width}px"
  style:height="{box.height}px"
>
  {#if choosing[0] !== undefined}
    {const request = $derived(choosing[0])}
    {#key request}
      <FileChooser body={chooserOf(request)} answer={answerFiles(request)} />
    {/key}
  {/if}

  {#if menu !== undefined}
    {#key menu}
      <Menu entries={menu.entries} at={menu.at} label="Page" onclose={() => closeMenu(menu)} />
    {/key}
  {/if}
</div>

<style>
  /* Only what is drawn in it takes the pointer. */
  .here {
    position: absolute;
    pointer-events: none;
    container-type: size;
  }

  .here > :global(*) {
    pointer-events: auto;
  }
</style>
