<!--
  StatusNotifierItem icons. A click activates an icon, a right-click opens its
  menu, and a middle-click is its secondary action. An application with no
  menu on the bus is asked to show its own. Dragging an icon reorders the
  tray; the caret lists every app and extension, to pin and set up.
-->
<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { MenuEntry, WatchedMenu } from "@domicile-desktop/sdk/dbusmenu";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import type { TrayItem } from "@domicile-desktop/sdk/tray";
  import { BarItem, BarPanel } from "@domicile-svelte/bar";
  import { Menu } from "@domicile-svelte/menu";
  import { type DeskPoint, bottomLeftOf, deskPoint, rectOf, useDomicile, watch } from "@domicile-svelte/svelte";
  import { onDestroy } from "svelte";
  import { mdChevronDown } from "@domicile-svelte/theme/glyphs";

  import { entriesOf } from "./entries";
  import { statusNotifierKey } from "./order";
  import { dragToReorder, trayPins } from "./pins.svelte";
  import TrayPanel from "./TrayPanel.svelte";

  const {
    icon = () => undefined,
    onclose,
  }: {
    /** A theme icon's URL, for menus that name one. */
    icon?: (name: string | undefined) => string | undefined;
    /** A menu closed and gave up the keyboard: hand it back. */
    onclose?: () => void;
  } = $props();

  const { tray } = useDomicile();
  const items = watch(tray, "change", () => tray.items ?? []);
  const shown = $derived(trayPins.shown(items.current, (item) => statusNotifierKey(item.id)));

  let managing = $state(false);
  let caret = $state<HTMLElement>();
  const shut = () => {
    managing = false;
    onclose?.();
  };
  const anchors: Record<string, HTMLElement> = {};

  let open = $state.raw<{ id: string; title: string; at: DeskPoint; watched: WatchedMenu }>();
  let menu = $state.raw<readonly MenuEntry[]>();

  const failed = (error: unknown) => console.error("[bar-tray]", error);
  const sent = (request: Promise<Result<string, SystemError>>) => {
    request.then((result) => result.match({ Err: failed, Ok: () => undefined })).catch(failed);
  };

  const stop = () => {
    open?.watched.stop();
    open = undefined;
    menu = undefined;
  };
  const close = () => {
    stop();
    onclose?.();
  };
  onDestroy(stop);

  const click = (item: TrayItem) => {
    if (item.itemIsMenu || open?.id === item.id) {
      showMenu(item);
    } else {
      tray.activate(item.id, "primary");
    }
  };

  const showMenu = ({ id, title, bus, menu: path }: TrayItem) => {
    if (path === undefined) {
      tray.activate(id, "context");
      return;
    }
    if (open?.id === id) {
      close();
      return;
    }
    stop();
    const anchor = anchors[id];
    const at = anchor === undefined ? deskPoint({ x: 0, y: 0 }) : bottomLeftOf(rectOf(anchor));
    const watched = tray.menu({ bus, path }, (read) =>
      read.match({
        Ok: (entries) => {
          menu = entries;
        },
        Err: (error) => {
          failed(error);
          if (open?.watched === watched) {
            close();
          }
        },
      }),
    );
    open = { id, title, at, watched };
    // Applications fill their menu on this.
    sent(watched.aboutToShow(0));
  };

  // Its application may quit while the menu is open.
  $effect(() => {
    const id = open?.id;
    if (id !== undefined && !items.current.some((item) => item.id === id)) {
      close();
    }
  });
</script>

{#each shown as item (item.id)}
  {@const key = statusNotifierKey(item.id)}
  <!-- svelte-ignore a11y_no_static_element_interactions (dragging reorders; the button inside is what the keyboard reaches) -->
  <span
    bind:this={anchors[item.id]}
    data-tray-key={key}
    onpointerdown={(event) =>
      dragToReorder(event, key, (target) =>
        trayPins.move(
          items.current.map(({ id }) => statusNotifierKey(id)),
          key,
          target,
        ),
      )}
  >
    <BarItem
      title={item.title}
      expanded={item.itemIsMenu ? open?.id === item.id : undefined}
      onclick={() => click(item)}
      onauxclick={(event) => event.button === 1 && tray.activate(item.id, "secondary")}
      oncontextmenu={(event) => {
        event.preventDefault();
        showMenu(item);
      }}
    >
      {#if item.icon === undefined}
        <span role="img" aria-label={item.title}>{item.title.slice(0, 1)}</span>
      {:else}
        <img src={item.icon} alt={item.title} />
      {/if}
    </BarItem>
  </span>
{/each}

<span bind:this={caret}>
  <BarItem title="Tray icons" expanded={managing} onclick={() => (managing ? shut() : (managing = true))}>
    <span role="img" aria-label="Tray icons">{mdChevronDown}</span>
  </BarItem>
</span>

{#if managing}
  <BarPanel item={caret} label="Tray icons" width="360px" onclose={shut}>
    <TrayPanel items={items.current} />
  </BarPanel>
{/if}

{#if open !== undefined && menu !== undefined}
  {@const { id, title, at, watched } = open}
  {#key id}
    <Menu
      entries={entriesOf(menu, {
        click: (entry) => sent(watched.click(entry)),
        show: (entry) => sent(watched.aboutToShow(entry)),
        icon,
      })}
      label={title}
      {at}
      trigger={anchors[id]}
      onclose={close}
    />
  {/key}
{/if}

<style>
  span {
    display: inline-flex;
  }

  img {
    width: 20px;
    height: 20px;
  }
</style>
