<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { Gesture, GestureEdge } from "@domicile-desktop/sdk/desktop/gestures";
  import type { Notification } from "@domicile-desktop/sdk/notification";
  import { CapturingKind } from "@domicile-desktop/sdk/portal";
  import { watchShellOptions } from "@domicile-desktop/sdk/options";
  import { Bus, type SystemError } from "@domicile-desktop/sdk/system";
  import Battery from "@domicile-svelte/bar-battery";
  import LockBattery from "@domicile-svelte/bar-battery/lock";
  import Network from "@domicile-svelte/bar-network";
  import Bluetooth from "@domicile-svelte/bar-bluetooth";
  import Microphone from "@domicile-svelte/bar-privacy";
  import { unread as unreadOf } from "@domicile-svelte/bar-notifications/toasting";
  import Volume from "@domicile-svelte/bar-volume";
  import { Files } from "@domicile-svelte/files";
  import { installedSource, type Item } from "@domicile-svelte/launcher";
  import { Lock, sendLockReadouts } from "@domicile-svelte/lock";
  import { type Contact, dialable, loadContacts, type Sms, watchModem } from "@domicile-svelte/modem";
  import { ScreenKeyboard } from "@domicile-svelte/screen-keyboard";
  import { minutes, provideBack, useDomicile, watch } from "@domicile-svelte/svelte";
  import { DeskTheme, fontOf, paint } from "@domicile-svelte/theme";
  import {
    addressOf,
    Bookmarks,
    focusNewWindows,
    provideBookmarks,
    providePageBar,
    provideGrants,
    provideSearch,
    Scrolling,
  } from "@domicile-svelte/windows";
  import { untrack } from "svelte";
  import { Portals } from "@domicile-svelte/portals";
  import { devicePixelRatio, innerHeight, innerWidth } from "svelte/reactivity/window";
  import { mdBell, mdKeyboard } from "@domicile-svelte/theme/glyphs";

  import Drawer from "./Drawer.svelte";
  import Flashlight from "./Flashlight.svelte";
  import Home from "./Home.svelte";
  import Mobile from "./Mobile.svelte";
  import Power from "./Power.svelte";
  import Touches from "./Touches.svelte";
  import Recents from "./Recents.svelte";
  import {
    browserHome,
    type HomeKeys,
    homeTakesKeys,
    isAndroid,
    keepSlots,
    launched,
    mostUsed,
    openWindowOf,
    readLaunches,
    readSlots,
  } from "./home";
  import { atScale, readScale } from "./display-size";
  import Brightness from "./Brightness.svelte";
  import DisplaySize from "./DisplaySize.svelte";
  import ExtensionsSheet from "./ExtensionsSheet.svelte";
  import { EXPLODE, EXPLODE_FRAMES, EXPLODE_MS, explode } from "./explode";
  import { inCall, newRing, newTexts, ringingIn, senderOf } from "./incoming";
  import * as L from "./layers";
  import * as P from "./power";
  import { options } from "./options";
  import { type ChordAction, sideKeys, type SideEffect, type SideKey } from "./side-keys";
  import Shade from "./Shade.svelte";
  import StatusIcons from "./StatusIcons.svelte";
  import T9 from "./T9.svelte";

  const domicile = useDomicile();
  sendLockReadouts(domicile.session);
  $effect(() => focusNewWindows(domicile.windows));

  const deskTheme = new DeskTheme();
  let font = $state(options.font.default);
  $effect(() => paint(document.documentElement, deskTheme.theme, fontOf(font)));
  $effect(() => {
    const { variant } = deskTheme.theme;
    untrack(() => {
      if (domicile.theme.current !== variant) domicile.theme.set(variant);
    });
  });
  // This shell draws no wipe, so windows turn at once.
  $effect(() =>
    domicile.theme.on("change", () => {
      const turned = domicile.theme.current;
      if (turned !== undefined) domicile.theme.captured(turned);
    }),
  );

  const pageBar = providePageBar();
  const backButton = provideBack();
  const search = provideSearch();
  const grants = provideGrants();
  provideBookmarks(new Bookmarks(domicile.files, domicile.session));
  $effect(() =>
    watchShellOptions(domicile, options, (values) => {
      deskTheme.configured = values.theme;
      font = values.font;
      search.engine = values.search;
      apps.omit = values.omitApps;
      grants.lines = values.allow;
      statusHeightSet = values.statusHeight;
      cornerInsetSet = values.cornerInset;
      notchWidthSet = values.notchWidth;
      insetsAtScale = values.insetsAtScale;
      pinPad = values.pinPad;
      pinLength = values.pinLength;
      keyboardLanguage = values.keyboardLanguage;
      keyboardLongPress = values.keyboardLongPressMs;
      showTouches = values.showTouches;
      chords = { up: values.volumeUpPower, down: values.volumeDownPower };
      wallpaperPath = values.wallpaper;
    }),
  );

  let statusHeightSet = $state(options.statusHeight.default);
  let cornerInsetSet = $state(options.cornerInset.default);
  let notchWidthSet = $state(options.notchWidth.default);
  let insetsAtScale = $state(options.insetsAtScale.default);
  const NOTCH_MARGIN = 6;
  let pinPad = $state(options.pinPad.default);
  let pinLength = $state(options.pinLength.default);
  let keyboardLanguage = $state(options.keyboardLanguage.default);
  let keyboardLongPress = $state(options.keyboardLongPressMs.default);
  let showTouches = $state(options.showTouches.default);
  // The wallpaper's file, read into a blob: the shell page reaches files only
  // through the desk.
  let wallpaperPath = $state(options.wallpaper.default);
  let wallpaper = $state<string>();
  $effect(() => {
    const path = wallpaperPath;
    if (path === "") {
      wallpaper = undefined;
      return;
    }
    let url: string | undefined;
    let live = true;
    void domicile.files.read(path).then((read) =>
      read.match({
        Ok: (bytes) => {
          if (!live) return;
          url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
          wallpaper = url;
        },
        Err: (error) => console.error("[phone] wallpaper", path, error),
      }),
    );
    return () => {
      live = false;
      if (url !== undefined) URL.revokeObjectURL(url);
    };
  });
  let chords = $state<Record<"up" | "down", ChordAction>>({
    up: options.volumeUpPower.default,
    down: options.volumeDownPower.default,
  });
  let layout = $state<ReturnType<typeof Scrolling>>();
  let keyboardHeight = $state(0);
  const locked = watch(domicile.session, "lockchange", () => domicile.session.locked);
  const idle = watch(domicile.session, "idlechange", () => domicile.session.idle);
  let power = $state.raw(P.initialPower);
  $effect(() => {
    const report = { locked: locked.current === true, idle: idle.current === true };
    power = P.reported(
      untrack(() => power),
      report,
      performance.now(),
    );
  });
  const OWED: Readonly<Record<P.Owed, () => void>> = {
    lock: () => domicile.session.lock(),
    sleep: () => void logged("sleep", domicile.displays.sleep()),
    wake: () => void logged("wake", domicile.displays.wake()),
  };
  $effect(() => {
    const { owed } = power;
    if (owed.length === 0) return;
    untrack(() => {
      power = P.told(power, owed);
      for (const each of owed) OWED[each]();
    });
  });
  const wake = () => {
    power = P.woken(power);
  };
  $effect(() => {
    const touched = () => {
      power = P.touched(power);
    };
    window.addEventListener("pointerdown", touched, { capture: true, passive: true });
    return () => window.removeEventListener("pointerdown", touched, { capture: true });
  });
  const powerKey = () => {
    power = P.pressed(power, performance.now());
  };

  // A phone has one screen; the first display is it.
  const displays = watch(domicile.displays, "change", () => domicile.displays.list);
  const screen = $derived.by(() => {
    const display = displays.current?.[0];
    const width = innerWidth.current ?? 0;
    const height = innerHeight.current ?? 0;
    return display === undefined
      ? { name: "screen", x: 0, y: 0, width, height }
      : { name: display.name, x: display.x, y: display.y, width: display.width, height: display.height };
  });
  // The display size, as the screen's scale: kept here and set again at
  // start, as a rescale lasts only until the desk restarts.
  const DISPLAY_SCALE = "phone.displayScale";
  // The page's pixel ratio: list-displays rounds a fractional scale.
  const scale = $derived(devicePixelRatio.current);
  const rescale = (to: number) => {
    localStorage.setItem(DISPLAY_SCALE, String(to));
    const name = displays.current?.[0]?.name;
    if (name === undefined) {
      return;
    }
    domicile.processes
      .run(["domicile", "configure-display", name, "scale", String(to)])
      .then((ran) =>
        ran.match({
          Ok: ({ code, stderr }) => (code === 0 ? undefined : console.error("[phone] display size", stderr)),
          Err: (error) => console.error("[phone] display size", error),
        }),
      )
      .catch((error: unknown) => console.error("[phone] display size", error));
  };
  let rescaled = false;
  $effect(() => {
    const kept = readScale(localStorage.getItem(DISPLAY_SCALE));
    // Once the compositor names the screen: before, there is none to rescale.
    if (!rescaled && scale !== undefined && displays.current?.[0] !== undefined) {
      rescaled = true;
      if (kept !== undefined && kept !== scale) {
        untrack(() => rescale(kept));
      }
    }
  });
  // The status bar's lengths, measured at `insetsAtScale`, at this scale.
  const statusHeight = $derived(Math.round(atScale(statusHeightSet, insetsAtScale, scale)));
  const cornerInset = $derived(atScale(cornerInsetSet, insetsAtScale, scale));
  const notchWidth = $derived(atScale(notchWidthSet, insetsAtScale, scale));

  let layers = $state.raw(L.initialLayers);
  const {
    home: showingHome,
    recents: showingRecents,
    t9: showingT9,
    extensions: showingExtensions,
    shade,
    drawer: drawerSheet,
    keys: typingKeys,
  } = $derived(layers);
  // The last still of each window, for its Recents card: a window off screen
  // draws no frame to take a new one from.
  const stills = new Map<string, string>();
  const stillOf = async (key: string): Promise<string | undefined> => {
    const fresh = await layout?.previewOf(key);
    if (fresh !== undefined) {
      stills.set(key, fresh);
    }
    return fresh ?? stills.get(key);
  };
  // Home covers the app it leaves, so its still is taken on the way: once,
  // as Home opens. A capture changes the window list, so an effect that read
  // the list would capture again and again.
  $effect(() => {
    if (!showingHome) {
      return;
    }
    untrack(() => {
      const listed = layout?.listing().map(({ key }) => key) ?? [];
      for (const key of stills.keys()) {
        if (!listed.includes(key)) {
          stills.delete(key);
        }
      }
      for (const key of listed) {
        void stillOf(key);
      }
    });
  });
  const NAV_HEIGHT = 44;
  // The browser's address bar, at the bottom in thumb reach, while a browser
  // window shows; an app window has none. Its height while drawn.
  const showingBar = $derived(pageBar.controls !== undefined && !pageBar.title && !showingHome && !showingRecents);
  let barHeight = $state(0);
  // The app takes the screen between the status bar and the navigation bar,
  // less the address bar and the keyboard while shown.
  const places = $derived.by(() => {
    const { name, x, y, width, height } = screen;
    const bottom = NAV_HEIGHT + keyboardHeight + (showingBar ? barHeight : 0);
    return [
      {
        name,
        box: { x, y, width, height },
        room: { x, y: y + statusHeight, width, height: Math.max(0, height - statusHeight - bottom) },
      },
    ];
  });

  const apps = installedSource(domicile);
  // Domicile's own mark where the system installs it; else a theme's
  // generic browser, then Chromium's, as domicile's browser is Chromium.
  const browserIcon = () =>
    apps.icon("domicile-browser") ??
    apps.icon("web-browser") ??
    apps.icon("chromium") ??
    apps.appIcon("chromium-browser");
  const reloadApps = () => apps.reload().catch((error: unknown) => console.error("[phone] apps:", error));
  reloadApps();

  const browser: Item = {
    key: "browser",
    label: "Browser",
    get icon() {
      return browserIcon();
    },
    run: () => domicile.browser.open(browserHome(search.engine)),
  };
  const filesIcon = () => apps.icon("system-file-manager");
  const files: Item = {
    key: "files",
    label: "Files",
    get icon() {
      return filesIcon();
    },
    run: () => layout?.openOwn("files", "", "Files"),
  };
  const allApps = $derived(
    [...apps.search(""), browser, files].sort((one, other) => one.label.localeCompare(other.label)),
  );

  // How often each app was launched, which fills the dock and the drawer's
  // most used row.
  const LAUNCHES = "phone.launches";
  let launches = $state(readLaunches(localStorage.getItem(LAUNCHES)));
  // Which apps fill the dock follows use; where each sits does not (keepSlots).
  const DOCK = "phone.dock";
  let slots = $state(readSlots(localStorage.getItem(DOCK)));
  const dockKeys = $derived(
    keepSlots(
      slots,
      mostUsed(allApps, launches, 5, ["browser"]).map(({ key }) => key),
    ),
  );
  $effect(() => {
    const kept = JSON.stringify(dockKeys);
    // Until the installed apps are read, only the browser and Files are
    // listed: an app missing then is not gone, and must keep its slot.
    const listed = allApps.length > 2;
    if (listed && kept !== JSON.stringify(untrack(() => slots))) {
      slots = dockKeys;
      localStorage.setItem(DOCK, kept);
    }
  });
  const dock = $derived(dockKeys.flatMap((key) => allApps.filter((item) => item.key === key)));
  const frequent = $derived(mostUsed(allApps, launches, 4, ["browser"]));

  const web = (query: string): Item | undefined => {
    const address = addressOf(query, search.engine);
    return address === undefined
      ? undefined
      : {
          key: "web",
          label: address.kind === "url" ? `Open ${address.url}` : `Search the web for “${address.words}”`,
          icon: browserIcon(),
          run: () =>
            address.private === true ? domicile.browser.openPrivate(address.url) : domicile.browser.open(address.url),
        };
  };

  // The contacts the T9 keypad searches, read on each open.
  let contacts = $state<Contact[]>([]);
  const openT9 = () => {
    reloadApps();
    layers = L.keypadShown(layers);
    loadContacts(domicile.files)
      .then((read) => (contacts = read))
      .catch((error: unknown) => console.error("[phone] contacts:", error));
  };
  // Hidden at once, home showed the last app until the new one came. Android
  // starts an app's window in seconds, and the app uncovered meanwhile took
  // the keyboard the Android window then never got (seen on the FP4).
  const LAUNCH_WAIT_MS = 2500;
  const ANDROID_LAUNCH_WAIT_MS = 15000;
  const launching = new Set<ReturnType<typeof setTimeout>>();
  $effect(() => () => launching.forEach(clearTimeout));
  const waitForLaunch = (waitMs = LAUNCH_WAIT_MS) => {
    const { launch } = layers;
    const timer = setTimeout(() => {
      launching.delete(timer);
      const before = layers;
      layers = L.waitedOut(layers, launch);
      // Home took the keyboard; the app it uncovers gets it back.
      if (layers !== before) {
        layout?.refocus();
      }
    }, waitMs);
    launching.add(timer);
  };
  const runAt = (app: string, fragment: string) => {
    layers = L.ranAt(layers);
    waitForLaunch();
    if (!apps.runAt(app, fragment)) {
      console.error("[phone] no app", app);
    }
  };
  const callNumber = (number: string) => runAt("domicile-phone.desktop", `tel:${dialable(number)}`);
  const textNumber = (number: string) => runAt("domicile-messages.desktop", `sms:${dialable(number)}`);

  let drawer = $state<ReturnType<typeof Drawer>>();
  const DRAWER_PULL = 500;
  const openDrawer = () => {
    reloadApps();
    layers = L.drawerShown(layers);
  };
  const closeDrawer = () => {
    layers = L.drawerShut(layers);
  };
  const searchApps = () => {
    openDrawer();
    void drawer?.search();
  };

  const run = (item: Item) => {
    if (item.key !== "web") {
      launches = launched(launches, item.key);
      localStorage.setItem(LAUNCHES, JSON.stringify(launches));
    }
    const open = openWindowOf(layout?.listing() ?? [], item.key);
    if (open === undefined) {
      layers = L.ran(layers);
      waitForLaunch(isAndroid(item.key) ? ANDROID_LAUNCH_WAIT_MS : LAUNCH_WAIT_MS);
    } else {
      layers = L.appShown(L.ran(layers));
      layout?.show(open);
    }
    Promise.resolve(item.run()).catch((error: unknown) => console.error("[phone] run", item.label, error));
  };

  // Home and Recents take the keyboard from the app behind them, so its
  // keyboard goes too; again when an app closes, which focuses the next. The
  // effect also runs on renders that change neither: see homeTakesKeys.
  let keysBefore: HomeKeys = { count: 0, shown: false };
  $effect(() => {
    const now = { count: layout?.listing().length ?? 0, shown: showingHome || showingRecents };
    const takes = homeTakesKeys(
      keysBefore,
      now,
      untrack(() => layers.restoring),
    );
    keysBefore = now;
    if (takes) {
      untrack(() => domicile.windows.focusShell());
    }
  });

  // A native window with the keyboard, such as an Android app, tells the
  // keyboard of no field: the nav bar's keyboard key shows it by hand.
  const nativeFocus = watch(domicile.windows, "focuschange", () => domicile.windows.focused);

  $effect(() => {
    const report = { windows: layout?.listing().length, focus: nativeFocus.current };
    layers = L.reported(
      untrack(() => layers),
      report,
    );
  });
  // The windows a login restores arrive in the first second, and home shows
  // over them.
  const restoring = setTimeout(() => (layers = L.restored(layers)), 1500);
  $effect(() => () => clearTimeout(restoring));

  // The notification center's height, for a finger's pixels.
  const SHADE_PULL = 400;
  const openShade = () => {
    layers = L.shadeShown(layers);
  };
  const closeShade = () => {
    layers = L.shadeShut(layers);
    layout?.refocus();
  };
  const pushShade = (swipe: L.Swipe) => {
    layers = L.shadeFollowed(layers, swipe, SHADE_PULL);
    if (swipe.phase === "end" && layers.shade.pull === 0) {
      layout?.refocus();
    }
  };

  let keyboard = $state<ReturnType<typeof ScreenKeyboard>>();
  const back = () => {
    const [closed, after] = L.backed(layers, keyboardHeight > 0);
    layers = after;
    // Recents held the keyboard; the app it uncovers gets it back, as Home
    // keeps it while it shows.
    if (closed === "shade" || (closed === "recents" && !after.home)) {
      layout?.refocus();
    } else if (closed === "keyboard") {
      keyboard?.hide();
    } else if (closed === "app") {
      // A window that keeps no history of its own, such as an Android app,
      // gets the Back key; one at the start of its history leaves for Home.
      const went = backButton.go();
      if (went === undefined) {
        domicile.keyboard
          .tapOnScreen("XF86Back")
          .then((result) => result.match({ Ok: () => undefined, Err: (error) => console.error("[phone] back", error) }))
          .catch((error: unknown) => console.error("[phone] back", error));
      } else if (!went) {
        home();
      }
    }
  };
  const home = () => {
    layers = L.homed(layers);
    // Home holds the keyboard, as its effect gives it when it opens; pressed
    // again over itself, it must not hand it to the app behind.
    domicile.windows.focusShell();
    keyboard?.hide();
  };
  // A call ringing in while Phone is closed or behind: the screen lights, Phone
  // comes up and shows it, and the phone rings through feedbackd until the
  // call stops ringing. While locked, Phone waits behind the lock screen.
  let ringing = new Set<string>();
  let calling = $state(false);
  let ring: number | undefined;
  const feedback = (member: string, signature: string, body: unknown[]) =>
    domicile.dbus.call({
      bus: Bus.Session,
      destination: "org.sigxcpu.Feedback",
      path: "/org/sigxcpu/Feedback",
      interface: "org.sigxcpu.Feedback",
      member,
      signature,
      body,
    });
  const startRinging = async () => {
    // Timeout 0: the event repeats until EndFeedback.
    const started = await feedback("TriggerFeedback", "ssa{sv}i", ["org.domicile.Phone", "phone-incoming-call", {}, 0]);
    started.match({
      Ok: ({ body: [id] }) => {
        ring = typeof id === "number" ? id : undefined;
      },
      Err: (error) => console.error("[phone] ring", error),
    });
  };
  const stopRinging = () => {
    if (ring !== undefined) {
      void feedback("EndFeedback", "u", [ring]);
      ring = undefined;
    }
  };
  const showPhone = () => {
    const open = layout?.listing().find(({ title }) => title === "Phone");
    if (open !== undefined) {
      showApp(open.key);
    } else {
      apps.runAt("domicile-phone.desktop", "");
    }
  };
  // A text that comes in is a notification from Messages; a press on it
  // opens the conversation. The texts there at start are not new.
  let textsSeen: Set<string> | undefined;
  const textedBy = new Map<number, string>();
  const notifyText = async (text: Sms) => {
    const known = await loadContacts(domicile.files).catch(() => []);
    const sent = await domicile.dbus.call({
      bus: Bus.Session,
      destination: "org.freedesktop.Notifications",
      path: "/org/freedesktop/Notifications",
      interface: "org.freedesktop.Notifications",
      member: "Notify",
      signature: "susssasa{sv}i",
      body: ["Messages", 0, "sm.puri.Chatty", senderOf(text.number, known), text.text, ["default", "Open"], {}, -1],
    });
    sent.match({
      Ok: ({ body: [id] }) => {
        if (typeof id === "number") {
          textedBy.set(id, text.number);
        }
      },
      Err: (error) => console.error("[phone] text notification", error),
    });
    void feedback("TriggerFeedback", "ssa{sv}i", ["org.domicile.Phone", "message-new-instant", {}, -1]);
  };
  const pressedNotification = (notification: Notification) => {
    const number = textedBy.get(notification.id);
    if (number !== undefined) {
      textNumber(number);
    }
  };
  $effect(() =>
    watchModem(domicile.dbus, (read) =>
      read.match({
        Ok: ({ calls, texts }) => {
          if (textsSeen === undefined) {
            textsSeen = new Set(texts.map(({ path }) => path));
          } else {
            for (const text of newTexts(textsSeen, texts)) {
              textsSeen.add(text.path);
              void notifyText(text);
            }
          }
          calling = inCall(calls);
          const now = ringingIn(calls);
          if (newRing(ringing, now)) {
            wake();
            layers = L.rang(layers);
            layout?.refocus();
            showPhone();
            if (ring === undefined) {
              void startRinging();
            }
          } else if (now.size === 0) {
            stopRinging();
          }
          ringing = now;
        },
        Err: () => undefined,
      }),
    ),
  );

  // Holding Home opens the browser extensions, as a phone's Home held opens
  // its assistant.
  const HOLD_MS = 500;
  let homeHold: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(homeHold));
  let heldHome = false;
  const homeDown = () => {
    heldHome = false;
    clearTimeout(homeHold);
    homeHold = setTimeout(() => {
      heldHome = true;
      layers = L.extensionsShown(layers);
      layout?.refocus();
      keyboard?.hide();
    }, HOLD_MS);
  };
  const homeUp = () => clearTimeout(homeHold);
  const recents = () => {
    layers = L.recentsToggled(layers);
    layout?.refocus();
    keyboard?.hide();
  };
  const showApp = (key: string) => {
    layers = L.appShown(layers);
    void layout?.show(key);
  };
  const closeAll = () => {
    for (const { key } of layout?.listing() ?? []) {
      layout?.closeWindow(key);
    }
    layers = L.allClosed(layers);
  };

  // A finger in from an edge: the sides step between apps, the top pulls the
  // notification center down with it, and the bottom pulls the apps up.
  const EDGES: Record<GestureEdge, () => void> = {
    left: () => layout?.move("left"),
    right: () => layout?.move("right"),
    bottom: () => undefined,
    top: () => undefined,
  };
  const pullWith = (gesture: Gesture) => {
    layers = L.shadeFollowed(layers, gesture, SHADE_PULL);
  };
  const drawerWith = (gesture: L.Swipe) => {
    if (gesture.phase === "begin") {
      reloadApps();
    }
    layers = L.drawerFollowed(layers, gesture, -DRAWER_PULL);
  };
  $effect(() => {
    const grabbed = (Object.keys(EDGES) as GestureEdge[]).flatMap((edge) => {
      try {
        domicile.gestures.grab(`edge:${edge}`);
        return [edge];
      } catch (error) {
        console.error("[phone] grabbing edge", edge, error);
        return [];
      }
    });
    const unlisten = domicile.gestures.on("gesture", (gesture: Gesture) => {
      if (gesture.kind !== "edge" || gesture.edge === undefined) {
        return;
      }
      if (gesture.edge === "top") {
        pullWith(gesture);
      } else if (gesture.edge === "bottom") {
        drawerWith(gesture);
      } else if (gesture.phase === "end" && !gesture.canceled) {
        EDGES[gesture.edge]();
      }
    });
    return () => {
      unlisten();
      for (const edge of grabbed) {
        domicile.gestures.ungrab(`edge:${edge}`);
      }
    };
  });

  // The side keys. The shade's own Volume item mounts only while it shows,
  // so the keys go to one that always does.
  let volumeKeys = $state<ReturnType<typeof Volume>>();
  const SIDE_KEYS: Readonly<Record<string, SideKey>> = {
    XF86AudioRaiseVolume: "up",
    XF86AudioLowerVolume: "down",
    XF86PowerOff: "power",
  };
  const logged = <T extends NonNullable<unknown>>(what: string, done: Promise<Result<T, SystemError>>) =>
    done
      .then((result) => result.match({ Ok: () => undefined, Err: (error) => console.error(`[phone] ${what}`, error) }))
      .catch((error: unknown) => console.error(`[phone] ${what}`, error));
  const CHORDS: Readonly<Record<ChordAction, () => void>> = {
    none: () => undefined,
    screenshot: () => void logged("screenshot", domicile.capture.screenshot()),
    record: () => void logged("recording", domicile.capture.screenRecord()),
    mute: () => volumeKeys?.mute(),
    keypad: () => {
      home();
      openT9();
    },
    recents: () => recents(),
    explode: () => screenBox?.animate(EXPLODE_FRAMES, EXPLODE_MS),
  };
  // The screen bursts into shards and falls back together, over home or an
  // app alike. The phone has no motion sensor in Linux yet, so a chord
  // stands in for a shake.
  let screenBox = $state<HTMLElement>();
  $effect(() => {
    void domicile.effects
      .register(EXPLODE, explode)
      .then((registered) =>
        registered.match({ Ok: () => undefined, Err: (why) => console.error("[phone] explode effect:", why) }),
      );
  });
  const sideEffect = (keys: ReturnType<typeof sideKeys>) => (effect: SideEffect) => {
    if (effect.kind === "wait") {
      setTimeout(() => keys.expire().forEach(sideEffect(keys)), effect.ms);
    } else if (effect.kind === "volume") {
      volumeKeys?.[effect.key]();
    } else if (effect.kind === "power") {
      powerKey();
    } else {
      CHORDS[chords[effect.key]]();
    }
  };
  $effect(() => {
    const keys = sideKeys();
    for (const chord of Object.keys(SIDE_KEYS)) {
      try {
        domicile.keyboard.grab(chord, { whileInhibited: true });
      } catch (error) {
        console.error("[phone] grabbing", chord, error);
      }
    }
    return domicile.keyboard.on("shortcut", ({ chord }) => {
      const key = SIDE_KEYS[chord];
      if (key !== undefined) keys.press(key, performance.now()).forEach(sideEffect(keys));
    });
  });
  // While locked no grab fires: the page keeps every key instead
  // (docs/LOCK.md), so the same keys are heard as the page's own.
  const LOCKED_KEYS: Readonly<Record<string, () => void>> = {
    AudioVolumeUp: () => volumeKeys?.up(),
    AudioVolumeDown: () => volumeKeys?.down(),
    // Chromium names XF86PowerOff "PowerOff"; "Power" is a different key.
    PowerOff: () => powerKey(),
    Power: () => powerKey(),
  };
  $effect(() => {
    const onKey = (event: KeyboardEvent) => {
      const run = LOCKED_KEYS[event.key];
      if (locked.current === true && run !== undefined && !event.repeat) {
        event.preventDefault();
        run();
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  });

  const clock = minutes();
  const listed = watch(domicile.notifications, "change", () => domicile.notifications.list);
  // A recording or a shared screen, which the desktop's bar stops from its
  // Capturing item: the phone has no bar, so the status bar does.
  const capturing = watch(domicile.portals, "change", () =>
    (domicile.portals.capturing ?? []).filter(({ kind }) => kind !== CapturingKind.Agent),
  );
  // Everything kept is unread until the notification center has shown it.
  let seen = $state(0);
  $effect(() => {
    if (shade.pull === 1) {
      seen = Math.max(0, ...(listed.current ?? []).map(({ time }) => time));
    }
  });
  const unread = $derived(unreadOf(listed.current ?? [], seen));

  const iconOf = (app: string, title?: string) =>
    app === "browser"
      ? browserIcon()
      : app === "files"
        ? filesIcon()
        : // An app module's window carries domicile's own app ID, and its
          // mark; its title names the app.
          ((title === undefined ? undefined : apps.iconNamed(title)) ?? apps.appIcon(app));
</script>

<div class="phone" bind:this={screenBox}>
  <!-- A press anywhere on it pulls the notification center down. -->
  <button
    class="status"
    type="button"
    aria-label={unread > 0 ? `Open the notification center, ${unread} unread` : "Open the notification center"}
    style:height="{statusHeight}px"
    style:padding-inline="{cornerInset}px"
    style:--notch-clear="{notchWidth / 2 + NOTCH_MARGIN}px"
    onclick={openShade}
  >
    <span class="side">
      <span class="clock">
        {clock.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
      </span>
      {#if unread > 0}<span class="unread" role="img" aria-label="{unread} notifications">{mdBell} {unread}</span>{/if}
      {#each capturing.current ?? [] as session (session.id)}
        <!-- Inside the status bar's button, so not a button itself; a tap stops the capture. -->
        <!-- svelte-ignore a11y_click_events_have_key_events (nested in the status bar's button: a finger stops it, no keyboard can) -->
        <span
          class="capturing"
          role="button"
          tabindex="-1"
          aria-label="Stop {CapturingKind[session.kind]} by {session.appId || 'an application'}"
          onclick={(event) => {
            event.stopPropagation();
            domicile.portals.stopCapturing(session.id);
          }}
        >
          ● REC
        </span>
      {/each}
    </span>
    <span class="side icons"><Microphone /><StatusIcons /><Battery warn /></span>
  </button>

  <div class="windows">
    <Scrolling bind:this={layout} screens={places} width={1} presets={[1]} gap={0} framed={false} {iconOf}>
      {#snippet drawOwn(window, hooks)}
        {#if window.kind === "files"}
          <Files start={window.start} touch {...hooks} />
        {/if}
      {/snippet}
    </Scrolling>
  </div>

  {#if showingRecents}
    <Recents
      cards={layout?.recent() ?? []}
      {iconOf}
      preview={stillOf}
      top={statusHeight}
      bottom={NAV_HEIGHT}
      onshow={showApp}
      onclose={(key) => layout?.closeWindow(key)}
      oncloseall={closeAll}
    />
  {:else if showingHome}
    <Home
      {dock}
      top={statusHeight}
      bottom={NAV_HEIGHT}
      onrun={run}
      onsearch={searchApps}
      onkeypad={openT9}
      onapps={openDrawer}
      onswipe={drawerWith}
      {wallpaper}
    />
    {#if showingT9}
      <T9
        apps={allApps}
        {frequent}
        {contacts}
        top={statusHeight}
        bottom={NAV_HEIGHT}
        onrun={run}
        oncall={callNumber}
        ontext={textNumber}
        onclose={() => (layers = L.keypadShut(layers))}
      />
    {/if}
  {/if}

  <Drawer
    bind:this={drawer}
    pull={drawerSheet.pull}
    dragging={drawerSheet.dragging}
    apps={allApps}
    {frequent}
    {web}
    bottom={NAV_HEIGHT + keyboardHeight}
    onrun={run}
    onclose={closeDrawer}
  />

  <div class="bottom">
    {#if showingBar && pageBar.controls !== undefined}
      <div class="page-bar" bind:clientHeight={barHeight}>{@render pageBar.controls()}</div>
    {/if}
    <!-- The keyboard's room: it draws in its own layer, below. -->
    <div style:height="{keyboardHeight}px"></div>
    <!-- Presses take no focus, so a field keeps its keyboard. -->
    <nav class="nav" style:height="{NAV_HEIGHT}px">
      <button aria-label="Back" onpointerdown={(event) => event.preventDefault()} onclick={back}>◁</button>
      <button
        aria-label="Home, or hold for extensions"
        onpointerdown={(event) => {
          event.preventDefault();
          homeDown();
        }}
        onpointerup={homeUp}
        onpointercancel={homeUp}
        onclick={() => {
          if (!heldHome) home();
        }}
      >
        ○
      </button>
      <button aria-label="Recents" onpointerdown={(event) => event.preventDefault()} onclick={recents}>▢</button>
      {#if nativeFocus.current !== undefined && !showingHome}
        <button
          class="keys"
          aria-label={typingKeys ? "Hide the keyboard" : "Show the keyboard"}
          aria-pressed={typingKeys}
          onpointerdown={(event) => event.preventDefault()}
          onclick={() => (layers = L.keysToggled(layers))}
        >
          {mdKeyboard}
        </button>
      {/if}
    </nav>
  </div>

  {#if showingExtensions}
    <ExtensionsSheet
      top={statusHeight}
      bottom={NAV_HEIGHT}
      onclose={() => {
        layers = L.extensionsShut(layers);
        layout?.refocus();
      }}
    />
  {/if}

  <Shade
    pull={shade.pull}
    dragging={shade.dragging}
    onclose={closeShade}
    onswipe={pushShade}
    onshow={(id) => showApp(`browser:${id}`)}
    onpress={pressedNotification}
  >
    {#snippet quick()}
      <!-- Named under each, as a phone's are: a bare icon does not say it opens a panel. -->
      <span class="tile"><Network onclose={() => layout?.refocus()} /><span class="caption">Wi-Fi</span></span>
      <span class="tile"><Mobile onclose={() => layout?.refocus()} /><span class="caption">Mobile</span></span>
      <span class="tile"><Bluetooth onclose={() => layout?.refocus()} /><span class="caption">Bluetooth</span></span>
      <span class="tile"><Volume onclose={() => layout?.refocus()} /><span class="caption">Sound</span></span>
      <span class="tile"><Flashlight /><span class="caption">Torch</span></span>
      <span class="tile"><Battery /><span class="caption">Battery</span></span>
      <span class="tile"><Power onchosen={closeShade} /><span class="caption">Power</span></span>
      <Brightness />
      <DisplaySize {scale} onchange={rescale} />
    {/snippet}
  </Shade>

  <div class="volume-keys" style:--volume-level-bottom="{NAV_HEIGHT + keyboardHeight + 16}px">
    <Volume bare call={calling} bind:this={volumeKeys} />
  </div>

  <!-- An app's portal dialogs: file choosers, screenshots, access questions. -->
  <Portals onclose={() => layout?.refocus()} icon={apps.appIcon} wholeScreenshots />

  <Lock onunlock={() => layout?.refocus()} {pinPad} {pinLength}>
    <LockBattery />
  </Lock>

  <!-- The on-screen keyboard is drawn over everything: no window, popup,
       suggestion list, shade, dialog or toast may cover the keys being typed
       on. Keep it the last layer and the highest. While locked it hides
       instead: the lock screen has its own PIN pad. -->
  <div class="input" style:bottom="{NAV_HEIGHT}px">
    <ScreenKeyboard
      bind:this={keyboard}
      bind:height={keyboardHeight}
      language={keyboardLanguage}
      longPress={keyboardLongPress}
      suppressed={locked.current === true}
      keysOnly={typingKeys && nativeFocus.current !== undefined && !showingHome}
    />
  </div>

  <!-- A debug view, so it alone draws over the keyboard; it takes no input. -->
  {#if showTouches}
    <Touches />
  {/if}
</div>

<style>
  /* The engine's default face is a serif, and a page that names none gets it. */
  :global(html) {
    font-family: var(--ui-font);
  }

  .tile {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .caption {
    font-size: 11px;
    color: var(--ui-global-normal-foreground);
    opacity: 0.8;
  }

  /* A button takes the engine's own face, not the page's, so its icon glyph
     would have no font. */
  :global(button) {
    font-family: inherit;
  }

  .phone {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    user-select: none;
    background: var(--ui-global-normal-background);
    container-type: size;
    contain: layout;
  }

  .status {
    position: absolute;
    inset: 0 0 auto;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: 13px;
  }

  /* Each side stays clear of the camera notch at the top's centre: the
     bar's middle minus half the notch and a margin (--notch-clear). */
  .capturing {
    padding: 0 6px;
    border-radius: 10px;
    background: var(--palette-red);
    color: var(--palette-red-on);
    font-size: 12px;
    font-weight: 600;
  }

  .side {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(50% - var(--notch-clear));
    overflow: hidden;
    white-space: nowrap;
  }

  .icons {
    margin-left: auto;
    justify-content: flex-end;
  }

  .windows {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .bottom {
    position: absolute;
    inset: auto 0 0;
    z-index: 10;
  }

  /* Above the lock (1000) and every other layer. */
  .input {
    position: absolute;
    inset-inline: 0;
    z-index: 100000;
  }

  /* The address bar is at the bottom, so its suggestions open upward, the
     best nearest the bar, rather than down under the keyboard. */
  .page-bar :global(.suggestions) {
    top: auto;
    bottom: 100%;
    flex-direction: column-reverse;
    border-radius: 8px 8px 0 0;
  }

  .page-bar {
    --bar-height: 48px;
    display: flex;
    align-items: center;
    height: var(--bar-height);
    padding-inline: 8px;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
  }

  /* Made for the desktop's bar, half its width; here it has the row. */
  .page-bar :global(form.in-bar) {
    flex: 1;
    width: auto;
  }

  .nav {
    position: relative;
    display: flex;
    justify-content: space-around;
    align-items: center;
    background: var(--ui-global-dark-background);
  }

  .nav button {
    width: 72px;
    height: 100%;
    border: none;
    background: none;
    color: var(--ui-global-normal-foreground);
    font-size: 22px;
  }

  /* Beside the three, not among them: they keep their places. */
  .nav .keys {
    position: absolute;
    right: 0;
    width: 48px;
    font-family: var(--ui-font);
  }

  .nav .keys[aria-pressed="true"] {
    color: var(--ui-accent-normal);
  }
</style>
