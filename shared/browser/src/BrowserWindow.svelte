<!--
  A browser window: an address bar over the page. An extension's popup window
  and a site's app window get no address bar, as in Chrome.
-->
<script lang="ts">
  import { acceleratedBy, appMenu, appPopupMenu, openedByMnemonic } from "@domicile-desktop/sdk/app-menu";
  import type { BrowserWindow } from "@domicile-desktop/sdk/desktop/browser";
  import { messageBox } from "@domicile-desktop/sdk/message-box";
  import {
    WEBVIEW_CONTEXT_MENU_EVENT,
    WEBVIEW_FAVICON_CHANGE_EVENT,
    WEBVIEW_FILE_CHOOSER_EVENT,
    WEBVIEW_FOCUS_REQUEST_EVENT,
    WEBVIEW_GUEST_FOCUS_EVENT,
    WEBVIEW_GUEST_KEYDOWN_EVENT,
    WEBVIEW_GUEST_KEYUP_EVENT,
    WEBVIEW_LOAD_PROGRESS_CHANGE_EVENT,
    WEBVIEW_LOADING_CHANGE_EVENT,
    WEBVIEW_PAGE_CHANGE_EVENT,
    WEBVIEW_PAGE_FAILURE_CHANGE_EVENT,
    WEBVIEW_PAGE_FULLSCREEN_CHANGE_EVENT,
    WEBVIEW_RENDER_PROCESS_CHANGE_EVENT,
    WEBVIEW_SITE_PRIVACY_CHANGE_EVENT,
    WEBVIEW_ZOOM_CHANGE_EVENT,
    WEBVIEW_ZOOM_IN_REQUEST_EVENT,
    WEBVIEW_ZOOM_OUT_REQUEST_EVENT,
  } from "@domicile-desktop/sdk/webview-element";
  import { commandFor, extensionItemsOf, runsCommands } from "@domicile-svelte/extensions";
  import type { Entry } from "@domicile-svelte/menu";
  import {
    type DeskPoint,
    atOffset,
    bottomLeftOf,
    makeWebview,
    type Motion,
    rectOf,
    setMotion,
    useBack,
    useDomicile,
    watch,
  } from "@domicile-svelte/svelte";
  import { tick, untrack } from "svelte";
  import {
    mdIncognito,
    mdLock,
    mdLockOpen,
    mdShield,
    mdShieldOff,
    mdStar,
    mdStarOutline,
  } from "@domicile-svelte/theme/glyphs";

  import AppMenuBar from "./AppMenuBar.svelte";
  import { addressOf } from "./address";
  import { AddressSuggestions, type Row } from "./address-suggestions.svelte";
  import { appEntries, boxAsk } from "./app-menu";
  import { Asking, type Hears } from "./asking.svelte";
  import Find from "./Find.svelte";
  import History from "./History.svelte";
  import PageAsk from "./PageAsk.svelte";
  import PageButtons from "./PageButtons.svelte";
  import PageHints from "./PageHints.svelte";
  import PagePicker from "./PagePicker.svelte";
  import PageProblem from "./PageProblem.svelte";
  import { usePageBar } from "./page-bar.svelte";
  import { useGrants } from "./grants.svelte";
  import { useSearch } from "./search.svelte";
  import { isBookmarked } from "./bookmarks";
  import { useBookmarks } from "./bookmarks.svelte";
  import { completed, recordable } from "./visits";
  import { useHistory } from "./visits.svelte";
  import { pageMenu } from "./page-menu";
  import PageView from "./PageView.svelte";
  import Permission from "./Permission.svelte";
  import { permissionMenu } from "./permissions";
  import { type Problem, problemOf } from "./problem";
  import { type Shield, shieldMenu, shieldOf, siteOf } from "./site";
  import { zoomedIn, zoomedOut } from "./zoom";

  const {
    window: browserWindow,
    onfocus,
    onfocusrequest,
    onmenu,
    onfiles,
    onunload,
    onfullscreen,
    onfavicon,
    onnewtab,
    onreopen,
    findTab,
    onswitch,
    fullscreen,
    active,
    drawn,
    motion = "settled",
  }: {
    /** The page's icon changed, to this address; empty for none. */
    onfavicon?: (url: string) => void;
    /** Ctrl+T was pressed: open a blank page as a tab of this window. */
    onnewtab?: () => void;
    /** Ctrl+Shift+T was pressed: open the window closed last again. */
    onreopen?: () => void;
    /** The key of another window showing this address, to switch to instead of loading it again. */
    findTab?: (url: string) => string | undefined;
    /** A suggestion open in the window with this key was chosen: show that window. */
    onswitch?: (key: string) => void;
    /** The page or the user asks for fullscreen, or out of it. */
    onfullscreen: (on: boolean) => void;
    /** Whether the window has the keyboard, or had it last. */
    active: boolean;
    /** Whether the window fills the screen. */
    fullscreen: boolean;
    /** The page asks for files, or where to save one: draw a picker and answer it. */
    onfiles: (request: DomicileFileChooserEvent) => void;
    /** Whether to show the page. It runs on while it is not shown, until the engine unloads it. */
    drawn: boolean;
    /** How the window's tile moves: the engine shows the page as it is meanwhile, and a sweep may hide it. */
    motion?: Motion;
    /** Unload was chosen: hide the page and free its memory. None, and it is not offered. */
    onunload: (() => void) | undefined;
    window: BrowserWindow;
    /** The page or the address bar took focus. */
    onfocus: () => void;
    /** The page or an extension asked to be raised. */
    onfocusrequest: () => void;
    /** Draw this menu there, on the screen. The answer puts it away. */
    onmenu: (entries: Entry[], at: DeskPoint, onclose?: () => void) => () => void;
  } = $props();
  const suggestionsId = $props.id();

  const { browser, extensions, processes } = useDomicile();

  type Page = HTMLWebViewElement;

  let frame = $state<HTMLElement>();
  let address = $state<HTMLInputElement>();
  let page = $state<Page>();
  let url = $state("");
  let typed = $state("");
  // The address shows as its site until it is clicked, or Ctrl+L.
  let editingAddress = $state(false);
  let shield = $state.raw<Shield>();
  const site = $derived(siteOf(url));
  const pageBar = usePageBar();
  const search = useSearch();
  const browsing = useHistory();
  // The list under the address bar: shown from the first key typed until the
  // bar is left or Escape. `literal` is the line as typed, without the host
  // the bar completed it to.
  let suggesting = $state(false);
  let literal = $state("");
  let highlighted = $state(0);
  const suggestions = new AddressSuggestions(
    {
      open: () => suggesting,
      typed: () => typed,
      literal: () => literal,
      isPrivate: () => browserWindow.isPrivate,
      profile: () => browserWindow.profile,
      engine: () => search.engine,
      template: () => search.suggestions,
      visits: () => browsing?.visits ?? [],
      bookmarks: () => bookmarks?.list ?? [],
      tabOf: (url) => findTab?.(url),
    },
    browser,
  );
  const rows = $derived(suggestions.rows);
  const bookmarks = useBookmarks();
  const starred = $derived(bookmarks !== undefined && isBookmarked(bookmarks.list, url));
  const toggleBookmark = () => {
    if (bookmarks !== undefined && recordable(url)) {
      bookmarks.toggle(url, browserWindow.title);
    }
  };
  let finding = $state(false);
  let historyShown = $state(false);
  let historyBox = $state<ReturnType<typeof History> | null>();
  let zoom = $state(1);
  let loading = $state(false);
  let loaded = $state(0);
  let favicon = $state("");
  let problem = $state.raw<Problem>();
  let problemBox = $state<ReturnType<typeof PageProblem> | null>();
  let finder = $state<ReturnType<typeof Find> | null>();
  let picker = $state<ReturnType<typeof PagePicker> | null>();
  let shown = $state<ReturnType<typeof PageAsk>>();
  // The SDK hands the engine's null as undefined. A site opened as an app
  // (`domicile open --app`) is drawn as an application, without one too.
  // A private window's address bar, title and what is drawn over its page are
  // marked so the engine hides them from agents: screenshots black them out,
  // and the shell's accessibility tree names none of their text.
  const hidden = $derived(browserWindow.isPrivate ? "" : undefined);
  const chrome = $derived(!fullscreen && browserWindow.popupWindow === undefined && !browserWindow.isApp);

  // The page that had the keyboard: the window's, or a view of its app's.
  let last: EventTarget | null = null;

  // What an Electron app says of its window.
  const allViews = watch(browser, "change", () => browser.views);
  const views = $derived((allViews.current ?? []).filter(({ parent }) => parent === id));
  const read = <Value,>(text: string | undefined, parse: (text: string) => Value): Value | undefined => {
    try {
      return text === undefined ? undefined : parse(text);
    } catch (error) {
      console.error("[windows] app", error);
      return undefined;
    }
  };
  const menuText = $derived(browserWindow.menu);
  const menu = $derived(read(menuText, appMenu) ?? []);
  let altAlone = false;
  // A bar that hides itself, shown by Alt.
  let barShown = $state(false);
  let bar = $state<ReturnType<typeof AppMenuBar> | null>();
  const hasBar = $derived(!fullscreen && menu.length > 0 && browserWindow.menuBarVisible);
  const showsBar = $derived(hasBar && (!browserWindow.menuBarAutoHide || barShown));
  const chooseMenu = (entry: number) => browser.clickMenu(id, entry);
  // Whether `event` is the app's: an accelerator, or Alt and a menu's letter.
  const menuKey = (event: KeyboardEvent) => {
    const accelerated = acceleratedBy(menu, event);
    const opened = hasBar ? openedByMnemonic(menu, event) : undefined;
    if (accelerated !== undefined) {
      chooseMenu(accelerated.id);
    } else if (opened !== undefined) {
      barShown = true;
      void tick().then(() => bar?.open(opened.id));
    }
    return accelerated !== undefined || opened !== undefined;
  };

  const boxText = $derived(browserWindow.messageBox);
  $effect(() => {
    const box = read(boxText, messageBox);
    const window = id;
    if (box === undefined || page === undefined) {
      return undefined;
    }
    const asker = { target: null };
    untrack(() =>
      asking.ask(
        "app",
        asker,
        boxAsk(box, (button, ticked) => browser.answerMessageBox(window, button, ticked)),
      ),
    );
    return () => untrack(() => asking.withdraw("app", asker));
  });

  const popupText = $derived(browserWindow.popupMenu);
  $effect(() => {
    const text = popupText;
    const window = id;
    if (text === undefined || page === undefined) {
      return undefined;
    }
    const box = rectOf(page);
    return untrack(() => {
      const popup = read(text, appPopupMenu);
      let chosen = 0;
      let answered = false;
      const answer = () => {
        if (!answered) {
          answered = true;
          browser.answerPopupMenu(window, chosen);
        }
      };
      if (popup === undefined) {
        answer();
        return undefined;
      }
      const entries = appEntries(popup.entries, (entry) => (chosen = entry));
      const close = onmenu(entries, atOffset(box, popup.at), answer);
      return () => {
        // The app took it back, or has another: no answer.
        answered = true;
        close();
      };
    });
  });

  // The list hands a new object on every change; the view follows the id.
  const id = $derived(browserWindow.id);

  const hasKeyboard = () => frame?.contains(document.activeElement) === true;
  // The keyboard back to the page, if what asked had it.
  const regain = (had: boolean) => {
    if (active && had) {
      void tick().then(() => {
        if (active) {
          focus();
        }
      });
    }
  };
  const grants = useGrants();
  const asking = new Asking({ hasKeyboard, regain, focus: () => focus() }, processes, grants);

  const mountView = (frame: HTMLElement, id: string) => {
    // A window shows in one view at a time: create it here, once.
    const view = makeWebview<Page>(
      { window: id },
      untrack(() => motion),
    );
    // An app's views are in the frame too, and its events bubble.
    const stop = new AbortController();
    const hears: Hears = (name, heard) =>
      frame.addEventListener(name, heard as (event: Event) => void, { signal: stop.signal });
    let shown = "";
    const changed = () => {
      // A window opened at a URL is blank at first, so its bar took the focus.
      const loaded = blank(shown) && !blank(view.url) && typed === shown;
      const editing = document.activeElement === address;
      if (!editing || loaded) {
        typed = view.url;
      }
      if (editing && loaded) {
        view.focus();
      }
      shown = view.url;
      url = view.url;
    };
    view.addEventListener(WEBVIEW_PAGE_CHANGE_EVENT, changed);
    const readShield = () => {
      shield = shieldOf(view);
    };
    readShield();
    view.addEventListener(WEBVIEW_SITE_PRIVACY_CHANGE_EVENT, readShield);
    const readProblem = () => {
      const had = hasKeyboard();
      const was = problem;
      problem = problemOf(view);
      if (problem !== was) {
        regain(had);
      }
    };
    readProblem();
    view.addEventListener(WEBVIEW_PAGE_FAILURE_CHANGE_EVENT, readProblem);
    view.addEventListener(WEBVIEW_RENDER_PROCESS_CHANGE_EVENT, readProblem);
    const readLoading = () => {
      loading = view.loading;
      loaded = view.loadProgress;
    };
    readLoading();
    view.addEventListener(WEBVIEW_LOADING_CHANGE_EVENT, readLoading);
    view.addEventListener(WEBVIEW_LOAD_PROGRESS_CHANGE_EVENT, readLoading);
    const readFavicon = () => {
      favicon = view.favicon;
      onfavicon?.(favicon);
    };
    readFavicon();
    view.addEventListener(WEBVIEW_FAVICON_CHANGE_EVENT, readFavicon);
    const readZoom = () => (zoom = view.zoom);
    readZoom();
    view.addEventListener(WEBVIEW_ZOOM_CHANGE_EVENT, readZoom);
    view.addEventListener(WEBVIEW_ZOOM_IN_REQUEST_EVENT, zoomIn);
    view.addEventListener(WEBVIEW_ZOOM_OUT_REQUEST_EVENT, zoomOut);
    hears(WEBVIEW_GUEST_FOCUS_EVENT, (event) => {
      last = event.target;
      onfocus();
    });
    view.addEventListener(WEBVIEW_PAGE_FULLSCREEN_CHANGE_EVENT, () => onfullscreen(view.pageFullscreen));
    hears(WEBVIEW_FOCUS_REQUEST_EVENT, (event) => {
      last = event.target;
      onfocusrequest();
    });
    // The page saw the chord first and let it through.
    hears(WEBVIEW_GUEST_KEYDOWN_EVENT, (event) => {
      altAlone = event.key === "Alt" && (altAlone || !event.repeat);
      if (menuKey(event)) {
        event.preventDefault();
        return;
      }
      const binding = event.target === view ? bindings[chordOf(event)] : undefined;
      const extension = binding === undefined && runsCommands(extensions) ? commandFor(extensions, event) : undefined;
      if (binding !== undefined) {
        event.preventDefault();
        binding();
      } else if (extension !== undefined) {
        event.preventDefault();
        extensions.runCommand(extension.id, extension.command.name);
      }
    });
    hears(WEBVIEW_GUEST_KEYUP_EVENT, (event) => {
      if (event.key === "Alt" && altAlone) {
        altAlone = false;
        barShown = !barShown;
      }
    });
    view.addEventListener(WEBVIEW_CONTEXT_MENU_EVENT, (event) => {
      const box = rectOf(view);
      const entries = pageMenu(
        event,
        {
          canGoBack: view.canGoBack,
          canGoForward: view.canGoForward,
          back: () => view.goBack(),
          forward: () => view.goForward(),
          reload: () => view.reload(),
          open: (url) => browser.open(url),
          search: search.engine,
        },
        extensionItemsOf(event),
        [
          ...permissionsOf(view),
          ...(onunload === undefined
            ? []
            : [{ kind: "item" as const, key: "unload", label: "Unload", enabled: true, run: onunload }]),
        ],
      );
      onmenu(entries, atOffset(box, event));
    });
    // Uploads and downloads. Unclaimed, it is canceled.
    hears(WEBVIEW_FILE_CHOOSER_EVENT, (event) => {
      event.preventDefault();
      onfiles(event);
    });
    asking.hear(hears);
    frame.append(view);
    page = view;
    if (sentTo !== undefined) {
      view.src = sentTo;
      sentTo = undefined;
    }
    changed();
    return () => {
      stop.abort();
      view.remove();
      page = undefined;
      asking.clear();
      finding = false;
      problem = undefined;
      shield = undefined;
    };
  };

  // Untracked past `frame` and `id`: anything else read here would remake the
  // view, and the page with it.
  $effect(() => {
    if (frame !== undefined && drawn) {
      const target = frame;
      const window = id;
      return untrack(() => mountView(target, window));
    }
  });

  $effect(() => {
    if (page !== undefined) {
      setMotion(page, motion);
    }
  });

  // A page asks for fullscreen before its window has it: only the window
  // leaving takes the page out.
  let wasFullscreen = false;
  $effect(() => {
    if (wasFullscreen && !fullscreen && page?.pageFullscreen === true) {
      page.exitPageFullscreen();
    }
    wasFullscreen = fullscreen;
  });

  // Where `goTo` sends a page no view shows, for the view it gets.
  let sentTo: string | undefined;
  /** Send the page to `url`, once a view shows it. */
  export const goTo = (url: string) => {
    if (page === undefined) {
      sentTo = url;
    } else {
      page.src = url;
    }
  };

  const blank = (url: string) => url === "" || url === "about:blank";

  /** Focus the page, or the address bar while the page is blank. */
  export const focus = () => {
    if (shown !== undefined && shown !== null && asking.queue[0]?.ask.aside !== true) {
      shown.focus();
    } else if (asking.picking !== undefined) {
      picker?.focus();
    } else if (problem !== undefined) {
      problemBox?.focus();
    } else if (chrome && blank(page?.url ?? "")) {
      editAddress();
    } else {
      pageFocused()?.focus();
    }
  };
  const pageFocused = () => (last instanceof HTMLElement && frame?.contains(last) === true ? last : page);

  const editAddress = () => {
    if (chrome) {
      editingAddress = true;
      // Drawn on the next tick, when it showed the site.
      void tick().then(() => {
        address?.focus();
        address?.select();
      });
    }
  };

  // A phone's Back button steps the focused page back through its history.
  const backButton = useBack();
  $effect(() => {
    if (backButton !== undefined && active) {
      return backButton.take(() => {
        if (page?.canGoBack !== true) {
          return false;
        }
        page.goBack();
        return true;
      });
    }
  });

  // The focused window's controls are in the shell's bar, while it has one.
  // An app window has none, so its title is there instead: the bar's own
  // title knows only native windows.
  $effect(() => {
    if (pageBar !== undefined && active && drawn) {
      return pageBar.show(chrome ? controls : appTitle, !chrome);
    }
  });

  const showShield = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    const view = page;
    if (view === undefined || shield === undefined) {
      return;
    }
    const at = bottomLeftOf(rectOf(event.currentTarget));
    // A mode or protection applies from the next request.
    onmenu(
      shieldMenu(shield, {
        setMode: (mode, scope) => {
          view.setBlockAdsAndTrackers(mode, scope);
          view.reload();
        },
        setProtection: (protection, on, scope) => {
          view.setPrivacyProtection(protection, on, scope);
          view.reload();
        },
        openPopup: (id) => view.openBlockedPopup(id),
      }),
      at,
    );
  };

  const zoomIn = () => page?.setZoom(zoomedIn(page.zoom));
  const zoomOut = () => page?.setZoom(zoomedOut(page.zoom));
  const unzoom = () => page?.setZoom(1);

  // The guest has none of Chrome's own keys.
  const bindings: Record<string, () => void> = {
    "Ctrl+l": editAddress,
    "Ctrl+t": () => onnewtab?.(),
    "Ctrl+Shift+T": () => onreopen?.(),
    // Not Ctrl+D, which pagekeys scrolls with, as vim does.
    "Ctrl+Shift+D": toggleBookmark,
    "Ctrl+h": () => {
      if (browsing !== undefined) {
        historyShown = true;
        historyBox?.focus();
      }
    },
    "Ctrl+p": () => page?.print(),
    "Ctrl+Shift+I": () => page?.inspect(),
    F12: () => page?.inspect(),
    "Ctrl+f": () => {
      finding = true;
      finder?.focus();
    },
    // The key plus is on, with Shift or without.
    "Ctrl++": zoomIn,
    "Ctrl+=": zoomIn,
    "Ctrl+Shift++": zoomIn,
    "Ctrl+-": zoomOut,
    "Ctrl+0": unzoom,
    "Ctrl+r": () => page?.reload(),
    F11: () => onfullscreen(!fullscreen),
    "Alt+ArrowLeft": () => page?.goBack(),
    "Alt+ArrowRight": () => page?.goForward(),
  };

  const chordOf = (event: KeyboardEvent) =>
    [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.key].filter(Boolean).join("+");

  const addressKey = (event: KeyboardEvent) => {
    const chord = chordOf(event);
    if (event.key === "Escape" && suggesting) {
      // The first Escape closes the list and drops the completion, as Firefox's.
      event.preventDefault();
      suggesting = false;
      typed = literal;
    } else if (event.key === "Escape") {
      typed = page?.url ?? "";
      page?.focus();
    } else if (chord === "Ctrl+l") {
      event.preventDefault();
      address?.select();
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && rows.length > 0) {
      event.preventDefault();
      highlighted = (highlighted + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length;
    } else if (chord === "Shift+Delete" && rows[highlighted]?.visit === true) {
      event.preventDefault();
      browsing?.forget(rows[highlighted]?.url ?? "");
      highlighted = Math.min(highlighted, rows.length - 2);
    }
  };

  // Typing at the end of the line completes it to a visited host, selected so
  // the next key replaces it. Deleting never completes, or it would come back.
  const addressInput = (event: Event & { currentTarget: HTMLInputElement }) => {
    const input = event.currentTarget;
    literal = input.value;
    suggesting = true;
    highlighted = 0;
    const inserting = event instanceof InputEvent && event.inputType.startsWith("insert");
    const done =
      inserting && input.selectionStart === input.value.length && browsing !== undefined && !browserWindow.isPrivate
        ? completed(browsing.visits, input.value, Date.now())
        : undefined;
    if (done !== undefined) {
      input.value = done;
      typed = done;
      input.setSelectionRange(literal.length, done.length);
    }
  };

  const open = (to: string) => {
    suggesting = false;
    if (page !== undefined) {
      page.src = to;
      page.focus();
    }
  };

  // The page's keys, while what the shell draws over it has the keyboard.
  const keydown = (event: KeyboardEvent) => {
    const binding = event.defaultPrevented ? undefined : bindings[chordOf(event)];
    if (binding !== undefined) {
      event.preventDefault();
      binding();
    }
  };

  const permissionsOf = (view: Page) =>
    permissionMenu(view.sitePermissions(), (permission, setting) => view.setSitePermission(permission, setting));

  const showPermissions = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    const [menu] = page === undefined ? [] : permissionsOf(page);
    if (menu?.kind === "item" && menu.submenu !== undefined) {
      onmenu([...menu.submenu], bottomLeftOf(rectOf(event.currentTarget)));
    }
  };

  // This window keeps its page; the bar shows it again.
  const openPrivately = (to: string) => {
    suggesting = false;
    typed = url;
    browser.openPrivate(to);
  };

  const choose = (row: Row) => {
    if (row.tab !== undefined && onswitch !== undefined) {
      suggesting = false;
      onswitch(row.tab);
    } else if (row.privately === true) {
      openPrivately(row.url);
    } else {
      open(row.url);
    }
  };

  const go = (text: string) => {
    const row = rows[highlighted];
    const to = addressOf(text, search.engine);
    if (row !== undefined) {
      choose(row);
    } else if (to?.private === true && !browserWindow.isPrivate) {
      openPrivately(to.url);
    } else if (to !== undefined) {
      open(to.url);
    }
  };
</script>

{#snippet appTitle()}
  {#if browserWindow.title !== ""}<span class="app-title" title={browserWindow.title} data-domicile-private={hidden}>
      {browserWindow.title}
    </span>{/if}
{/snippet}

{#snippet controls()}
  <!-- In the bar, the page's keys come here: the window's frame is not around it. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (keys bubble here from the address field and buttons) -->
  <form
    data-domicile-private={hidden}
    class={{ "in-bar": pageBar !== undefined, private: browserWindow.isPrivate }}
    onkeydown={pageBar === undefined ? undefined : keydown}
    onsubmit={(event) => {
      event.preventDefault();
      go(typed);
    }}
  >
    {#if browserWindow.isPrivate}
      <span class="private-badge" title="Private window: no history, no suggestions, hidden from agents">
        <span aria-hidden="true">{mdIncognito}</span> Private
      </span>
    {/if}
    {#if page !== undefined}<PageButtons view={page} {loading} {onmenu} />{/if}
    <!-- A page may take the right click that opens this menu too. -->
    <button
      type="button"
      title={site?.secure === false ? "Not secure · site permissions" : "Site permissions"}
      aria-label="Site permissions"
      class={{ insecure: site?.secure === false }}
      onmousedown={(event) => event.preventDefault()}
      onclick={showPermissions}
    >
      {site?.secure === false ? mdLockOpen : mdLock}
    </button>
    {#if shield !== undefined}
      <button
        type="button"
        title={shield.popups.length === 0
          ? "Ads, trackers and privacy"
          : `Ads, trackers and privacy · ${shield.popups.length} popup${shield.popups.length === 1 ? "" : "s"} blocked`}
        aria-label="Ads, trackers and privacy: {shield.blocked} blocked"
        class={{ off: shield.mode === "off", popups: shield.popups.length > 0 }}
        onmousedown={(event) => event.preventDefault()}
        onclick={showShield}
      >
        {shield.mode === "off" ? mdShieldOff : mdShield}{#if shield.blocked > 0}<span class="count">
            {shield.blocked}
          </span>{/if}
      </button>
    {/if}
    {#if favicon !== ""}
      {#key favicon}
        <img
          src={favicon}
          alt=""
          onerror={(event) => event.currentTarget instanceof HTMLElement && (event.currentTarget.hidden = true)}
        />
      {/key}
    {/if}
    {#if editingAddress || site === undefined}
      <input
        bind:this={address}
        bind:value={typed}
        onkeydown={addressKey}
        oninput={addressInput}
        onblur={() => {
          editingAddress = false;
          suggesting = false;
          typed = url;
        }}
        spellcheck="false"
        placeholder="Search or type a URL"
        role="combobox"
        aria-label="Search or type a URL"
        aria-autocomplete="both"
        aria-controls={suggestionsId}
        aria-expanded={rows.length > 0}
      />
      {#if rows.length > 0}
        <div class="suggestions" id={suggestionsId} role="listbox" aria-label="Suggestions">
          {#each rows as row, index (row.url)}
            <button
              type="button"
              role="option"
              tabindex="-1"
              class={{ highlighted: index === highlighted }}
              aria-selected={index === highlighted}
              title={row.url}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => choose(row)}
            >
              <span class="icon" aria-hidden="true">{row.icon}</span>
              <span class="label">{row.label}</span>
              <span class="detail">{row.detail}</span>
            </button>
          {/each}
        </div>
      {/if}
    {:else}
      <button type="button" class="site" title={url} onclick={editAddress}>
        <span class="host">{site.host}</span><span class="rest">{site.rest}</span>
      </button>
    {/if}
    {#if bookmarks !== undefined && recordable(url)}
      <button
        type="button"
        class={{ starred }}
        title={starred ? "Remove the bookmark (Ctrl+Shift+D)" : "Bookmark this page (Ctrl+Shift+D)"}
        aria-label={starred ? "Remove the bookmark" : "Bookmark this page"}
        aria-pressed={starred}
        onmousedown={(event) => event.preventDefault()}
        onclick={toggleBookmark}
      >
        {starred ? mdStar : mdStarOutline}
      </button>
    {/if}
    {#if Math.abs(zoom - 1) > 0.001}
      <button
        type="button"
        title="Reset the zoom"
        aria-label="Reset the zoom from {Math.round(zoom * 100)}%"
        onmousedown={(event) => event.preventDefault()}
        onclick={unzoom}
      >
        {Math.round(zoom * 100)}%
      </button>
    {/if}
    {#if loading}
      <div
        class="progress"
        role="progressbar"
        aria-label="Loading"
        aria-valuenow={Math.round(loaded * 100)}
        style:width="{loaded * 100}%"
      ></div>
    {/if}
  </form>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions (focus and keys bubble here from the page and its controls) -->
<div class="browser" data-domicile-private={hidden} onfocusin={onfocus} onkeydown={keydown}>
  {#if chrome && pageBar === undefined}
    {@render controls()}
  {/if}
  {#if showsBar}
    <AppMenuBar bind:this={bar} entries={menu} {onmenu} onchoose={chooseMenu} onclose={() => (barShown = false)} />
  {/if}
  <div class="page" bind:this={frame}>
    {#if drawn}
      {#each views as view (view.id)}<PageView {view} {motion} />{/each}
    {/if}
    {#if page !== undefined}<PageHints view={page} />{/if}
    {#if asking.request !== undefined}<Permission request={asking.request} />{/if}
    {#if problem !== undefined && page !== undefined}
      <PageProblem bind:this={problemBox} {problem} view={page} />
    {/if}
    {#if finding && page !== undefined}
      <Find
        bind:this={finder}
        view={page}
        onclose={() => {
          finding = false;
          page?.focus();
        }}
      />
    {/if}
    {#if historyShown && browsing !== undefined}
      <History
        bind:this={historyBox}
        history={browsing}
        onopen={(to) => {
          historyShown = false;
          open(to);
        }}
        onclose={() => {
          historyShown = false;
          page?.focus();
        }}
      />
    {/if}
    {#if asking.picking !== undefined}
      {const event = $derived(asking.picking)}
      {#key event}
        <PagePicker
          bind:this={picker}
          request={event}
          {active}
          onchoose={(value) => asking.picked(() => event.choose(value))}
          oncancel={() => asking.picked(() => event.cancel())}
        />
      {/key}
    {/if}
    {#if asking.queue[0] !== undefined}
      {const { event, ask } = $derived(asking.queue[0])}
      {#key event}
        <PageAsk
          bind:this={shown}
          {ask}
          {active}
          onlink={(url) => browser.open(url)}
          onanswered={(answer) => asking.answered(event, answer)}
        />
      {/key}
    {/if}
  </div>
</div>

<style>
  .browser {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    background: var(--ui-global-dark-background);
  }

  form {
    position: relative;
    display: flex;
    gap: 4px;
    padding: 4px;
  }

  button {
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ui-global-dark-foreground);
    font: var(--ui-text) var(--ui-font);
  }

  form.in-bar {
    width: min(80ch, 50cqw);
    min-width: 0;
    height: calc(var(--bar-height) - 6px);
    padding: 0;
  }

  button:hover {
    background: var(--ui-global-light-background);
  }

  button.insecure,
  button.off {
    color: var(--ui-status-error);
  }

  form.private {
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--palette-magenta);
  }

  .private-badge {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
    padding: 0 8px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--palette-magenta) 20%, transparent);
    color: var(--palette-magenta);
    font: var(--ui-text) var(--ui-font);
    white-space: nowrap;
  }

  button.starred {
    color: var(--palette-yellow);
  }

  .count {
    margin-left: 3px;
    font-size: var(--ui-text-small);
  }

  /* A popup waits in the shield's menu to be opened. */
  button.popups {
    color: var(--ui-status-warning);
  }

  .site {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: left;
    white-space: nowrap;
    text-overflow: ellipsis;
    background: var(--ui-global-light-background);
  }

  .host {
    color: var(--ui-global-normal-foreground);
  }

  .rest {
    color: var(--ui-muted-foreground);
  }

  input,
  .site {
    flex: 1;
    padding: 3px 8px;
    border: 0;
    border-radius: 6px;
    background: var(--ui-global-light-background);
    color: var(--ui-global-normal-foreground);
    font: var(--ui-text) var(--ui-font);
  }

  img {
    align-self: center;
    width: 16px;
    height: 16px;
    object-fit: contain;
  }

  .suggestions {
    position: absolute;
    top: 100%;
    right: 0;
    left: 0;
    /* Over the page's own hints and asks, which take 1. */
    z-index: 2;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border-radius: 0 0 8px 8px;
    background: var(--ui-global-dark-background);
    box-shadow: 0 6px 16px var(--ui-global-dark-background);
  }

  .suggestions button {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 5px 8px;
    color: var(--ui-global-normal-foreground);
    text-align: left;
  }

  .suggestions button.highlighted {
    background: var(--ui-global-light-background);
  }

  .suggestions .icon {
    flex: none;
    color: var(--ui-accent-normal);
  }

  .suggestions .label,
  .suggestions .detail {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .suggestions .label {
    flex: 0 1 auto;
  }

  .suggestions .detail {
    flex: 1 1 0;
    min-width: 0;
    color: var(--ui-muted-foreground);
    font-size: var(--ui-text-small);
  }

  .progress {
    position: absolute;
    bottom: 0;
    left: 0;
    height: 2px;
    background: var(--ui-accent-normal);
    transition: width 0.2s;
    pointer-events: none;
  }

  .page {
    position: relative;
    flex: 1;
    min-height: 0;
    /* For the text of its dialogs. */
    user-select: text;
  }

  .page :global(webview) {
    user-select: none;
    display: block;
    width: 100%;
    height: 100%;
  }

  .app-title {
    max-width: 60ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
