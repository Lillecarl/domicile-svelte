<!--
  Browser extensions' actions, as Chrome's toolbar draws them. A click
  activates the extension and opens its popup, if it has one, below the bar.
  A right-click lists its commands and the items it adds to its menu, which
  act on the browser window last focused. They share the tray's order and
  pins: dragging one reorders them.
-->
<script lang="ts">
  import { BarItem } from "@domicile-svelte/bar";
  import { commandsOf, entriesOf, runsCommands } from "@domicile-svelte/extensions";
  import { type Entry, Menu } from "@domicile-svelte/menu";
  import {
    type DeskPoint,
    bottomLeftOf,
    deskPoint,
    rectOf,
    rightOf,
    screenOf,
    toScreen,
    useDomicile,
    watch,
  } from "@domicile-svelte/svelte";
  import { extensionKey } from "@domicile-svelte/bar-tray/order";
  import { dragToReorder, trayPins } from "@domicile-svelte/bar-tray/pins";

  import Popup from "./Popup.svelte";

  const {
    onclose,
  }: {
    /** A popup closed and gave up the keyboard: hand it back. */
    onclose?: () => void;
  } = $props();

  const { browser, extensions } = useDomicile();
  const list = watch(extensions, "change", () => (extensions.list ?? []).filter(({ enabled }) => enabled));
  const shown = $derived(trayPins.shown(list.current, ({ id }) => extensionKey(id)));

  let open = $state<{ id: string; url: string; profile: string; right: number }>();
  const anchors: Record<string, HTMLElement> = {};

  const show = (id: string, url: string, profile: string) => {
    const anchor = anchors[id];
    const screen = screenOf(anchor);
    const box = anchor === undefined ? undefined : toScreen(screen, rectOf(anchor));
    open = { id, url, profile, right: box === undefined ? 0 : Math.max(0, screen.area.width - rightOf(box)) };
  };

  const close = () => {
    open = undefined;
    onclose?.();
  };

  const click = (id: string, popup: string | undefined, profile: string) => {
    extensions.activate(id);
    if (open?.id === id) {
      close();
    } else if (popup !== undefined) {
      show(id, popup, profile);
    }
  };

  let menu = $state.raw<{ id: string; title: string; entries: Entry[]; at: DeskPoint }>();
  const closeMenu = () => {
    menu = undefined;
    onclose?.();
  };

  const own = (id: string, profile: string): Entry[] => {
    const options = extensions.installed?.find((each) => each.id === id)?.optionsUrl;
    return [
      ...commandsOf(extensions, id).map(({ name, description, keys }): Entry => ({
        kind: "item",
        key: `command:${name}`,
        label: description || (name === "_execute_action" ? "Open" : name),
        enabled: true,
        hint: keys?.label,
        run: () => extensions.runCommand(id, name),
      })),
      { kind: "separator", key: "items" },
      ...(options === undefined
        ? []
        : [
            {
              kind: "item" as const,
              key: "options",
              label: "Options",
              enabled: true,
              run: () => browser.open(options, { profile }),
            },
          ]),
      {
        kind: "item",
        key: "unpin",
        label: "Keep off the bar",
        enabled: true,
        run: () => trayPins.setPinned(extensionKey(id), false),
      },
    ];
  };

  const showMenu = (event: MouseEvent, id: string, title: string, profile: string) => {
    event.preventDefault();
    if (!runsCommands(extensions)) {
      return;
    }
    const anchor = anchors[id];
    const at = anchor === undefined ? deskPoint({ x: 0, y: 0 }) : bottomLeftOf(rectOf(anchor));
    extensions
      .menu(id)
      .then((items) => {
        const entries: Entry[] = [
          ...entriesOf(items, (item) => extensions.runMenuItem(item)),
          { kind: "separator", key: "own" },
          ...own(id, profile),
        ];
        open = undefined;
        menu = { id, title, entries, at };
      })
      .catch((error: unknown) => console.error("[bar-extensions] menu:", error));
  };

  $effect(() => extensions.on("popup", ({ id, popup, profile }) => show(id, popup, profile)));
</script>

{#each shown as extension (extension.id)}
  {@const key = extensionKey(extension.id)}
  <!-- svelte-ignore a11y_no_static_element_interactions (dragging reorders; the button inside is what the keyboard reaches) -->

  <span
    class="action"
    bind:this={anchors[extension.id]}
    data-tray-key={key}
    onpointerdown={(event) =>
      dragToReorder(event, key, (target) =>
        trayPins.move(
          list.current.map(({ id }) => extensionKey(id)),
          key,
          target,
        ),
      )}
  >
    <BarItem
      title={extension.title || extension.name}
      expanded={extension.popup === undefined ? undefined : open?.id === extension.id}
      onclick={() => click(extension.id, extension.popup, extension.profile)}
      oncontextmenu={(event) => showMenu(event, extension.id, extension.title || extension.name, extension.profile)}
    >
      <img src={extension.icon} alt={extension.title || extension.name} />
      {#if extension.badgeText !== ""}
        <span class="badge" style:background={extension.badgeColor}>{extension.badgeText}</span>
      {/if}
    </BarItem>
  </span>
{/each}

{#if open !== undefined}
  {#key open}
    <Popup url={open.url} profile={open.profile} right={open.right} trigger={anchors[open.id]} onclose={close} />
  {/key}
{/if}

{#if menu !== undefined}
  {#key menu}
    <Menu entries={menu.entries} at={menu.at} label={menu.title} trigger={anchors[menu.id]} onclose={closeMenu} />
  {/key}
{/if}

<style>
  .action {
    position: relative;
    display: inline-flex;
  }

  img {
    width: 18px;
    height: 18px;
  }

  .badge {
    position: absolute;
    right: 2px;
    bottom: 2px;
    padding: 0 3px;
    border-radius: 4px;
    font-size: 9px;
    line-height: 12px;
    color: #fff;
  }
</style>
