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
    WEBVIEW_DEVICE_REQUEST_CHANGE_EVENT,
    WEBVIEW_DEVICE_REQUEST_EVENT,
    WEBVIEW_DEVICE_REQUEST_WITHDRAWN_EVENT,
    WEBVIEW_DIALOG_EVENT,
    WEBVIEW_DIALOG_WITHDRAWN_EVENT,
    WEBVIEW_EXTERNAL_APP_EVENT,
    WEBVIEW_EXTERNAL_APP_WITHDRAWN_EVENT,
    WEBVIEW_FAVICON_CHANGE_EVENT,
    WEBVIEW_FILE_CHOOSER_EVENT,
    WEBVIEW_FOCUS_REQUEST_EVENT,
    WEBVIEW_GUEST_FOCUS_EVENT,
    WEBVIEW_GUEST_KEYDOWN_EVENT,
    WEBVIEW_GUEST_KEYUP_EVENT,
    WEBVIEW_IDENTITY_EVENT,
    WEBVIEW_IDENTITY_WITHDRAWN_EVENT,
    WEBVIEW_LOAD_PROGRESS_CHANGE_EVENT,
    WEBVIEW_LOADING_CHANGE_EVENT,
    WEBVIEW_PAGE_CHANGE_EVENT,
    WEBVIEW_PAGE_FAILURE_CHANGE_EVENT,
    WEBVIEW_PAGE_FULLSCREEN_CHANGE_EVENT,
    WEBVIEW_PERMISSION_REQUEST_EVENT,
    WEBVIEW_PERMISSION_REQUEST_WITHDRAWN_EVENT,
    WEBVIEW_PICKER_EVENT,
    WEBVIEW_PICKER_WITHDRAWN_EVENT,
    WEBVIEW_PROMPT_EVENT,
    WEBVIEW_PROMPT_WITHDRAWN_EVENT,
    WEBVIEW_RENDER_PROCESS_CHANGE_EVENT,
    WEBVIEW_SIGN_IN_EVENT,
    WEBVIEW_SIGN_IN_WITHDRAWN_EVENT,
    WEBVIEW_SITE_PRIVACY_CHANGE_EVENT,
    WEBVIEW_ZOOM_CHANGE_EVENT,
    WEBVIEW_ZOOM_IN_REQUEST_EVENT,
    WEBVIEW_ZOOM_OUT_REQUEST_EVENT,
  } from "@domicile-desktop/sdk/webview-element";
  import { commandFor, extensionItemsOf, runsCommands } from "@domicile-svelte/extensions";
  import type { Entry } from "@domicile-svelte/menu";
  import { useDomicile, watch } from "@domicile-svelte/svelte";
  import { tick, untrack } from "svelte";

  import AppMenuBar from "./AppMenuBar.svelte";
  import { addressOf } from "./address";
  import { appEntries, boxAsk } from "./app-menu";
  import { type Ask, dialogAsk } from "./ask";
  import { deviceAsk } from "./device";
  import { appIn, externalAppAsk } from "./external-app";
  import Find from "./Find.svelte";
  import History from "./History.svelte";
  import PageAsk from "./PageAsk.svelte";
  import PageButtons from "./PageButtons.svelte";
  import PageHints from "./PageHints.svelte";
  import PagePicker from "./PagePicker.svelte";
  import PageProblem from "./PageProblem.svelte";
  import { usePageBar } from "./page-bar.svelte";
  import { useSearch } from "./search.svelte";
  import { isBookmarked, matching as bookmarkedMatching } from "./bookmarks";
  import { useBookmarks } from "./bookmarks.svelte";
  import { suggestionsOf, suggestionsUrl } from "./suggestions";
  import { completed, recordable, samePage, shownUrl, suggested } from "./visits";
  import { useHistory } from "./visits.svelte";
  import { pageMenu } from "./page-menu";
  import PageView from "./PageView.svelte";
  import Permission, { type Request } from "./Permission.svelte";
  import { asksTo, permissionMenu } from "./permissions";
  import { type Problem, problemOf } from "./problem";
  import { promptAsk } from "./prompt";
  import { identityAsk, signInAsk } from "./sign-in";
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
    /** Unload was chosen: hide the page and free its memory. None, and it is not offered. */
    onunload: (() => void) | undefined;
    window: BrowserWindow;
    /** The page or the address bar took focus. */
    onfocus: () => void;
    /** The page or an extension asked to be raised. */
    onfocusrequest: () => void;
    /** Draw this menu there, on the screen. The answer puts it away. */
    onmenu: (entries: Entry[], x: number, y: number, onclose?: () => void) => () => void;
  } = $props();

  const { browser, extensions, processes } = useDomicile();

  type Page = HTMLWebViewElement;
  /** What an ask is answered to: one of the window's pages, through the event it asked with, or its app. */
  type Asker = { readonly target: EventTarget | null };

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
  type Row = {
    url: string;
    label: string;
    detail: string;
    icon: string;
    visit: boolean;
    tab?: string;
    /** Open in a new private window, as `!p` asks. */
    privately?: boolean;
  };
  const rows = $derived.by((): Row[] => {
    const action = suggesting ? addressOf(typed, search.engine) : undefined;
    if (action === undefined) {
      return [];
    }
    const privately = action.private === true && !browserWindow.isPrivate;
    const where = privately ? " in a private window" : "";
    const first: Row =
      action.kind === "search"
        ? { url: action.url, label: action.words, detail: `Search${where}`, icon: "\u{f0349}", visit: false, privately }
        : {
            url: action.url,
            label: shownUrl(action.url),
            detail: `Open${where}`,
            icon: "\u{f059f}",
            visit: false,
            privately,
          };
    const rowOf = (page: { url: string; title: string }, icon: string, visit: boolean): Row => {
      const tab = findTab?.(page.url);
      return {
        url: page.url,
        label: page.title === "" ? shownUrl(page.url) : page.title,
        detail: tab === undefined ? shownUrl(page.url) : "Switch to tab",
        icon: tab === undefined ? icon : "\u{f04e9}",
        visit,
        tab,
      };
    };
    // A private window suggests nothing: no engine, history or bookmarks.
    if (browserWindow.isPrivate) {
      return [first];
    }
    const asked = action.kind === "search" ? action.words : "";
    const engine = offered.words === asked ? offered.list : [];
    const searches = engine.flatMap((words): Row[] => {
      const to = addressOf(words, search.engine);
      return to === undefined ? [] : [{ url: to.url, label: words, detail: "Search", icon: "\u{f0349}", visit: false }];
    });
    const marks = bookmarkedMatching(bookmarks?.list ?? [], literal)
      .filter((bookmark) => !samePage(bookmark.url, action.url))
      .map((bookmark) => rowOf(bookmark, "\u{f04ce}", false));
    const visits = suggested(browsing?.visits ?? [], literal, Date.now())
      .filter((visit) => !samePage(visit.url, action.url) && !isBookmarked(bookmarks?.list ?? [], visit.url))
      .map((visit) => rowOf(visit, "\u{f02da}", true));
    return [first, ...searches, ...marks, ...visits];
  });
  // What the search engine suggested, and for which words; a late answer for
  // other words is dropped. Never asked from a private window.
  let offered = $state.raw<{ words: string; list: readonly string[] }>({ words: "", list: [] });
  const SUGGEST_MS = 150;
  $effect(() => {
    const action = suggesting ? addressOf(literal, search.engine) : undefined;
    const template = search.suggestions;
    if (action?.kind !== "search" || action.private === true || template === "" || browserWindow.isPrivate) {
      return;
    }
    const words = action.words;
    const profile = browserWindow.profile;
    let current = true;
    const timer = setTimeout(() => {
      browser
        .fetch(suggestionsUrl(template, words), profile === undefined ? {} : { profile })
        .then(({ status, body }) => {
          if (current && status === 200) {
            offered = { words, list: suggestionsOf(body, words) };
          }
        })
        .catch((error: unknown) => console.warn("[suggestions]", error));
    }, SUGGEST_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });
  const bookmarks = useBookmarks();
  const starred = $derived(bookmarks !== undefined && isBookmarked(bookmarks.list, url));
  const toggleBookmark = () => {
    if (bookmarks !== undefined && recordable(url)) {
      bookmarks.toggle(url, browserWindow.title);
    }
  };
  let request = $state.raw<Request>();
  // What the page asks, oldest first; the engine sends one of a kind at a time.
  let asking = $state.raw<readonly { kind: string; event: Asker; ask: Ask }[]>([]);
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
  let picking = $state.raw<DomicilePickerEvent>();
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
      asks(
        "app",
        asker,
        boxAsk(box, (button, ticked) => browser.answerMessageBox(window, button, ticked)),
      ),
    );
    return () => untrack(() => asksNo("app", asker));
  });

  const popupText = $derived(browserWindow.popupMenu);
  $effect(() => {
    const text = popupText;
    const window = id;
    if (text === undefined || page === undefined) {
      return undefined;
    }
    const box = page.getBoundingClientRect();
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
      const close = onmenu(entries, box.left + popup.at.x, box.top + popup.at.y, answer);
      return () => {
        // The app took it back, or has another: no answer.
        answered = true;
        close();
      };
    });
  });

  // The list hands a new object on every change; the view follows the id.
  const id = $derived(browserWindow.id);

  // Ask `ask`, in the place of any other of its kind and page.
  const asks = (kind: string, event: Asker, ask: Ask) => {
    const next = { kind, event, ask };
    asking = asking.some((each) => each.event === event)
      ? asking.map((each) => (each.event === event ? next : each))
      : [...asking.filter((each) => each.kind !== kind || each.event.target !== event.target), next];
  };
  const asksNo = (kind: string, { target }: Asker) => {
    const had = hasKeyboard();
    asking = asking.filter((each) => each.kind !== kind || each.event.target !== target);
    regain(had);
  };
  const hasKeyboard = () => frame?.contains(document.activeElement) === true;
  // The keyboard back to the page, if what asked had it.
  const regain = (had: boolean) => {
    if (active && had) {
      void tick().then(focus);
    }
  };
  const picked = (answer: () => void) => {
    const had = hasKeyboard();
    try {
      answer();
    } catch (error) {
      console.error("[windows] picker", error);
    }
    picking = undefined;
    regain(had);
  };
  const answered = (event: Asker, answer: () => void) => {
    const had = hasKeyboard();
    // Still asked while it is answered: the answer reads it.
    try {
      answer();
    } catch (error) {
      // Its page went meanwhile.
      console.error("[windows] answer", error);
    }
    asking = asking.filter((each) => each.event !== event);
    regain(had);
  };

  const mountView = (frame: HTMLElement, id: string) => {
    // The engine reads `window` once, when the view connects, and a window
    // shows in one view at a time: create it here, once, attribute first.
    const view = document.createElement("webview") as Page;
    view.setAttribute("window", id);
    // An app's views are in the frame too, and its events bubble.
    const stop = new AbortController();
    type Heard<Name> = Name extends keyof HTMLElementEventMap ? HTMLElementEventMap[Name] : Event;
    const hears = <Name extends string>(name: Name, heard: (event: Heard<Name>) => void) =>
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
      const box = view.getBoundingClientRect();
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
      onmenu(entries, box.left + event.x, box.top + event.y);
    });
    // Uploads and downloads. Unclaimed, it is canceled.
    hears(WEBVIEW_FILE_CHOOSER_EVENT, (event) => {
      event.preventDefault();
      onfiles(event);
    });
    // Unclaimed, the engine answers no.
    hears(WEBVIEW_DIALOG_EVENT, (event) => {
      const ask = dialogAsk(event);
      if (ask !== undefined) {
        event.preventDefault();
        asks("dialog", event, ask);
      }
    });
    hears(WEBVIEW_DIALOG_WITHDRAWN_EVENT, (event) => asksNo("dialog", event));
    hears(WEBVIEW_PICKER_EVENT, (event) => {
      event.preventDefault();
      picking = event;
    });
    hears(WEBVIEW_PICKER_WITHDRAWN_EVENT, (event) => {
      if (picking?.target === event.target) {
        picked(() => undefined);
      }
    });
    hears(WEBVIEW_SIGN_IN_EVENT, (event) => {
      event.preventDefault();
      asks("sign-in", event, signInAsk(event));
    });
    hears(WEBVIEW_SIGN_IN_WITHDRAWN_EVENT, (event) => asksNo("sign-in", event));
    hears(WEBVIEW_IDENTITY_EVENT, (event) => {
      event.preventDefault();
      asks("identity", event, identityAsk(event));
    });
    hears(WEBVIEW_IDENTITY_WITHDRAWN_EVENT, (event) => asksNo("identity", event));
    hears(WEBVIEW_PROMPT_EVENT, (event) => {
      const ask = promptAsk(event);
      if (ask !== undefined) {
        event.preventDefault();
        asks("prompt", event, ask);
      }
    });
    hears(WEBVIEW_PROMPT_WITHDRAWN_EVENT, (event) => asksNo("prompt", event));
    let link: Event | undefined;
    hears(WEBVIEW_EXTERNAL_APP_EVENT, (event) => {
      event.preventDefault();
      link = event;
      processes
        .run(["domicile", "open", "--which", event.url])
        .then((ran) =>
          ran.match({
            Ok: appIn,
            Err: (error) => {
              console.error("[windows] what opens", event.url, error);
              return undefined;
            },
          }),
        )
        .then((app) => {
          if (link === event) {
            asks("external-app", event, externalAppAsk(event, app));
          }
        })
        .catch((error: unknown) => console.error("[windows] what opens", event.url, error));
    });
    hears(WEBVIEW_EXTERNAL_APP_WITHDRAWN_EVENT, (event) => {
      if (link?.target === event.target) {
        link = undefined;
      }
      asksNo("external-app", event);
    });
    let devices: DomicileDeviceRequestEvent | undefined;
    hears(WEBVIEW_DEVICE_REQUEST_EVENT, (event) => {
      event.preventDefault();
      devices = event;
      asks("device", event, deviceAsk(event));
    });
    hears(WEBVIEW_DEVICE_REQUEST_CHANGE_EVENT, () => {
      const event = devices;
      if (event !== undefined && asking.some((each) => each.event === event)) {
        asks("device", event, deviceAsk(event));
      }
    });
    hears(WEBVIEW_DEVICE_REQUEST_WITHDRAWN_EVENT, (event) => asksNo("device", event));
    // The browser sends one at a time. Unclaimed, the page gets nothing.
    hears(WEBVIEW_PERMISSION_REQUEST_EVENT, (event) => {
      const asks = asksTo(event.permissions);
      if (asks === undefined) {
        return;
      }
      event.preventDefault();
      const answering = (answer: () => void) => () => {
        request = undefined;
        answer();
        focus();
      };
      request = {
        site: event.origin.replace(/^https:\/\//u, ""),
        asks,
        allow: answering(() => event.allow()),
        deny: answering(() => event.deny()),
        dismiss: answering(() => event.dismiss()),
      };
    });
    hears(WEBVIEW_PERMISSION_REQUEST_WITHDRAWN_EVENT, () => {
      request = undefined;
    });
    frame.append(view);
    page = view;
    changed();
    return () => {
      stop.abort();
      view.remove();
      page = undefined;
      // A view hears of no more; the browser asks the next one again.
      request = undefined;
      asking = [];
      picking = undefined;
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

  // A page asks for fullscreen before its window has it: only the window
  // leaving takes the page out.
  let wasFullscreen = false;
  $effect(() => {
    if (wasFullscreen && !fullscreen && page?.pageFullscreen === true) {
      page.exitPageFullscreen();
    }
    wasFullscreen = fullscreen;
  });

  const blank = (url: string) => url === "" || url === "about:blank";

  /** Focus the page, or the address bar while the page is blank. */
  export const focus = () => {
    if (shown !== undefined && shown !== null && asking[0]?.ask.aside !== true) {
      shown.focus();
    } else if (picking !== undefined) {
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

  // The focused window's controls are in the shell's bar, while it has one.
  // An app window has none, so its title is there instead: the bar's own
  // title knows only native windows.
  $effect(() => {
    if (pageBar !== undefined && active && drawn) {
      return pageBar.show(chrome ? controls : appTitle);
    }
  });

  const showShield = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    const view = page;
    if (view === undefined || shield === undefined) {
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    onmenu(
      shieldMenu(shield, (mode) => {
        view.setBlockAdsAndTrackers(mode, "site");
        // It applies from the next request.
        view.reload();
      }),
      box.left,
      box.bottom,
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
    "Ctrl+d": toggleBookmark,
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
      const box = event.currentTarget.getBoundingClientRect();
      onmenu([...menu.submenu], box.left, box.bottom);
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
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    data-domicile-private={hidden}
    class:in-bar={pageBar !== undefined}
    class:private={browserWindow.isPrivate}
    onkeydown={pageBar === undefined ? undefined : keydown}
    onsubmit={(event) => {
      event.preventDefault();
      go(typed);
    }}
  >
    {#if browserWindow.isPrivate}
      <span class="private-badge" title="Private window: no history, no suggestions, hidden from agents">
        {"\u{f05f9}"} Private
      </span>
    {/if}
    {#if page !== undefined}<PageButtons view={page} {loading} {onmenu} />{/if}
    <!-- A page may take the right click that opens this menu too. -->
    <button
      type="button"
      title={site?.secure === false ? "Not secure · site permissions" : "Site permissions"}
      aria-label="Site permissions"
      class:insecure={site?.secure === false}
      onmousedown={(event) => event.preventDefault()}
      onclick={showPermissions}
    >
      {site?.secure === false ? "\u{f033f}" : "\u{f033e}"}
    </button>
    {#if shield !== undefined}
      <button
        type="button"
        title="Ads and trackers"
        aria-label="Ads and trackers: {shield.blocked} blocked"
        class:off={shield.mode === "off"}
        onmousedown={(event) => event.preventDefault()}
        onclick={showShield}
      >
        {shield.mode === "off" ? "\u{f099e}" : "\u{f0498}"}{#if shield.blocked > 0}<span class="count">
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
        aria-autocomplete="both"
        aria-expanded={rows.length > 0}
      />
      {#if rows.length > 0}
        <div class="suggestions" role="listbox" aria-label="Suggestions">
          {#each rows as row, index (row.url)}
            <button
              type="button"
              role="option"
              tabindex="-1"
              class:highlighted={index === highlighted}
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
        class:starred
        title={starred ? "Remove the bookmark (Ctrl+D)" : "Bookmark this page (Ctrl+D)"}
        aria-label={starred ? "Remove the bookmark" : "Bookmark this page"}
        aria-pressed={starred}
        onmousedown={(event) => event.preventDefault()}
        onclick={toggleBookmark}
      >
        {starred ? "\u{f04ce}" : "\u{f04d2}"}
      </button>
    {/if}
    {#if Math.abs(zoom - 1) > 0.001}
      <button type="button" title="Reset the zoom" onmousedown={(event) => event.preventDefault()} onclick={unzoom}>
        {Math.round(zoom * 100)}%
      </button>
    {/if}
    {#if loading}<div class="progress" style:width="{loaded * 100}%"></div>{/if}
  </form>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="browser" data-domicile-private={hidden} onfocusin={onfocus} onkeydown={keydown}>
  {#if chrome && pageBar === undefined}
    {@render controls()}
  {/if}
  {#if showsBar}
    <AppMenuBar bind:this={bar} entries={menu} {onmenu} onchoose={chooseMenu} onclose={() => (barShown = false)} />
  {/if}
  <div class="page" bind:this={frame}>
    {#if drawn}
      {#each views as view (view.id)}<PageView {view} />{/each}
    {/if}
    {#if page !== undefined}<PageHints view={page} />{/if}
    {#if request !== undefined}<Permission {request} />{/if}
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
    {#if picking !== undefined}
      {@const event = picking}
      {#key event}
        <PagePicker
          bind:this={picker}
          request={event}
          {active}
          onchoose={(value) => picked(() => event.choose(value))}
          oncancel={() => picked(() => event.cancel())}
        />
      {/key}
    {/if}
    {#if asking[0] !== undefined}
      {@const { event, ask } = asking[0]}
      {#key event}
        <PageAsk
          bind:this={shown}
          {ask}
          {active}
          onlink={(url) => browser.open(url)}
          onanswered={(answer) => answered(event, answer)}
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
    background: #181825;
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
    color: #a6adc8;
    font:
      13px "Hack Nerd Font",
      monospace;
  }

  form.in-bar {
    width: min(80ch, 50cqw);
    height: calc(var(--bar-height, 32px) - 6px);
    padding: 0;
  }

  button:hover {
    background: #313244;
  }

  button.insecure,
  button.off {
    color: #f38ba8;
  }

  /* The private profile's colour in croshome. */
  form.private {
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px #a78bfa;
  }

  .private-badge {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
    padding: 0 8px;
    border-radius: 6px;
    background: #a78bfa33;
    color: #cba6f7;
    font:
      13px "Hack Nerd Font",
      monospace;
    white-space: nowrap;
  }

  button.starred {
    color: #f9e2af;
  }

  .count {
    margin-left: 3px;
    font-size: 11px;
  }

  .site {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: left;
    white-space: nowrap;
    text-overflow: ellipsis;
    background: #313244;
  }

  .host {
    color: #cdd6f4;
  }

  .rest {
    color: #6c7086;
  }

  input,
  .site {
    flex: 1;
    padding: 3px 8px;
    border: 0;
    border-radius: 6px;
    background: #313244;
    color: #cdd6f4;
    font:
      13px "Hack Nerd Font",
      monospace;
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
    z-index: 10;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border-radius: 0 0 8px 8px;
    background: #181825;
    box-shadow: 0 6px 16px #11111b;
  }

  .suggestions button {
    display: flex;
    gap: 8px;
    align-items: baseline;
    padding: 5px 8px;
    color: #cdd6f4;
    text-align: left;
  }

  .suggestions button.highlighted {
    background: #313244;
  }

  .suggestions .icon {
    flex: none;
    color: #89b4fa;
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
    color: #6c7086;
    font-size: 12px;
  }

  .progress {
    position: absolute;
    bottom: 0;
    left: 0;
    height: 2px;
    background: #89b4fa;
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
