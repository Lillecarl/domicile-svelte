<script lang="ts">
  import type { Result } from "@cprussin/option-result";
  import type { Gesture, GestureEdge } from "@domicile-desktop/sdk/desktop/gestures";
  import { DEFAULT_NOTIFICATION_ACTION, type Notification } from "@domicile-desktop/sdk/notification";
  import { readOptions, type ThemeOverrides } from "@domicile-desktop/sdk/options";
  import type { SystemError } from "@domicile-desktop/sdk/system";
  import Battery from "@domicile-svelte/plugd-power";
  import LockBattery from "@domicile-svelte/plugd-power/lock";
  import { plugEvent, type PowerDetails, shipMode } from "@domicile-svelte/plugd-power/plugd";
  import { plugdPower } from "@domicile-svelte/plugd-power/plugd-power";
  import Network from "@domicile-svelte/bar-network";
  import { followPortals } from "@domicile-svelte/bar-network/portal";
  import Bluetooth from "@domicile-svelte/bar-bluetooth";
  import Idle from "@domicile-svelte/bar-idle";
  import { readPause, writePause } from "@domicile-svelte/bar-notifications/pause";
  import Microphone from "@domicile-svelte/bar-privacy";
  import Camera from "@domicile-svelte/bar-privacy/camera";
  import { appCaptures, captureName } from "@domicile-svelte/bar-privacy/captures";
  import {
    headHidden,
    heardHeads,
    initialHeads,
    keyOf,
    unread as unreadOf,
    upOf,
  } from "@domicile-svelte/bar-notifications/toasting";
  import Toasts from "@domicile-svelte/bar-notifications/toasts";
  import Volume from "@domicile-svelte/bar-volume";
  import MixerPanel from "@domicile-svelte/bar-volume/mixer";
  import { Files } from "@domicile-svelte/files";
  import LockMedia from "@domicile-svelte/bar-media/lock";
  import { Media } from "@domicile-svelte/media";
  import {
    byUse,
    installedSource,
    type Item,
    ranRecently,
    readRecent,
    readUses,
    used,
  } from "@domicile-svelte/launcher";
  import { Lock } from "@domicile-svelte/lock";
  import {
    accept,
    holdAndAccept,
    type Call,
    type Contact,
    dialable,
    hangup,
    hearIms,
    hearTexts,
    isReceived,
    isRegistered,
    loadContacts,
    type Modem,
    muteImsCall,
    numberKey,
    readText,
    recordImsCall,
    type Modes,
    setModes,
    type Sms,
    watchCalls,
    type DataKeeper,
    type DataSettings,
    type DataValues,
    keepDataSettings,
    readChoices,
    type SimChange,
    talkingTo,
  } from "@domicile-svelte/modem";
  import {
    forget,
    forgettable,
    learn,
    learnedJson,
    learnTyped,
    NOTHING_LEARNED,
    letterCentres,
    type NextWords,
    nextWordsOf,
    readLearned,
    ScreenKeyboard,
    suggest,
    wordBefore,
    type Words,
    wordsOf,
  } from "@domicile-svelte/screen-keyboard";
  import {
    endFeedback,
    setFeedbackProfile,
    tapFeedback,
    triggerFeedback,
  } from "@domicile-svelte/screen-keyboard/feedback";
  import { CORRECTION_COSTS } from "@domicile-svelte/screen-keyboard/tuning";
  import {
    acrossLocks,
    deskArea,
    describe,
    failed,
    fromListening,
    grabGestures,
    minutes,
    payOwed,
    provideBack,
    provideKeyboard,
    provideKeyboardStandIns,
    reducedMotion,
    serveCommands,
    useDomicile,
    useRetained,
    useTimers,
    watch,
    windowsHome,
    coalesce,
    applyPreferences,
    PREFERENCES_FILE,
    preferencesSaver,
  } from "@domicile-svelte/svelte";
  import { grabChords } from "@domicile-svelte/keybinds";
  import {
    type AppLook,
    appThemeChanges,
    followDeskTheme,
    type Fonts,
    fontsOf,
    publishing,
    type ThemeChange,
    themeEdits,
    themeOf,
    TOKENS_PATH,
    tokensOf,
  } from "@domicile-svelte/theme";
  import Root from "@domicile-svelte/theme/root";
  import {
    addressOf,
    Bookmarks,
    provideBookmarks,
    providePageBar,
    provideGrants,
    provideSearch,
    stateWriter,
  } from "@domicile-svelte/browser";
  import { frameTrace, provideWindowManager, Single } from "@domicile-svelte/windows";
  import { traceCommand } from "@domicile-svelte/windows/trace-command";
  import { untrack } from "svelte";
  import { picture, Portals } from "@domicile-svelte/portals";
  import { devicePixelRatio } from "svelte/reactivity/window";
  import {
    mdBell,
    mdKeyboard,
    mdRecordRec,
    mdScreenRotation,
    mdScreenRotationLock,
    mdMagnifyPlusOutline,
  } from "@domicile-svelte/theme/glyphs";
  import { on } from "svelte/events";

  import Drawer from "./Drawer.svelte";
  import DoNotDisturb from "./DoNotDisturb.svelte";
  import QuickToggle from "./QuickToggle.svelte";
  import Flashlight from "./Flashlight.svelte";
  import PowerBank from "./PowerBank.svelte";
  import Touchpad from "./Touchpad.svelte";
  import TouchpadTile from "./TouchpadTile.svelte";
  import Home from "./Home.svelte";
  import Mobile from "./Mobile.svelte";
  import Power from "./Power.svelte";
  import PowerSheet from "./PowerSheet.svelte";
  import Touches from "./Touches.svelte";
  import Recents from "./Recents.svelte";
  import { type About, readAbout } from "./about";
  import { AndroidKeyboard } from "./android-keyboard";
  import { FC_MONO, FC_TEXT, families, type InstalledFonts } from "./fonts";
  import { setStrength, watchStrength } from "./haptics";
  import { applyStrengths } from "./feedbackd";
  import { phoneSettings } from "./settings/entries";
  import { migratedOverrides, OVERRIDES, overlaid, readOverrides, withOverride } from "./settings/overrides";
  import ScreenTimePanel from "./settings/ScreenTimePanel.svelte";
  import Settings from "./settings/Settings.svelte";
  import {
    browserHome,
    closedRecent,
    type HomeKeys,
    isAndroid,
    isAndroidWindow,
    itemOfApp,
    keysMove,
    keepSlots,
    openWindowOf,
    withModules,
    readSlots,
  } from "./home";
  import { atScale, readScale } from "./display-size";
  import Brightness from "./Brightness.svelte";
  import DisplaySize from "./DisplaySize.svelte";
  import { commandsOf } from "./commands";
  import { checkPortal } from "@domicile-desktop/system-network/portal";
  import { watchNetwork } from "@domicile-desktop/system-network/network";
  import ExtensionsSheet from "./ExtensionsSheet.svelte";
  import { EXPLODE, EXPLODE_FRAMES, EXPLODE_MS, explode } from "./explode";
  import { notice, notify } from "./notify";
  import SignIn from "./SignIn.svelte";
  import SimPin from "./SimPin.svelte";
  import { soundServer } from "@domicile-desktop/system-audio/sound-server";
  import { callAudio } from "./call-audio.svelte";
  import { callLog } from "./call-log.svelte";
  import { setCameraAccess, watchCameraAccess } from "./camera-access";
  import { inCall, newRing, newTexts, ringingIn, senderOf, shownOverLock, textKey } from "./incoming";
  import LockCall from "./LockCall.svelte";
  import LockNotices from "./LockNotices.svelte";
  import {
    appModes,
    type Arrived,
    type LockCard,
    lockCards,
    unseenFrom,
    modeOf,
    readNotifiers,
    showsTitle,
    withNotifiers,
    withText,
  } from "./lock-notices";
  import * as L from "./layers";
  import { provideModemWatch } from "./modem-watch";
  import { onceDrawn } from "./once-drawn";
  import * as P from "./power";
  import { idleStages, type StageSeconds } from "./idle-stages.svelte";
  import * as Reach from "./reach";
  import * as R from "./ringer";
  import { atEar } from "./at-ear.svelte";
  import { autoRotate } from "./auto-rotate.svelte";
  import { notchSide } from "./rotation";
  import { credited, kept, readScreenTime, type ScreenTime } from "./screen-time";
  import { options } from "./options";
  import type { QuickTile } from "./quick";
  import { chordRecord, recordingsOf } from "./recording";
  import { type Combo, type ComboAction, comboDoes, sideKeys, type SideEffect, type SideKey } from "./side-keys";
  import { flashlight } from "./flashlight.svelte";
  import Shade from "./Shade.svelte";
  import StatusIcons from "./StatusIcons.svelte";
  import T9 from "./T9.svelte";

  const domicile = useDomicile();
  const timers = useTimers();

  let fonts = $state<Fonts>({ text: options.font.default, mono: options.monoFont.default });
  // The config file's own `theme` tokens, which win over the shell's colours and fonts.
  let fileTokens = $state.raw<ThemeOverrides>({});
  let appLook = $state.raw<AppLook>({
    style: options.appStyle.default,
    accent: options.appAccent.default,
    highContrast: options.appHighContrast.default,
    reducedMotion: options.appReducedMotion.default,
    fonts: options.appFonts.default,
  });
  const deskTheme = followDeskTheme(
    domicile,
    () => fonts,
    () => fileTokens,
    () => appLook.style,
  );

  const pageBar = providePageBar();
  const backButton = provideBack();
  const search = provideSearch();
  const grants = provideGrants();
  provideBookmarks(new Bookmarks(domicile.files, domicile.session));
  // The config's shell_options, with what the Settings app set over them.
  let given = $state.raw(domicile.shell.options);
  $effect(() =>
    domicile.shell.on("optionschange", () => {
      given = domicile.shell.options;
    }),
  );
  let overrides = $state.raw(migratedOverrides(readOverrides(localStorage.getItem(OVERRIDES))));
  const setOverride = (key: string, value: unknown) => {
    overrides = withOverride(overrides, key, value, (configured.values as Record<string, unknown>)[key]);
    localStorage.setItem(OVERRIDES, JSON.stringify(overrides));
  };
  const configured = $derived(readOptions(options, given));
  $effect(() => {
    for (const line of configured.dropped) {
      console.warn("[phone] shell_options:", line);
    }
  });
  const optionValues = $derived(readOptions(options, overlaid(given, overrides)).values);

  // Apps wear the shell's colours and fonts through its `theme` option, which
  // the settings portal serves them. It is a temporary change, which ends with
  // the desktop or when the config file changes it, so each start and each
  // config change publishes again.
  const ownTokens = $derived(tokensOf(deskTheme.theme, fontsOf(fonts)));
  const publishTokens = async (own: ThemeOverrides, theme: unknown) => {
    const change = (await domicile.config.overrides()).find(
      ({ path }) => path.length === TOKENS_PATH.length && TOKENS_PATH.every((key, at) => path[at] === key),
    );
    const decided = publishing(change, theme, own);
    fileTokens = decided.file;
    if (decided.publish !== undefined) await domicile.config.setOverride(TOKENS_PATH, decided.publish);
  };
  let publishedTokens = Promise.resolve();
  $effect(() => {
    if (given === undefined) return;
    const own = ownTokens;
    const theme = given["theme"];
    publishedTokens = publishedTokens.then(() => publishTokens(own, theme)).catch(failed("[phone] theme tokens"));
  });
  // Other apps read the config's `theme` section through the settings portal.
  // The accent comes from the scheme alone: the desk wears the config's
  // accent_color, so the desk's own would feed back the last one set here.
  const appChanges = $derived(appThemeChanges(appLook, themeOf(deskTheme.scheme), fontsOf(fonts)));
  const applyAppLook = async (changes: readonly ThemeChange[]) => {
    const edits = themeEdits(changes, await domicile.config.overrides());
    if (edits.reset.length > 0) await domicile.config.resetOverrides(edits.reset);
    for (const { path, value } of edits.set) await domicile.config.setOverride(path, value);
  };
  let appliedLook = Promise.resolve();
  $effect(() => {
    if (given === undefined) return;
    const changes = appChanges;
    appliedLook = appliedLook.then(() => applyAppLook(changes)).catch(failed("[phone] other apps' look"));
  });
  $effect(() => {
    const values = optionValues;
    untrack(() => {
      deskTheme.configured = values.scheme;
      fonts = { text: values.font, mono: values.monoFont };
      appLook = {
        style: values.appStyle,
        accent: values.appAccent,
        highContrast: values.appHighContrast,
        reducedMotion: values.appReducedMotion,
        fonts: values.appFonts,
      };
      search.engine = values.search;
      apps.omit = values.omitApps;
      grants.lines = values.allow;
      statusHeightSet = values.statusHeight;
      cornerInsetSet = values.cornerInset;
      notchWidthSet = values.notchWidth;
      insetsAtScale = values.insetsAtScale;
      pinPad = values.pinPad;
      pinLength = values.pinLength;
      answerLocked = values.answerLocked;
      lockDelaySeconds = values.lockDelaySeconds;
      wordLists = values.wordLists;
      wordListLanguages = values.wordListLanguages;
      nextWordTables = values.nextWordTables;
      learnWords = values.learnWords;
      stageSeconds = {
        dim: values.dimAfterSeconds,
        off: values.screenOffAfterSeconds,
        lockedOff: values.lockedScreenOffAfterSeconds,
      };
      keyboardLanguage = values.keyboardLanguage;
      keyboardLongPress = values.keyboardLongPressMs;
      keyboardTweaks = {
        suggestions: values.keyboardSuggestions,
        nextWords: values.keyboardNextWords,
        correct: values.keyboardCorrect,
        correction: values.keyboardCorrection,
        correctFrom: values.keyboardCorrectFrom,
        deleteWords: values.keyboardDeleteWords,
        markAfterPick: values.keyboardMarkAfterPick,
      };
      showTouches = values.showTouches;
      hand = values.hand;
      navOrder = values.navOrder;
      combos = {
        volumeDownPower: values.volumeDownPower,
        volumeUpPower: values.volumeUpPower,
        volumeUpDown: values.volumeUpDown,
        powerTwice: values.powerTwice,
      };
      wallpaperPath = values.wallpaper;
    });
  });

  let statusHeightSet = $state(options.statusHeight.default);
  let cornerInsetSet = $state(options.cornerInset.default);
  let notchWidthSet = $state(options.notchWidth.default);
  let insetsAtScale = $state(options.insetsAtScale.default);
  const NOTCH_MARGIN = 6;
  let pinPad = $state(options.pinPad.default);
  let pinLength = $state(options.pinLength.default);
  let answerLocked = $state(options.answerLocked.default);
  let lockDelaySeconds = $state(options.lockDelaySeconds.default);
  let wordLists = $state.raw(options.wordLists.default);
  let wordListLanguages = $state.raw(options.wordListLanguages.default);
  let nextWordTables = $state.raw(options.nextWordTables.default);
  /** The files at `paths` as `parse` reads them, or nothing when all are missing or empty; a later change wins. */
  const loadEach = <T,>(
    paths: readonly string[],
    parse: (texts: string[]) => T,
    apply: (value: T | undefined) => void,
  ) => {
    let current = true;
    Promise.all(paths.map(async (path) => (await domicile.files.readText(path)).unwrapOr("")))
      .then((texts) => {
        if (current) apply(texts.some((text) => text !== "") ? parse(texts) : undefined);
      })
      .catch(failed(`[phone] ${paths.join(", ")}`));
    return () => {
      current = false;
    };
  };
  // Built once per change of lists: about 0.5 s on fp4 for two 50k-word lists.
  let words = $state.raw<Words>();
  $effect(() => loadEach(wordLists, wordsOf, (loaded) => (words = loaded)));
  let nextWords = $state.raw<NextWords>(new Map());
  $effect(() => loadEach(nextWordTables, nextWordsOf, (loaded) => (nextWords = loaded ?? new Map())));
  let learnWords = $state(options.learnWords.default);
  // In the shell's own storage on this phone; nothing syncs it.
  const LEARNED_WORDS = "keyboard.learned";
  let learned = $state.raw(readLearned(localStorage.getItem(LEARNED_WORDS)));
  $effect(() => {
    if (!learnWords) {
      savingLearned.cancel();
      learned = NOTHING_LEARNED;
      localStorage.removeItem(LEARNED_WORDS);
    }
  });
  const learnWord = (word: string, before: string) => {
    if (learnWords) {
      learned = words === undefined ? learn(learned, word) : learnTyped(words, learned, before, word);
      savingLearned.poke();
    }
  };
  // Written once typing pauses, and at least every half minute while it goes
  // on: a full store is about 470 kB, 14 ms to write on fp4 (domicile-svelte#151).
  const savingLearned = coalesce(2000, 30_000, () => {
    if (learnWords) localStorage.setItem(LEARNED_WORDS, learnedJson(learned));
  });
  $effect(() => () => savingLearned.flush());
  /** A word list's language in its own name, from its tag: "Svenska" for sv. */
  const languageName = (list: number): string => {
    const tag = wordListLanguages[list];
    const name =
      tag === undefined ? undefined : new Intl.DisplayNames([tag], { type: "language", fallback: "none" }).of(tag);
    return name === undefined ? `List ${list + 1}` : (name[0]?.toLocaleUpperCase(tag) ?? "") + name.slice(1);
  };
  /** The learned words for Settings, most used first, each with the languages it was learned in. */
  const learnedSummaries = $derived(
    [...learned.words.values()]
      .map(({ word, counts }) => ({
        word,
        uses: counts.reduce((sum, count) => sum + count, 0),
        languages: counts.flatMap((count, slot) => (count > 0 && slot > 0 ? [languageName(slot - 1)] : [])),
      }))
      .toSorted((a, b) => b.uses - a.uses || a.word.localeCompare(b.word)),
  );
  const forgetWord = (word: string) => {
    const choices = forgettable(learned, word);
    return choices.map((where) => ({
      label: where !== "everywhere" ? languageName(where) : choices.length === 1 ? "Forget" : "Everywhere",
      forget: () => {
        learned = forget(learned, word, where);
        savingLearned.poke();
      },
    }));
  };
  const completeWord = $derived.by(() => {
    const loaded = words;
    const known = learned;
    const next = nextWords;
    const { suggestions, nextWords: offerNext, correct, correction, correctFrom } = keyboardTweaks;
    const corrector = correct
      ? { keys: letterCentres(keyboardLanguage), from: correctFrom, cost: CORRECTION_COSTS[correction] }
      : undefined;
    if (loaded === undefined) return undefined;
    const model = { words: loaded, next, learned: known, ...(corrector === undefined ? {} : { corrector }) };
    return (before: string) => (!offerNext && wordBefore(before) === "" ? [] : suggest(model, before, suggestions));
  });
  let stageSeconds = $state.raw<StageSeconds>({
    dim: options.dimAfterSeconds.default,
    off: options.screenOffAfterSeconds.default,
    lockedOff: options.lockedScreenOffAfterSeconds.default,
  });
  let keyboardLanguage = $state(options.keyboardLanguage.default);
  let keyboardLongPress = $state(options.keyboardLongPressMs.default);
  let keyboardTweaks = $state.raw({
    suggestions: options.keyboardSuggestions.default,
    nextWords: options.keyboardNextWords.default,
    correct: options.keyboardCorrect.default,
    correction: options.keyboardCorrection.default,
    correctFrom: options.keyboardCorrectFrom.default,
    deleteWords: options.keyboardDeleteWords.default,
    markAfterPick: options.keyboardMarkAfterPick.default,
  });
  let showTouches = $state(options.showTouches.default);
  let hand = $state(options.hand.default);
  let navOrder = $state(options.navOrder.default);
  // On the root, as the apps set it from ~/.local/state/domicile-svelte/preferences.json,
  // which this shell writes: an app's page gets no shell options.
  const savePreferences = preferencesSaver(
    stateWriter(domicile.files, domicile.session, PREFERENCES_FILE, failed("[preferences]")),
  );
  // Zoom mode: whether a pinch magnifies the shell and its apps. A reloaded shell keeps it.
  const ZOOM = "phone.zoom";
  let zoom = $state(localStorage.getItem(ZOOM) === "on");
  const toggleZoom = () => {
    zoom = !zoom;
    localStorage.setItem(ZOOM, zoom ? "on" : "off");
  };
  $effect(() => {
    const preferences = { hand, zoom };
    applyPreferences(document.documentElement, preferences);
    savePreferences(given !== undefined, preferences);
  });
  let wallpaperPath = $state(options.wallpaper.default);
  const wallpaperPicture = picture(() => (wallpaperPath === "" ? undefined : wallpaperPath));
  let combos = $state<Record<Combo, string>>({
    volumeDownPower: options.volumeDownPower.default,
    volumeUpPower: options.volumeUpPower.default,
    volumeUpDown: options.volumeUpDown.default,
    powerTwice: options.powerTwice.default,
  });
  const torch = flashlight(domicile);
  // A key combination toggles it before the shade's tile ever shows: it needs the LEDs read.
  $effect(() => torch.read());
  const layout = provideWindowManager();
  // The shell's surfaces claim the keys from the windows, and give them back as they close.
  // With no claim left, the keys go where the layers give them.
  provideKeyboard(
    windowsHome(domicile.windows, () =>
      L.keysOf(layers) === "app" ? layout.refocus() : domicile.windows.focusShell(),
    ),
  );
  provideKeyboardStandIns();
  let keyboardHeight = $state(0);
  // Whether a text field has the keyboard, not the bottom row's button.
  let keyboardForField = $state(false);
  const locked = watch(domicile.session, "lockchange", () => domicile.session.locked);
  $effect(() => {
    if (locked.current === false) {
      loadContacts(domicile.files)
        .then((read) => (contacts = read))
        .catch(failed("[phone] contacts:"));
    }
  });
  const sessionReport = (): P.Report => ({
    locked: domicile.session.locked === true,
    idle: domicile.session.idle === true,
  });
  let power = $state.raw(P.reported(P.initialPower, sessionReport(), performance.now()));
  // Folded in the session's own callbacks: each lock and idle change once, as it happens.
  $effect(() => {
    const heard = () => {
      power = P.reported(power, sessionReport(), performance.now());
    };
    const unlisten = [domicile.session.on("lockchange", heard), domicile.session.on("idlechange", heard)];
    return () => unlisten.forEach((each) => each());
  });
  const OWED: Readonly<Record<P.Owed, () => void>> = {
    lock: () => domicile.session.lock(),
    // The screen lights up again with the last picture it drew, before the page
    // can draw another: black by then, and not what an unlocked phone showed.
    // A wake may come between.
    sleep: () =>
      onceDrawn(timers, () => {
        if (power.slept) void logged("sleep", domicile.displays.sleep());
      }),
    wake: () => void logged("wake", domicile.displays.wake()),
  };
  payOwed(
    () => power,
    (paid) => (power = paid),
    (owed) => owed.forEach((each) => OWED[each]()),
  );
  const wake = () => {
    power = P.woken(power);
  };
  $effect(() => {
    const at = P.lockAt(power, lockDelaySeconds * 1000);
    if (at !== undefined) {
      return timers.after(Math.max(0, at - performance.now()), () => {
        power = P.lockDue(power);
      });
    }
  });
  $effect(() => {
    const touched = () => {
      power = P.relit(power);
    };
    return on(window, "pointerdown", touched, { capture: true, passive: true });
  });
  $effect(() =>
    fromListening(
      () => domicile.displays.asleep(),
      "whether the displays sleep",
    )((asleep) => {
      power = asleep ? P.adopted(power, performance.now()) : P.relit(power);
    }),
  );
  atEar(
    domicile,
    () => calling,
    () => callSound.speaker,
    (near) => {
      power = P.neared(power, near, performance.now());
    },
  );
  /** The calls ringing in now, by path. */
  let ringing = $state.raw<ReadonlySet<string>>(new Set());
  // One value for every read without a call: a new set must not start the idle watch again.
  const rings = $derived(ringing.size > 0);
  const stages = idleStages(
    domicile.session,
    () => stageSeconds,
    () => locked.current === true,
    () => rings,
    () => {
      power = P.idled(power, performance.now(), calling);
    },
  );
  const powerKey = () => {
    power = P.pressed(power, performance.now());
  };
  let powerSheet = $state(false);
  let simPin = $state<SimPin>();
  // A long press on a dark screen only lights it, as a press does.
  const longPowerKey = () => {
    if (locked.current !== true && P.lit(power, performance.now())) {
      powerSheet = true;
    } else {
      powerKey();
    }
  };
  $effect(() => {
    if (locked.current === true) powerSheet = false;
  });

  // A phone has one screen; the first display is it.
  const displays = watch(domicile.displays, "change", () => domicile.displays.list);
  const screen = $derived.by(() => {
    const display = displays.current?.[0];
    const { width, height } = deskArea();
    return display === undefined
      ? { name: "screen", x: 0, y: 0, width, height }
      : { name: display.name, x: display.x, y: display.y, width: display.width, height: display.height };
  });
  const rotation = autoRotate(
    domicile,
    timers,
    () => displays.current?.[0],
    () => P.inUse(power),
  );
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
          Err: failed("[phone] display size"),
        }),
      )
      .catch(failed("[phone] display size"));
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
  // On a turned screen the notch is at a side: the whole shell keeps clear of it there.
  const notchAt = $derived(notchWidthSet > 0 ? notchSide(displays.current?.[0]?.transform) : undefined);
  const notchWidth = $derived(notchAt === undefined ? atScale(notchWidthSet, insetsAtScale, scale) : 0);
  const notchInset = $derived(notchAt === undefined ? 0 : statusHeight);

  let layers = $state.raw(L.initialLayers);
  const {
    home: showingHome,
    recents: showingRecents,
    t9: showingT9,
    extensions: showingExtensions,
    signIn: showingSignIn,
  } = $derived(L.viewOf(layers));
  const { shade, drawer: drawerSheet, keys: typingKeys } = $derived(layers);
  // A still of each window, for its Recents card: the layout keeps the last
  // of a window off screen, which draws no frame to take a new one from.
  const stillOf = async (key: string): Promise<string | undefined> => await layout.previewOf(key);
  // Home covers the app it leaves, so its still is taken on the way: once,
  // as Home opens. A capture changes the window list, so an effect that read
  // the list would capture again and again.
  $effect(() => {
    if (!showingHome) {
      return;
    }
    untrack(() => {
      for (const { key } of layout.listing()) {
        void stillOf(key);
      }
    });
  });
  const NAV_HEIGHT = 44;
  // The browser's address bar, at the bottom in thumb reach, while a browser
  // window shows; an app window has none. Its height while drawn.
  const showingBar = $derived(pageBar.controls !== undefined && !pageBar.title && !showingHome && !showingRecents);
  let barHeight = $state(0);
  // The app the screen shows, if Home or Recents does not cover it.
  const shownApp = $derived.by(() => {
    if (showingHome || showingRecents) return undefined;
    const shown = layout.shownWindow();
    return layout.listing().find(({ key }) => key === shown)?.app;
  });
  // Android lays the keyboard over its app and moves the app's own content
  // clear of it. A game that only takes keys has no field to move.
  const keyboardOverAndroid = $derived(keyboardForField && isAndroidWindow(shownApp));
  const androidKeyboard = new AndroidKeyboard(async (argv) =>
    (await domicile.processes.run(argv)).match({
      Ok: ({ code, stderr }) => (code === 0 ? undefined : stderr),
      Err: describe,
    }),
  );
  $effect(() => androidKeyboard.tell(keyboardOverAndroid ? Math.round(keyboardHeight * (scale ?? 1)) : 0));
  // The app takes the screen between the status bar and the navigation bar,
  // less the address bar and the keyboard while shown.
  const places = $derived.by(() => {
    const { name, x, y, height } = screen;
    const width = screen.width - notchInset;
    const bottom = NAV_HEIGHT + (keyboardOverAndroid ? 0 : keyboardHeight) + (showingBar ? barHeight : 0);
    return [
      {
        name,
        box: { x, y, width, height },
        room: { x, y: y + statusHeight, width, height: Math.max(0, height - statusHeight - bottom) },
      },
    ];
  });

  const apps = installedSource(domicile);
  grants.nameOf = apps.nameAt;
  // Domicile's own mark where the system installs it; else a theme's
  // generic browser, then Chromium's, as domicile's browser is Chromium.
  const browserIcon = () =>
    apps.icon("domicile-browser") ??
    apps.icon("web-browser") ??
    apps.icon("chromium") ??
    apps.appIcon("chromium-browser");
  const reloadApps = () => apps.reload();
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
    run: () => layout.openOwn("files", "", "Files"),
  };
  const mediaIcon = () => apps.icon("multimedia-photo-viewer") ?? apps.icon("image-x-generic");
  const media: Item = {
    key: "media",
    label: "Media",
    get icon() {
      return mediaIcon();
    },
    run: () => layout.openOwn("media", "", "Media"),
  };
  // The phone's own Settings; the desktop's is reached from its Developer options.
  const DEVELOPER = "phone.developer";
  const TAPS_TO_DEVELOP = 7;
  let developer = $state(localStorage.getItem(DEVELOPER) === "1");
  let generationTaps = 0;
  let about = $state.raw<About>({});
  let vibration = $state<number>();
  $effect(() =>
    watchStrength(domicile, (percent) => {
      vibration = percent;
    }),
  );
  let cameraAccess = $state<boolean>();
  $effect(() =>
    watchCameraAccess(domicile.dbus, (answer) => {
      cameraAccess = answer;
    }),
  );
  // One write at a time, so the last strengths asked for are the ones on disk.
  let applyingStrengths = Promise.resolve();
  $effect(() => {
    const { feedbackTheme, vibrateKeys, vibrateCalls, vibrateNotifications, vibrateAlarms } = optionValues;
    if (feedbackTheme === "") {
      return;
    }
    const strengths = { vibrateKeys, vibrateCalls, vibrateNotifications, vibrateAlarms };
    applyingStrengths = applyingStrengths.then(async () => {
      const error = await applyStrengths(domicile, feedbackTheme, strengths);
      if (error !== undefined) {
        failed("[phone] vibration of each kind")(error);
      }
    });
  });
  // Roaming and the access point, kept past a boot that writes the profile again.
  const DATA_CHOICES = "phone.data";
  let dataSettings = $state.raw<DataSettings>();
  let dataKeeper: DataKeeper | undefined;
  $effect(() => {
    // A locked desk refuses NetworkManager: started again as it unlocks.
    if (locked.current !== false) {
      return;
    }
    const keeper = keepDataSettings(
      domicile.dbus,
      {
        read: () => readChoices(localStorage.getItem(DATA_CHOICES)),
        write: (choices) => localStorage.setItem(DATA_CHOICES, JSON.stringify(choices)),
      },
      (now) => {
        dataSettings = now;
      },
    );
    dataKeeper = keeper;
    return () => {
      keeper.stop();
      dataKeeper = undefined;
    };
  });
  // Kept here, as an app that sent one last week is still one to choose for.
  const NOTIFIERS = "phone.notifiers";
  let notifiers = $state.raw<readonly string[]>(readNotifiers(localStorage.getItem(NOTIFIERS)));
  const settingsContext = {
    get values() {
      return optionValues;
    },
    overridden: (key: string) => Object.hasOwn(overrides, key),
    set: setOverride,
    reset: (key: string) => setOverride(key, undefined),
    get scale() {
      return scale;
    },
    rescale: (to: number) => rescale(to),
    get about() {
      return about;
    },
    get developer() {
      return developer;
    },
    tapGeneration: () => {
      generationTaps += 1;
      if (generationTaps >= TAPS_TO_DEVELOP && !developer) {
        developer = true;
        localStorage.setItem(DEVELOPER, "1");
      }
    },
    openDesktopSettings: () => apps.launch("domicile-settings"),
    get apps() {
      return apps.listed.map(({ id, name }) => ({ id, name, origin: apps.originOf(id) }));
    },
    shipMode: () => {
      void shipMode(domicile).then((error) => {
        if (error !== undefined) {
          failed("[phone] ship mode")(error);
        }
      });
    },
    forgetScreenTime: () => keepScreenTime({}),
    get radio() {
      return modem?.modes === undefined ? undefined : { modes: modem.modes, supported: modem.supportedModes };
    },
    setRadio: (modes: Modes) => {
      if (modem !== undefined) {
        void setModes(domicile.dbus, modem.path, modes).then((set) =>
          set.match({ Ok: () => undefined, Err: failed("[phone] mobile network modes") }),
        );
      }
    },
    get data() {
      return dataSettings;
    },
    chooseData: <Key extends keyof DataValues>(key: Key, value: DataValues[Key]) => dataKeeper?.choose(key, value),
    handBackData: (key: keyof DataValues) => dataKeeper?.handBack(key),
    get simLock() {
      return modem?.simLock;
    },
    changeSim: (change: SimChange) => simPin?.change(change),
    get vibration() {
      return vibration;
    },
    // A tap at the new strength, so the slider is felt as it is let go.
    setVibration: (percent: number) => {
      vibration = percent;
      void setStrength(domicile, percent).then((error) =>
        error === undefined
          ? tapFeedback(domicile.dbus, "org.domicile.Settings")
          : failed("[phone] vibration strength")(error),
      );
    },
    get cameraAccess() {
      return cameraAccess;
    },
    setCameraAccess: (allowed: boolean) => {
      void setCameraAccess(domicile.dbus, allowed).then((set) =>
        set.match({ Ok: () => undefined, Err: failed("[phone] camera access") }),
      );
    },
    get fonts() {
      return installedFonts;
    },
    get notifiers() {
      return notifiers;
    },
    get learned() {
      return learnedSummaries;
    },
    forgetLearned: (word: string) => {
      learned = forget(learned, word, "everywhere");
      savingLearned.poke();
    },
    forgetAllLearned: () => {
      learned = NOTHING_LEARNED;
      savingLearned.poke();
    },
  };
  const settings = $derived(phoneSettings(settingsContext));
  // Read once: fontconfig's list changes only with the system.
  let installedFonts = $state.raw<InstalledFonts>();
  const familiesBy = async (argv: string[]) =>
    (await domicile.processes.run(argv)).match({
      Ok: ({ code, stdout }) => (code === 0 ? families(stdout) : []),
      Err: (error) => {
        failed("[phone] font list")(error);
        return [];
      },
    });
  const readFonts = async () => {
    const [text, mono] = await Promise.all([familiesBy(FC_TEXT), familiesBy(FC_MONO)]);
    installedFonts = { text, mono };
  };
  const settingsApp: Item = {
    key: "settings",
    label: "Settings",
    get icon() {
      return apps.icon("preferences-system") ?? apps.icon("org.gnome.Settings");
    },
    run: () => {
      void readAbout(domicile.files).then((parts) => {
        about = parts;
      });
      if (installedFonts === undefined) {
        void readFonts();
      }
      layout.openOwn("settings", "", "Settings");
    },
  };
  const builtIn = [browser, files, media, settingsApp];
  const allApps = $derived([...apps.search(""), ...builtIn].sort((one, other) => one.label.localeCompare(other.label)));

  // How often each app was launched, which fills the dock and the drawer's
  // most used row.
  const LAUNCHES = "phone.launches";
  let launches = $state(readUses(localStorage.getItem(LAUNCHES)));
  // Which apps fill the dock follows use; where each sits does not (keepSlots).
  const DOCK = "phone.dock";
  let slots = $state(readSlots(localStorage.getItem(DOCK)));
  const dockKeys = $derived(
    keepSlots(
      slots,
      byUse(allApps, launches, ["browser"])
        .slice(0, 5)
        .map(({ key }) => key),
    ),
  );
  $effect(() => {
    const kept = JSON.stringify(dockKeys);
    // Until the installed apps are read, only the shell's own are listed: an
    // app missing then is not gone, and must keep its slot.
    const listed = allApps.length > builtIn.length;
    if (listed && kept !== JSON.stringify(untrack(() => slots))) {
      slots = dockKeys;
      localStorage.setItem(DOCK, kept);
    }
  });
  const dock = $derived(dockKeys.flatMap((key) => allApps.filter((item) => item.key === key)));
  const frequent = $derived(byUse(allApps, launches, ["browser"]).slice(0, 4));
  // The apps launched last, which Recents offers once their windows close.
  const RECENT = "phone.recent";
  let recent = $state.raw(readRecent(localStorage.getItem(RECENT)));
  const openWindows = () => withModules(layout.recent(), apps.appAt);
  const recentClosed = $derived(closedRecent(recent, allApps, openWindows(), 5));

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

  // The contacts the T9 keypad searches, read on each open, and the lock
  // screen's call names, read at start and on each unlock: a locked desk
  // reads no files.
  let contacts = $state.raw<Contact[]>([]);
  const openT9 = () => {
    reloadApps();
    layers = L.keypadShown(layers);
    loadContacts(domicile.files)
      .then((read) => (contacts = read))
      .catch(failed("[phone] contacts:"));
  };
  // Hidden at once, home showed the last app until the new one came. Android
  // starts an app's window in seconds, and the app uncovered meanwhile took
  // the keyboard the Android window then never got (seen on the FP4).
  const LAUNCH_WAIT_MS = 2500;
  const ANDROID_LAUNCH_WAIT_MS = 15000;
  const waitForLaunch = (waitMs = LAUNCH_WAIT_MS) => {
    const { launch } = layers;
    timers.after(waitMs, () => {
      layers = L.waitedOut(layers, launch);
    });
  };
  /** Runs app module `app` at `fragment`: in the window it has open, if any. */
  const runAt = (app: string, fragment: string) => {
    const windows = openWindows();
    const open = windows.find(({ key }) => key === openWindowOf(windows, `app:${app}`));
    if (open?.url !== undefined) {
      if (layout.goTo(open.key, `${open.url.replace(/#.*/u, "")}#${fragment}`)) {
        layers = L.appShown(L.ranAt(layers));
        layout.show(open.key);
        return;
      }
      // Asleep since the last session: it has no page to send, and the new window takes its place.
      layout.closeWindow(open.key);
    }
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
  const pushDrawer = (pull: L.Swipe) => {
    layers = L.drawerFollowed(layers, pull, -DRAWER_PULL, "touch");
  };
  const searchApps = () => {
    openDrawer();
    void drawer?.search();
  };

  const run = (item: Item) => {
    if (item.key !== "web") {
      launches = used(launches, item.key);
      localStorage.setItem(LAUNCHES, JSON.stringify(launches));
      recent = ranRecently(recent, item.key);
      localStorage.setItem(RECENT, JSON.stringify(recent));
    }
    const open = openWindowOf(openWindows(), item.key);
    if (open === undefined) {
      layers = L.ran(layers);
      waitForLaunch(isAndroid(item.key) ? ANDROID_LAUNCH_WAIT_MS : LAUNCH_WAIT_MS);
    } else {
      layers = L.appShown(L.ran(layers));
      // An Android app too: the keyboard entering its window raises its task. To run
      // it again would raise the task seconds later, over whatever shows by then.
      layout.show(open);
      return;
    }
    Promise.resolve(item.run()).catch(failed("[phone] run", item.label));
  };

  // The one place the keys move as the layers change: the shell takes them
  // while anything of its own shows over the apps, and the app gets them back
  // when nothing does. No transition moves them itself. The effect also runs
  // on renders that change neither: see keysMove.
  let keysBefore: HomeKeys = { count: 0, to: "app" };
  $effect(() => {
    const now = { count: layout.listing().length, to: L.keysOf(layers) };
    const moves = keysMove(
      keysBefore,
      now,
      untrack(() => layers.restoring),
    );
    keysBefore = now;
    untrack(() => {
      if (moves === "shell") {
        domicile.windows.focusShell();
      } else if (moves === "app") {
        layout.refocus();
      }
    });
  });

  // A native window with the keyboard, such as an Android app, tells the
  // keyboard of no field: the nav bar's keyboard key shows it by hand.
  const nativeFocus = watch(domicile.windows, "focuschange", () => domicile.windows.focused);

  $effect(() => {
    const report = { windows: layout.listing().length, focus: nativeFocus.current, shown: layout.shownWindow() };
    layers = L.reported(
      untrack(() => layers),
      report,
    );
  });
  // How long the windows a login restores take to arrive: they come in the first second.
  const RESTORE_MS = 1500;
  // Home shows over the restored windows; a window after this is one the user opened.
  timers.after(RESTORE_MS, () => (layers = L.restored(layers)));

  // The notification center's height, for a finger's pixels.
  const SHADE_PULL = 400;
  const openShade = () => {
    layers = L.shadeShown(layers);
  };
  const closeShade = () => {
    layers = L.shadeShut(layers);
  };
  const pushShade = (swipe: L.Swipe) => {
    layers = L.shadeFollowed(layers, swipe, SHADE_PULL, "touch");
  };

  let keyboard = $state<ReturnType<typeof ScreenKeyboard>>();
  // What the next Back closes, so its key can say so.
  const backCloses = $derived(backButton.covers > 0 ? "popup" : L.backed(layers, keyboardHeight > 0)[0]);
  const back = () => {
    // A popup, such as a quick-settings panel, closes before the shade under it.
    if (backButton.uncover()) {
      return;
    }
    const [closed, after] = L.backed(layers, keyboardHeight > 0);
    layers = after;
    if (closed === "keyboard") {
      keyboard?.hide();
    } else if (closed === "app") {
      // A window that keeps no history of its own, such as an Android app,
      // gets the Back key; one at the start of its history leaves for Home.
      const went = backButton.go();
      if (went === undefined) {
        domicile.keyboard
          .tapOnScreen("XF86Back")
          .then((result) => result.match({ Ok: () => undefined, Err: failed("[phone] back") }))
          .catch(failed("[phone] back"));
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
  // call stops ringing. While locked, Phone waits behind the lock screen and
  // the lock screen shows the call. The calls are watched apart from the
  // texts, which a locked desk does not read.
  let calling = $state(false);
  let calls = $state.raw<readonly Call[]>([]);
  const callSound = callAudio(domicile, soundServer(domicile), localStorage, () => calls);
  const ended = callLog(domicile, localStorage, () => layout.listing().some(({ title }) => title === "Phone"));
  const answerOverLock = (call: Call) =>
    void accept(domicile.dbus, call).then((done) => done.match({ Ok: () => undefined, Err: failed("[phone] answer") }));
  const resumeOverLock = () =>
    void holdAndAccept(domicile.dbus).then((done) =>
      done.match({ Ok: () => undefined, Err: failed("[phone] resume") }),
    );
  const muteOverLock = (call: Call, muted: boolean) =>
    void muteImsCall(domicile.dbus, call, muted).then((done) =>
      done.match({ Ok: () => undefined, Err: failed("[phone] mute") }),
    );
  const stopRecordingOverLock = (call: Call) =>
    void recordImsCall(domicile.dbus, call, false).then((done) =>
      done.match({ Ok: () => undefined, Err: failed("[phone] stop recording") }),
    );
  const endOverLock = (call: Call) => {
    ended.hungUp(call);
    void hangup(domicile.dbus, call).then((done) =>
      done.match({ Ok: () => undefined, Err: failed("[phone] hang up") }),
    );
  };
  let ringer = $state.raw(R.initialRinger);
  payOwed(
    () => ringer,
    (paid) => (ringer = paid),
    (owed) => {
      for (const each of owed) {
        if (each.kind === "end") {
          endFeedback(domicile.dbus, each.id);
        } else {
          // Timeout 0: the event repeats until its end.
          void triggerFeedback(domicile.dbus, "org.domicile.Phone", "phone-incoming-call", 0).then((id) => {
            ringer = R.started(ringer, each.token, id);
          });
        }
      }
    },
  );
  const showPhone = () => {
    const open = layout.listing().find(({ title }) => title === "Phone");
    if (open !== undefined) {
      showApp(open.key);
    } else {
      apps.runAt("domicile-phone.desktop", "");
    }
  };
  // A network that asks for a sign-in: a notification says so, and a press on
  // it opens the page, which goes away once the internet answers.
  let portal = $state.raw<{ url: string; network: string }>();
  const portalNotice = notice(domicile.dbus);
  const portals = followPortals({
    watch: acrossLocks(domicile.session, (on) => watchNetwork(domicile, on)),
    check: () => checkPortal(domicile),
    show: (url, network = "the network") => {
      portal = url === undefined ? undefined : { url, network };
      if (portal === undefined) {
        portalNotice.close();
        layers = L.signInShut(layers);
      } else {
        portalNotice.post({
          app: "Network",
          icon: "network-wireless",
          summary: `Sign in to ${network}`,
          body: "It has no internet before that.",
        });
      }
    },
    // A sign-in that nobody does costs a check a minute, not one every 3 s.
    recheck: () => (showingSignIn ? 3000 : 60_000),
    report: (error) => console.warn("[phone] no answer checking for a captive portal:", error.message),
  });
  $effect(() => () => portals.stop());
  let modem = $state.raw<Modem>();
  // A text that comes in is a notification from Messages; a press on it
  // opens the conversation. The texts there at start are not new.
  let textsSeen: Set<string> | undefined;
  const textedBy = new Map<number, string>();
  // The conversation on the screen, by numberKey: its texts need no notification.
  const reading = $derived.by(() => {
    if (showingHome || showingRecents || shade.pull > 0 || layers.drawer.pull > 0 || power.slept) return undefined;
    const shown = layout.shownWindow();
    const page = openWindows().find(({ key, app }) => key === shown && app === "domicile-messages");
    const number = page?.url === undefined ? undefined : talkingTo(page.url);
    return number === undefined ? undefined : numberKey(number);
  });
  const dismissRead = (key: string) => {
    const read = [...textedBy].filter(([, number]) => numberKey(number) === key).map(([id]) => id);
    if (read.length > 0) {
      domicile.notifications.dismiss(read);
      for (const id of read) textedBy.delete(id);
    }
  };
  $effect(() => {
    if (reading !== undefined) dismissRead(reading);
  });
  const notifyText = async (text: Sms) => {
    const known = await loadContacts(domicile.files).catch((error: unknown) => {
      failed("[phone] could not load contacts")(error);
      return [];
    });
    if (!buzzed.delete(text.path)) void buzzText();
    if (reading === numberKey(text.number)) return;
    const id = await notify(domicile.dbus, {
      app: "Messages",
      icon: "sm.puri.Chatty",
      summary: senderOf(text.number, known),
      body: text.text,
    });
    if (id !== undefined) {
      textedBy.set(id, text.number);
      // Its conversation opened while the notification was on its way.
      if (reading === numberKey(text.number)) dismissRead(reading);
    }
  };
  const buzzText = () => triggerFeedback(domicile.dbus, "org.domicile.Phone", "message-new-instant", -1);
  // The texts that buzzed as they came, on the locked phone.
  const buzzed = new Set<string>();
  // A text that comes in while locked: the desk refuses a notification then,
  // so the lock screen shows this list until the unlock posts them. Reading
  // one takes a rule of the machine's owner; without it only the app shows.
  let lockedTexts = $state.raw<readonly Arrived[]>([]);
  const heardText = async (path: string) => {
    if (domicile.session.locked !== true) return;
    if (!lockedTexts.some(({ key }) => key === path)) {
      lockedTexts = withText(lockedTexts, { key: path, app: "Messages", time: Date.now() });
      void buzzText().then((id) => {
        if (id !== undefined) buzzed.add(path);
      });
    }
    if (!showsTitle(modeOf(lockChoice, "Messages"))) return;
    const read = (await readText(domicile.dbus, path)).match({
      Ok: (text) => (isReceived(text) ? text : undefined),
      Err: () => undefined,
    });
    if (read !== undefined && lockedTexts.some(({ key }) => key === path)) {
      lockedTexts = withText(lockedTexts, {
        key: path,
        app: "Messages",
        title: senderOf(read.number, contacts),
        text: read.text,
        time: Date.now(),
      });
    }
  };
  $effect(() => hearTexts(domicile.dbus, (path) => void heardText(path).catch(failed("[phone] a text while locked"))));
  const lockChoice = $derived({
    mode: optionValues.lockNotifications,
    apps: appModes(optionValues.lockNotificationApps),
  });
  // What came once the screen was dark counts too: nobody saw it.
  let darkSince: number | undefined;
  $effect(() => {
    darkSince = power.slept ? unseenFrom(domicile.notifications.list, Date.now()) : undefined;
  });
  let lockedSince = $state<number>();
  $effect(() => {
    const changed = () => {
      if (domicile.session.locked === true) {
        lockedSince ??= darkSince ?? unseenFrom(domicile.notifications.list, Date.now());
      } else {
        lockedSince = undefined;
        lockedTexts = [];
      }
    };
    untrack(changed);
    return domicile.session.on("lockchange", changed);
  });
  const listedIcon = (app: string) => apps.listed.find(({ name }) => name === app)?.icon;
  // A cable in or out vibrates (croshome#54), at feedbackd's profile and strength.
  const plugd = useRetained(plugdPower);
  let plugRead: PowerDetails | undefined;
  $effect(() => {
    const read = plugd.current;
    if (read === undefined) {
      return;
    }
    const event = plugEvent(plugRead, read);
    plugRead = read;
    if (event !== undefined) {
      void triggerFeedback(domicile.dbus, "org.domicile.Phone", event, -1);
    }
  });
  const pressedNotification = (notification: Notification) => {
    const number = textedBy.get(notification.id);
    if (number !== undefined) {
      textNumber(number);
    } else if (reachNotice.is(notification.id)) {
      showPhone();
    } else if (portalNotice.is(notification.id)) {
      layers = L.signInShown(layers);
      portals.again();
    }
  };
  const IMS_REGISTERED = "phone.imsRegistered";
  const moment = (): Reach.Moment => ({ time: Date.now(), tick: performance.now() });
  let reach = $state.raw(Reach.readReach(localStorage.getItem(IMS_REGISTERED)));
  const setReach = (change: (reach: Reach.Reach, at: Reach.Moment) => Reach.Reach) => {
    // Untracked: a watch tells its last value within the effect that starts it.
    const before = untrack(() => reach);
    const next = change(before, moment());
    if (next.registeredAt !== undefined && next.registeredAt !== before.registeredAt) {
      localStorage.setItem(IMS_REGISTERED, String(next.registeredAt));
    }
    reach = next;
  };
  $effect(() =>
    hearIms(domicile.dbus, (news) => {
      if (news === "registered") {
        setReach(Reach.reached);
      } else if (news === "gone") {
        setReach(Reach.lost);
      }
      // Dropped with the network too: the modem watch tells which, once unlocked.
    }),
  );
  const modemWatch = provideModemWatch(domicile);
  $effect(() =>
    modemWatch((read) =>
      read.match({
        Ok: ({ modem: now, texts, ims }) => {
          modem = now;
          setReach(ims ? Reach.reached : now !== undefined && isRegistered(now) ? Reach.lost : Reach.offNetwork);
          if (textsSeen === undefined) {
            textsSeen = new Set(texts.map(textKey));
          } else {
            for (const text of newTexts(textsSeen, texts)) {
              textsSeen.add(textKey(text));
              void notifyText(text);
            }
          }
        },
        Err: () => undefined,
      }),
    ),
  );
  $effect(() =>
    watchCalls(domicile.dbus, (read) =>
      read.match({
        Ok: (now) => {
          calls = now;
          ended.read(now);
          if (calling && !inCall(now)) {
            power = P.callEnded(power, performance.now());
          }
          calling = inCall(now);
          const rung = ringingIn(now);
          if (newRing(ringing, rung)) {
            wake();
            layers = L.rang(layers);
            layout.refocus();
            showPhone();
            if (calling) {
              // Beside the call that is on: one buzz, and no ringtone at the ear.
              void triggerFeedback(domicile.dbus, "org.domicile.Phone", "phone-incoming-call", -1, "quiet");
            }
          }
          // One that waited rings once the other call is over.
          ringer = rung.size > 0 && !calling ? R.rang(ringer) : R.hushed(ringer);
          ringing = rung;
        },
        Err: () => undefined,
      }),
    ),
  );

  // Holding Home opens the browser extensions, as a phone's Home held opens
  // its assistant.
  const HOLD_MS = 500;
  const homeHold = timers.slot();
  let heldHome = false;
  const homeDown = () => {
    heldHome = false;
    homeHold.start(HOLD_MS, () => {
      heldHome = true;
      layers = L.extensionsShown(layers);
      keyboard?.hide();
    });
  };
  const homeUp = () => homeHold.cancel();
  const recents = () => {
    layers = L.recentsToggled(layers);
    keyboard?.hide();
  };
  const showApp = (key: string) => {
    layers = L.appShown(layers);
    void layout.show(key);
  };
  const closeAll = () => {
    for (const { key } of layout.listing()) {
      layout.closeWindow(key);
    }
    layers = L.allClosed(layers);
  };

  const commands = commandsOf({
    home,
    back,
    recents,
    drawer: (open) => (open ? openDrawer() : closeDrawer()),
    shade: (open) => (open ? openShade() : closeShade()),
    keypad: (open) => (open ? openT9() : (layers = L.keypadShut(layers))),
    extensions: (open) => {
      layers = open ? L.extensionsShown(layers) : L.extensionsShut(layers);
    },
    power: () => powerKey(),
    record: () => COMBO_RUNS.record(),
    closeAll,
    focus: (side) => layout.move(side),
    state: () => ({
      ...L.viewOf(layers),
      shade: layers.shade.pull,
      shadeHolder: layers.shade.holder,
      drawer: layers.drawer.pull,
      drawerHolder: layers.drawer.holder,
      covers: backButton.covers,
      back: backCloses,
      windows: layout.listing().map(({ key }) => key),
      focused: domicile.windows.focused,
      slept: power.slept,
      recordings: recordingsOf(capturing.current ?? []).length,
    }),
  });
  const served = { ...commands, trace: traceCommand(frameTrace, domicile.files) };
  $effect(() => serveCommands(domicile.shell, served));

  // A finger in from an edge: the sides step between apps, the top pulls the
  // notification center down with it, and the bottom pulls the apps up.
  const EDGES: Record<GestureEdge, () => void> = {
    left: () => layout.move("left"),
    right: () => layout.move("right"),
    bottom: () => undefined,
    top: () => undefined,
  };
  const pullWith = (gesture: Gesture) => {
    layers = L.shadeFollowed(layers, gesture, SHADE_PULL, "edge");
  };
  const drawerWith = (by: L.Holder) => (gesture: L.Swipe) => {
    if (gesture.phase === "begin") {
      reloadApps();
    }
    layers = L.drawerFollowed(layers, gesture, -DRAWER_PULL, by);
  };
  // Locked, the lock screen covers everything: the sheets settle, and an
  // edge pull opens nothing under it.
  $effect(() => {
    const settle = () => {
      if (domicile.session.locked === true) {
        layers = L.locked(layers);
      }
    };
    untrack(settle);
    return domicile.session.on("lockchange", settle);
  });
  $effect(() =>
    grabGestures(
      domicile.gestures,
      Object.keys(EDGES).map((edge) => `edge:${edge}`),
      (gesture: Gesture) => {
        if (gesture.kind !== "edge" || gesture.edge === undefined || locked.current === true) {
          return;
        }
        if (gesture.edge === "top") {
          pullWith(gesture);
        } else if (gesture.edge === "bottom") {
          drawerWith("edge")(gesture);
        } else if (gesture.phase === "end" && !gesture.canceled) {
          EDGES[gesture.edge]();
        }
      },
    ),
  );

  // The side keys. The shade's own Volume item mounts only while it shows,
  // so the keys go to one that always does.
  let volumeKeys = $state<ReturnType<typeof Volume>>();
  let touchpad = $state<ReturnType<typeof Touchpad>>();
  const SIDE_KEYS: Readonly<Record<string, SideKey>> = {
    XF86AudioRaiseVolume: "up",
    XF86AudioLowerVolume: "down",
    XF86PowerOff: "power",
  };
  const logged = <T extends NonNullable<unknown>>(what: string, done: Promise<Result<T, SystemError>>) =>
    done
      .then((result) => result.match({ Ok: () => undefined, Err: failed(`[phone] ${what}`) }))
      .catch(failed(`[phone] ${what}`));
  const COMBO_RUNS: Readonly<Record<ComboAction, () => void>> = {
    none: () => undefined,
    screenshot: () => void logged("screenshot", domicile.capture.screenshot()),
    record: () => {
      const does = chordRecord(domicile.portals.capturing ?? []);
      if (does === "start") {
        void logged("recording", domicile.capture.screenRecord());
      } else {
        does.stop.forEach((id) => domicile.portals.stopCapturing(id));
      }
    },
    mute: () => volumeKeys?.mute(),
    keypad: () => {
      home();
      openT9();
    },
    recents: () => recents(),
    explode: () => {
      if (!reducedMotion()) screenBox?.animate(EXPLODE_FRAMES, EXPLODE_MS);
    },
    lock: () => void domicile.session.lock(),
    flashlight: () => torch.toggle(),
  };
  // An app opened on a dark screen lights it, as Android's camera gesture does.
  const openApp = (id: string) => {
    if (!P.lit(power, performance.now())) powerKey();
    if (!apps.launch(id)) console.error(`[phone] no app ${id} to open`);
  };
  // The screen bursts into shards and falls back together, over home or an
  // app alike. The phone has no motion sensor in Linux yet, so a chord
  // stands in for a shake.
  let screenBox = $state<HTMLElement>();
  $effect(() => {
    void domicile.effects
      .register(EXPLODE, explode)
      .then((registered) => registered.match({ Ok: () => undefined, Err: failed("[phone] explode effect:") }));
  });
  const sideEffect = (keys: ReturnType<typeof sideKeys>) => (effect: SideEffect) => {
    if (effect.kind === "wait") {
      timers.after(effect.ms, () => keys.expire(effect.press).forEach(sideEffect(keys)));
    } else if (effect.kind === "volume") {
      volumeKeys?.[effect.key]();
    } else if (effect.kind === "power") {
      powerKey();
    } else if (effect.kind === "long") {
      longPowerKey();
    } else {
      const does = comboDoes(combos[effect.combo]);
      if ("app" in does) {
        openApp(does.app);
      } else if (does.action === "none") {
        effect.otherwise.forEach(sideEffect(keys));
      } else {
        COMBO_RUNS[does.action]();
      }
    }
  };
  $effect(() => {
    const keys = sideKeys();
    const ungrab = grabChords(
      domicile.keyboard,
      Object.keys(SIDE_KEYS).map((chord) => ({ chord, whileInhibited: true })),
      (chord) => {
        const key = SIDE_KEYS[chord];
        if (key !== undefined) keys.press(key, performance.now()).forEach(sideEffect(keys));
      },
    );
    const unrelease = domicile.keyboard.on("shortcutrelease", ({ chord }) => {
      if (SIDE_KEYS[chord] === "power") keys.release().forEach(sideEffect(keys));
    });
    return () => {
      unrelease();
      ungrab();
    };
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
    return on(window, "keydown", onKey, { capture: true });
  });

  const clock = minutes();
  const unreachable = $derived.by(() => {
    void clock.current;
    return Reach.unreachable(reach, moment());
  });
  const reachNotice = notice(domicile.dbus);
  let reachTold = false;
  $effect(() => {
    // The desk refuses a notification while locked, and the closing of one.
    if (lockedSince !== undefined || unreachable === reachTold) return;
    reachTold = unreachable;
    if (unreachable) {
      reachNotice.post({ ...Reach.UNREACHABLE, icon: "call-stop" });
    } else {
      reachNotice.close();
    }
  });

  // The app in front while someone uses the phone, credited when it changes
  // and each minute, so a shell that stops loses a minute at most.
  const SCREEN_TIME = "phone.screenTime";
  let screenTime = $state.raw(readScreenTime(localStorage.getItem(SCREEN_TIME)));
  const keepScreenTime = (time: ScreenTime) => {
    screenTime = time;
    localStorage.setItem(SCREEN_TIME, JSON.stringify(time));
  };
  const inFront = $derived(P.inUse(power) ? shownApp : undefined);
  $effect(() => {
    const app = inFront;
    void clock.current;
    if (app === undefined) return;
    const since = Date.now();
    return () =>
      keepScreenTime(
        kept(
          credited(
            untrack(() => screenTime),
            app,
            since,
            Date.now(),
          ),
          new Date(),
        ),
      );
  });
  const listed = watch(domicile.notifications, "change", () => domicile.notifications.list);
  // Do not disturb: the desktop's notification pause, until resumed, and
  // feedbackd silent with it. A reloaded shell keeps it.
  const PAUSED = "notifications.paused";
  let quiet = $state(readPause(localStorage.getItem(PAUSED)) !== undefined);
  const toggleQuiet = () => {
    quiet = !quiet;
    if (quiet) {
      localStorage.setItem(PAUSED, writePause({ until: undefined }));
    } else {
      localStorage.removeItem(PAUSED);
    }
    setFeedbackProfile(domicile.dbus, quiet ? "silent" : "full");
  };
  const quickTiles: readonly QuickTile[] = $derived([
    { key: "wifi", caption: "Wi-Fi", body: networkTile },
    { key: "mobile", caption: "Mobile", body: mobileTile },
    { key: "bluetooth", caption: "Bluetooth", body: bluetoothTile },
    { key: "sound", caption: "Sound", wide: true, body: soundTile },
    ...(torch.present ? [{ key: "torch", caption: "Torch", body: torchTile }] : []),
    { key: "do-not-disturb", caption: "Do not disturb", body: doNotDisturbTile },
    ...(rotation.present ? [{ key: "auto-rotate", caption: "Auto-rotate", body: autoRotateTile }] : []),
    { key: "zoom", caption: "Zoom mode", body: zoomTile },
    { key: "stay-awake", caption: "Stay awake", body: stayAwakeTile },
    { key: "record", caption: "Record", body: recordTile },
    { key: "battery", caption: "Battery", wide: true, body: batteryTile },
    { key: "power-bank", caption: "USB-C power", body: powerBankTile },
    { key: "touchpad", caption: "Touchpad", body: touchpadModesTile },
    { key: "power", caption: "Power", body: powerTile },
  ]);
  // Heads-up toasts while the shade is shut: opening it, or the lock, takes them down.
  let heads = $state.raw(initialHeads);
  $effect(() => {
    const showing = shade.pull === 0 && locked.current !== true;
    const report = {
      list: listed.current,
      toasting: showing,
      down: !showing,
      paused: quiet,
      isPrivate: (id: string) => (domicile.browser.windows ?? []).some((each) => each.id === id && each.isPrivate),
    };
    heads = heardHeads(
      untrack(() => heads),
      report,
    );
  });
  $effect(() => {
    const names = (listed.current ?? []).map(({ appName }) => appName);
    untrack(() => {
      const known = withNotifiers(notifiers, names);
      if (known !== notifiers) {
        notifiers = known;
        localStorage.setItem(NOTIFIERS, JSON.stringify(known));
      }
    });
  });
  // Tells nothing private, so no choice of what a locked phone shows hides it.
  const reachCards = $derived<LockCard[]>(
    unreachable && reach.downSince !== undefined
      ? [
          {
            key: "unreachable",
            app: Reach.UNREACHABLE.app,
            title: Reach.UNREACHABLE.summary,
            text: Reach.UNREACHABLE.body,
            time: reach.downSince.time,
            count: 1,
          },
        ]
      : [],
  );
  const lockNews = $derived(
    lockedSince === undefined
      ? []
      : reachCards.concat(
          lockCards(
            [
              ...lockedTexts,
              ...(heads.before ?? []).map((each): Arrived => ({
                key: keyOf(each),
                app: each.appName,
                title: each.summary,
                text: each.body,
                time: each.time,
                secret: heads.fromPrivate.has(each.id),
              })),
            ],
            lockedSince,
            lockChoice,
          ),
        ),
  );
  const TOASTS = 3;
  const toasting = $derived(upOf(heads, TOASTS));
  const pressedToast = (notification: Notification, action: string) => {
    if (action !== DEFAULT_NOTIFICATION_ACTION) {
      return;
    }
    if (notification.browserWindow !== undefined) {
      showApp(`browser:${notification.browserWindow}`);
    } else {
      pressedNotification(notification);
    }
  };
  // A recording or a shared screen, which the desktop's bar stops from its
  // Capturing item: the phone has no bar, so the status bar does.
  const capturing = watch(domicile.portals, "change", () => appCaptures(domicile.portals));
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
        : app === "media"
          ? mediaIcon()
          : // An app module's window carries domicile's own app ID, and its
            // mark; its title names the app.
            ((title === undefined ? undefined : apps.iconNamed(title)) ?? apps.appIcon(app));
</script>

<Root touch />

<div class={["phone", notchAt && `notch-${notchAt}`]} style:--notch-inset="{notchInset}px" bind:this={screenBox}>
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
      <!-- First after the clock: a full bar cuts what is last on this side, and the other side is full on a phone
           with Bluetooth, Wi-Fi and 5G. -->
      <Camera /><Microphone />
      {#each capturing.current ?? [] as session (session.id)}
        <!-- Inside the status bar's button, so not a button itself; a tap stops the capture. -->
        <!-- svelte-ignore a11y_click_events_have_key_events (nested in the status bar's button: a finger stops it, no keyboard can) -->
        <span
          class="capturing"
          role="button"
          tabindex="-1"
          aria-label="Stop {captureName(session)}"
          onclick={(event) => {
            event.stopPropagation();
            domicile.portals.stopCapturing(session.id);
          }}
        >
          ■ Stop
        </span>
      {/each}
      {#if unread > 0}<span class="unread" role="img" aria-label="{unread} notifications">{mdBell} {unread}</span>{/if}
    </span>
    <span class="side icons">
      <StatusIcons {unreachable} recording={calls.some((call) => call.recording === true)} /><Battery warn />
    </span>
  </button>

  <div class="toasts" style:top="{statusHeight + 8}px">
    <Toasts
      shown={toasting}
      fromPrivate={heads.fromPrivate}
      onhide={(key) => (heads = headHidden(heads, key))}
      onpress={pressedToast}
    />
  </div>

  <div class="windows">
    <!-- Home and Recents are opaque: an app under them would keep its camera. -->
    <Single screens={places} covered={showingHome || showingRecents}>
      {#snippet drawOwn(window, hooks)}
        {#if window.kind === "files"}
          <Files start={window.start} touch {...hooks} />
        {:else if window.kind === "media"}
          <Media {...hooks} />
        {:else if window.kind === "settings"}
          <Settings
            pages={settings.pages}
            entries={settings.entries}
            active={hooks.active}
            ontitle={hooks.ontitle}
            panels={{
              sound: { title: "Sound", body: mixerPanel },
              screenTime: { title: "Each app", body: screenTimePanel },
            }}
          />
        {/if}
      {/snippet}
    </Single>
  </div>

  {#if showingRecents}
    <Recents
      cards={layout.recent()}
      recent={recentClosed}
      {iconOf}
      preview={stillOf}
      top={statusHeight}
      bottom={NAV_HEIGHT}
      onshow={showApp}
      onclose={(key) => layout.closeWindow(key)}
      oncloseall={closeAll}
      onrun={run}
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
      onswipe={drawerWith("touch")}
      wallpaper={wallpaperPicture.url}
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
    dragging={drawerSheet.holder !== undefined}
    apps={allApps}
    {frequent}
    {web}
    bottom={NAV_HEIGHT + keyboardHeight}
    onrun={run}
    onclose={closeDrawer}
    onswipe={pushDrawer}
  />

  <div class="bottom">
    {#if showingBar && pageBar.controls !== undefined}
      <div class="page-bar" bind:clientHeight={barHeight}>{@render pageBar.controls()}</div>
    {/if}
    <!-- The keyboard's room: it draws in its own layer, below. -->
    <div style:height="{keyboardHeight}px"></div>
    <!-- Presses take no focus, so a field keeps its keyboard. -->
    <nav class="nav" data-order={navOrder} style:height="{NAV_HEIGHT}px">
      <button
        class="back"
        aria-label={backCloses === "keyboard" ? "Back: hide the keyboard" : "Back"}
        onpointerdown={(event) => event.preventDefault()}
        onclick={back}
      >
        {backCloses === "keyboard" ? "▽" : "◁"}
      </button>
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
      <button class="recents" aria-label="Recents" onpointerdown={(event) => event.preventDefault()} onclick={recents}>
        ▢
      </button>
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
      }}
    />
  {/if}

  {#if showingSignIn && portal !== undefined}
    <SignIn
      url={portal.url}
      network={portal.network}
      top={statusHeight}
      bottom={NAV_HEIGHT + keyboardHeight}
      onclose={() => {
        layers = L.signInShut(layers);
      }}
    />
  {/if}

  <Shade
    pull={shade.pull}
    dragging={shade.holder !== undefined}
    onclose={closeShade}
    onswipe={pushShade}
    onshow={(id) => showApp(`browser:${id}`)}
    onpress={pressedNotification}
    recordings={recordingsOf(capturing.current ?? [])}
    tiles={quickTiles}
  >
    {#snippet rows()}
      <Brightness />
      <DisplaySize {scale} onchange={rescale} />
    {/snippet}
  </Shade>
  <PowerSheet bind:open={powerSheet} onchosen={closeShade} />
  <SimPin bind:this={simPin} ontap={() => tapFeedback(domicile.dbus, "org.domicile.Lock")} />

  <div class="volume-keys" style:--volume-level-bottom="{NAV_HEIGHT + keyboardHeight + 16}px">
    <Volume bare call={calling} bind:this={volumeKeys} />
  </div>

  <!-- An app's portal dialogs: file choosers, screenshots, access questions. -->
  <Portals icon={apps.appIcon} wholeScreenshots />

  <Touchpad bind:this={touchpad} />
  {#if stages.dimmed && P.inUse(power)}
    <!-- Takes no touch: the touch that ends the dim reaches what is under it, as on Android. -->
    <div class="dim"></div>
  {/if}

  {#snippet lockNotices()}
    <!-- Gone while the screen is dark, so a text that was opened is shut on the next wake. -->
    {#if !power.slept}<LockNotices cards={lockNews} iconOf={listedIcon} />{/if}
  {/snippet}
  <Lock
    {pinPad}
    {pinLength}
    ontap={() => tapFeedback(domicile.dbus, "org.domicile.Lock")}
    news={lockNews.length > 0 ? lockNotices : undefined}
  >
    <LockBattery />
    <LockCall
      {calls}
      {contacts}
      {answerLocked}
      speaker={callSound.speaker}
      muted={callSound.muted}
      onanswer={answerOverLock}
      onend={endOverLock}
      onspeaker={callSound.toggleSpeaker}
      onmute={muteOverLock}
      onstoprecording={stopRecordingOverLock}
      onresume={resumeOverLock}
    />
    <!-- At the bottom, out of the column: what plays must not move the PIN pad under the thumb. -->
    {#if shownOverLock(calls) === undefined}<div class="lock-media"><LockMedia /></div>{/if}
    <!-- Here too: the lock takes the touches of all that is outside it. -->
    {@render dark()}
  </Lock>
  {@render dark()}

  <!-- The on-screen keyboard is drawn over everything: no window, popup,
       suggestion list, shade, dialog or toast may cover the keys being typed
       on. Keep it the last layer and the highest. While locked it hides:
       the lock makes the rest of the page inert, so only its PIN pad takes taps. -->
  <div class="input" style:bottom="{NAV_HEIGHT}px">
    <ScreenKeyboard
      bind:this={keyboard}
      onheight={(height, field) => {
        keyboardHeight = height;
        keyboardForField = field;
      }}
      language={keyboardLanguage}
      longPress={keyboardLongPress}
      suppressed={locked.current === true}
      keysOnly={typingKeys && nativeFocus.current !== undefined && !showingHome}
      returnAsNewline={isAndroidWindow(shownApp)}
      complete={completeWord}
      onword={learnWord}
      forgetting={learnWords ? forgetWord : undefined}
      deleteWords={keyboardTweaks.deleteWords}
      markReplacesSpace={keyboardTweaks.markAfterPick}
    />
  </div>

  <!-- A debug view, so it alone draws over the keyboard; it takes no input. -->
  {#if showTouches}
    <Touches />
  {/if}
</div>

{#snippet dark()}
  <!-- The last picture of a screen that goes off is the first one of it lit again: black.
       At an ear a touch lights it until the shell turns it off again: nothing to press, meanwhile. -->
  {#if power.slept}<div class="dark"></div>{/if}
{/snippet}
{#snippet networkTile()}<Network />{/snippet}
{#snippet mobileTile()}<Mobile
    onsim={() => simPin?.show()}
    roams={dataSettings?.profile?.values.roaming ?? true}
  />{/snippet}
{#snippet bluetoothTile()}<Bluetooth />{/snippet}
{#snippet soundTile()}<Volume />{/snippet}
{#snippet mixerPanel()}<MixerPanel />{/snippet}
{#snippet screenTimePanel()}
  <ScreenTimePanel
    time={screenTime}
    today={clock.current}
    nameOf={(app) => (app === "" ? "Windows with no app id" : (itemOfApp(allApps, app)?.label ?? app))}
  />
{/snippet}
{#snippet torchTile()}<Flashlight {torch} />{/snippet}
{#snippet doNotDisturbTile()}<DoNotDisturb on={quiet} ontoggle={toggleQuiet} />{/snippet}
{#snippet autoRotateTile()}<QuickToggle
    on={rotation.on}
    label="Rotate the screen with the phone"
    icon={rotation.on ? mdScreenRotation : mdScreenRotationLock}
    ontoggle={rotation.toggle}
  />{/snippet}
{#snippet zoomTile()}<QuickToggle
    on={zoom}
    label="Zoom apps with two fingers"
    icon={mdMagnifyPlusOutline}
    ontoggle={toggleZoom}
  />{/snippet}
{#snippet stayAwakeTile()}<Idle />{/snippet}
{#snippet recordTile()}<QuickToggle
    on={recordingsOf(capturing.current ?? []).length > 0}
    label="Record the screen"
    icon={mdRecordRec}
    ontoggle={() => {
      closeShade();
      COMBO_RUNS.record();
    }}
  />{/snippet}
{#snippet batteryTile()}<Battery />{/snippet}
{#snippet powerBankTile()}<PowerBank />{/snippet}
{#snippet touchpadModesTile()}<TouchpadTile
    onchosen={closeShade}
    onstart={(mode) => void touchpad?.start(mode)}
  />{/snippet}
{#snippet powerTile()}<Power open={powerSheet} ontoggle={() => (powerSheet = !powerSheet)} />{/snippet}

<style>
  .dim {
    position: absolute;
    inset: 0;
    z-index: var(--layer-dim);
    background: black;
    opacity: 0.6;
    pointer-events: none;
    /* Fades in; unmounting ends it at once. A transition, so less motion skips it. */
    transition: opacity 3s ease-in;
  }

  @starting-style {
    .dim {
      opacity: 0;
    }
  }

  .dark {
    position: fixed;
    inset: 0;
    z-index: var(--layer-dark);
    background: black;
  }

  .lock-media {
    position: absolute;
    inset-inline: 0;
    bottom: 24px;
    display: flex;
    justify-content: center;
  }

  .phone {
    position: relative;
    box-sizing: border-box;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    user-select: none;
    background: var(--ui-global-normal-background);
    container-type: size;
    contain: layout;
  }

  /* A border, so the layers inside, the fixed ones too, start clear of the notch. */
  .notch-left {
    border-left: var(--notch-inset) solid var(--ui-global-dark-background);
  }

  .notch-right {
    border-right: var(--notch-inset) solid var(--ui-global-dark-background);
  }

  /* Over home, the drawer and the apps; under the shade and the sheets. */
  .toasts {
    position: absolute;
    inset-inline: 8px;
    z-index: var(--layer-toast);
    filter: drop-shadow(var(--ui-shadow-drop));
  }

  .status {
    position: absolute;
    inset: 0 0 auto;
    z-index: var(--layer-bar);
    display: flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: var(--ui-global-dark-background);
    color: var(--ui-global-normal-foreground);
    font: inherit;
    font-size: var(--ui-text-small);
  }

  /* Each side stays clear of the camera notch at the top's centre: the
     bar's middle minus half the notch and a margin (--notch-clear). */
  /* The whole bar's height and wide padding: a near miss on the bar opens
     the notification center, which lists the recording with Stop too. */
  .capturing {
    align-self: stretch;
    display: inline-flex;
    align-items: center;
    padding: 0 12px;
    border-radius: 10px;
    background: var(--ui-status-error);
    color: var(--ui-status-error-on);
    font-size: var(--ui-text-small);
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
    z-index: var(--layer-bar);
  }

  .input {
    position: absolute;
    inset-inline: 0;
    z-index: var(--layer-input);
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
    font-size: var(--ui-icon);
  }

  /* One markup for both orders: Home keeps the middle. */
  .nav[data-order="recents-home-back"] .recents {
    order: -1;
  }

  .nav[data-order="recents-home-back"] .back {
    order: 1;
  }

  /* Beside the three, not among them: they keep their places. */
  .nav .keys {
    position: absolute;
    right: 0;
    width: 48px;
  }

  .nav .keys[aria-pressed="true"] {
    color: var(--ui-accent-normal);
  }
</style>
