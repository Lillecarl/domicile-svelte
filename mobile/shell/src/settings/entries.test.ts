import { describe, expect, test } from "bun:test";
import { readOptions } from "@domicile-desktop/sdk/options";

import { G3, G4, G5, type Modes, SimChange } from "@domicile-svelte/modem";

import { options } from "../options";
import { phoneSettings, type SettingsContext } from "./entries";
import { ROOT, search } from "./registry";
import { migratedOverrides, overlaid, readOverrides, withOverride } from "./overrides";

const context = (extra: Partial<SettingsContext> = {}) => {
  let overrides: Record<string, unknown> = {};
  const opened: string[] = [];
  const base: SettingsContext = {
    get values() {
      return readOptions(options, overlaid({ pinLength: 4 }, overrides)).values;
    },
    overridden: (key) => Object.hasOwn(overrides, key),
    set: (key, value) => {
      overrides = { ...withOverride(overrides, key, value) };
    },
    reset: (key) => {
      overrides = { ...withOverride(overrides, key, undefined) };
    },
    scale: 2.5,
    rescale: () => undefined,
    about: { generation: 271 },
    developer: false,
    tapGeneration: () => undefined,
    openDesktopSettings: () => {
      opened.push("desktop");
      return true;
    },
    vibration: undefined,
    cameraAccess: undefined,
    setCameraAccess: () => undefined,
    setVibration: () => undefined,
    shipMode: () => {
      opened.push("ship");
    },
    forgetScreenTime: () => {
      opened.push("forget");
    },
    radio: undefined,
    setRadio: () => undefined,
    data: undefined,
    chooseData: () => undefined,
    handBackData: () => undefined,
    simLock: undefined,
    changeSim: () => undefined,
    fonts: undefined,
    apps: [],
    notifiers: [],
    learned: [],
    forgetLearned: () => undefined,
    forgetAllLearned: () => undefined,
    ...extra,
  };
  return { context: base, opened, overrides: () => overrides };
};

describe("phoneSettings", () => {
  test("puts every shell option on a page that the root reaches", () => {
    const { context: c } = context({ developer: true });
    c.set("feedbackTheme", "/themes/default.json");
    const { pages, entries } = phoneSettings(c);
    // Token overrides are set in the config file only, as Domicile's own Settings shows them.
    // Each app has a row for what lockNotificationApps says of it.
    const elsewhere = (key: string) =>
      options[key as keyof typeof options].kind === "theme" || key === "lockNotificationApps";
    for (const key of Object.keys(options).filter((each) => !elsewhere(each))) {
      const entry = entries.find((each) => each.key === key);
      expect(entry).toBeDefined();
      expect(pages.some((page) => page.id === entry?.page)).toBe(true);
    }
    const links = new Set(entries.flatMap((entry) => (entry.control.kind === "page" ? [entry.control.page] : [])));
    for (const page of new Set(entries.map((entry) => entry.page))) {
      expect(page === "root" || links.has(page)).toBe(true);
    }
  });

  test("a page that orders its headers puts every row under one of them", () => {
    const { pages, entries } = phoneSettings(context({ developer: true }).context);
    for (const page of pages.filter((each) => each.sections !== undefined)) {
      const rows = entries.filter((entry) => entry.page === page.id);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect([row.key, page.sections?.includes(row.section ?? "")]).toEqual([row.key, true]);
      }
    }
    expect(pages.filter((page) => page.sections !== undefined).map(({ id }) => id)).toEqual([ROOT, "display"]);
  });

  test("an app that notified has its own lock screen setting, and hands it back", () => {
    const { context: c, overrides } = context({ notifiers: ["Mail"] });
    c.set("lockNotificationApps", ["none Bank"]);
    const own = (app: string) => phoneSettings(c).entries.find((entry) => entry.key === `lockNotifications:${app}`);
    expect(own("Bank")?.value()).toBe("none");
    expect(own("Mail")?.value()).toBe("");
    own("Mail")?.set?.("title");
    expect(overrides()["lockNotificationApps"]).toEqual(["none Bank", "title Mail"]);
    own("Mail")?.set?.("");
    expect(overrides()["lockNotificationApps"]).toEqual(["none Bank"]);
  });

  test("hides Developer options until they are shown", () => {
    const hidden = phoneSettings(context().context).entries;
    expect(hidden.some((entry) => entry.page === "developer" || entry.key === "page:developer")).toBe(false);
    expect(search(hidden, phoneSettings(context().context).pages, "touches")).toEqual([]);
    const shown = phoneSettings(context({ developer: true }).context).entries;
    expect(shown.some((entry) => entry.key === "page:developer")).toBe(true);
  });

  test("sets an option over the config's, and Reset hands it back", () => {
    const { context: c, overrides } = context();
    const pinLength = phoneSettings(c).entries.find((entry) => entry.key === "pinLength");
    expect(pinLength?.value()).toBe(4);
    pinLength?.set?.(6);
    expect(pinLength?.value()).toBe(6);
    expect(pinLength?.overridden?.()).toBe(true);
    pinLength?.reset?.();
    expect(pinLength?.value()).toBe(4);
    expect(overrides()).toEqual({});
  });

  test("refuses a value the option refuses", () => {
    const { context: c, overrides } = context();
    const entries = phoneSettings(c).entries;
    entries.find((entry) => entry.key === "pinLength")?.set?.(500);
    entries.find((entry) => entry.key === "hand")?.set?.("middle");
    expect(overrides()).toEqual({});
  });

  test("labels choices for people, not by their config word", () => {
    const chord = phoneSettings(context().context).entries.find((entry) => entry.key === "volumeUpPower");
    expect(chord?.control.kind === "choice" && chord.control.choices.map((choice) => choice.label)).toContain(
      "Recent apps",
    );
  });

  test("every key combination offers its actions and each app to open", () => {
    const { context: c } = context({ apps: [{ id: "domicile-camera", name: "Camera" }] });
    for (const key of ["volumeDownPower", "volumeUpPower", "volumeUpDown", "powerTwice"]) {
      const entry = phoneSettings(c).entries.find((each) => each.key === key);
      const choices = entry?.control.kind === "choice" ? entry.control.choices : [];
      expect(choices).toContainEqual({ value: "flashlight", label: "Flashlight" });
      expect(choices).toContainEqual({ value: "app:domicile-camera", label: "Open Camera" });
    }
  });

  test("stores the phone only after a question", () => {
    const { context: c, opened } = context();
    const store = phoneSettings(c).entries.find((entry) => entry.key === "about.shipMode");
    expect(store?.control.kind === "action" && store.control.confirm).toBeTruthy();
    if (store?.control.kind === "action") store.control.run();
    expect(opened).toEqual(["ship"]);
  });

  test("screen time has a page of its own, and forgets only after a question", () => {
    const { context: c, opened } = context();
    const { entries } = phoneSettings(c);
    expect(entries.find((entry) => entry.key === "page:screenTime")?.page).toBe(ROOT);
    const forget = entries.find((entry) => entry.key === "screenTime.forget");
    expect(forget?.page).toBe("screenTime");
    expect(forget?.control.kind === "action" && forget.control.confirm).toBeTruthy();
    if (forget?.control.kind === "action") forget.control.run();
    expect(opened).toEqual(["forget"]);
  });

  test("the mobile network page shows only while a modem tells its modes", () => {
    const keys = (c: SettingsContext) => phoneSettings(c).entries.map(({ key }) => key);
    expect(keys(context().context).some((key) => key.startsWith("radio.") || key === "page:mobile")).toBe(false);
    const supported: Modes[] = [
      { allowed: G4, preferred: 0 },
      { allowed: G5, preferred: 0 },
      { allowed: G4 | G5, preferred: 0 },
      { allowed: G4 | G5, preferred: G4 },
      { allowed: G4 | G5, preferred: G5 },
    ];
    const radio = { modes: { allowed: G4 | G5, preferred: G5 }, supported };
    expect(keys(context({ radio }).context)).toEqual(
      expect.arrayContaining(["page:mobile", "radio.4G", "radio.5G", "radio.preferred"]),
    );
    expect(keys(context({ radio }).context)).not.toContain("radio.3G");
  });

  test("a mode switch sets a mix the modem supports, and the last mode stays on", () => {
    const set: Modes[] = [];
    const supported: Modes[] = [
      { allowed: G3, preferred: 0 },
      { allowed: G4, preferred: 0 },
      { allowed: G3 | G4, preferred: G4 },
    ];
    const both = phoneSettings(
      context({ radio: { modes: { allowed: G3 | G4, preferred: G4 }, supported }, setRadio: (m) => set.push(m) })
        .context,
    ).entries;
    both.find(({ key }) => key === "radio.4G")?.set?.(false);
    expect(set).toEqual([{ allowed: G3, preferred: 0 }]);

    const one = phoneSettings(
      context({ radio: { modes: { allowed: G3, preferred: 0 }, supported }, setRadio: (m) => set.push(m) }).context,
    ).entries;
    one.find(({ key }) => key === "radio.3G")?.set?.(false);
    expect(set).toHaveLength(1);
  });

  test("the preferred mode is chosen among those the modem offers now", () => {
    const set: Modes[] = [];
    const supported: Modes[] = [
      { allowed: G4 | G5, preferred: 0 },
      { allowed: G4 | G5, preferred: G4 },
      { allowed: G4 | G5, preferred: G5 },
    ];
    const { entries } = phoneSettings(
      context({ radio: { modes: { allowed: G4 | G5, preferred: G5 }, supported }, setRadio: (m) => set.push(m) })
        .context,
    );
    const preferred = entries.find(({ key }) => key === "radio.preferred");
    expect(preferred?.control.kind === "choice" && preferred.control.choices.map(({ label }) => label)).toEqual([
      "None",
      "4G",
      "5G",
    ]);
    expect(preferred?.value()).toBe(String(G5));
    preferred?.set?.(String(G4));
    expect(set).toEqual([{ allowed: G4 | G5, preferred: G4 }]);
  });

  test("roaming and the access point show with a profile, and Reset hands its own back", () => {
    const asked: unknown[] = [];
    const entriesOf = (data: SettingsContext["data"]) =>
      phoneSettings(
        context({
          data,
          chooseData: (key, value) => asked.push([key, value]),
          handBackData: (key) => asked.push(key),
        }).context,
      ).entries.filter(({ key }) => key.startsWith("data."));
    const profile = { path: "/s/1", uuid: "u", settings: {}, values: { roaming: false, apn: "" }, used: 0 };

    expect(entriesOf(undefined)).toEqual([]);
    expect(entriesOf({ profile: undefined, choices: {}, refused: undefined })).toEqual([]);
    const choices = { u: { roaming: { set: false, own: true } } };
    const [roaming, apn] = entriesOf({ profile, choices, refused: undefined });
    expect([roaming?.value(), roaming?.overridden?.(), roaming?.note]).toEqual([false, true, undefined]);
    expect([apn?.value(), apn?.overridden?.()]).toEqual(["", false]);
    roaming?.set?.(true);
    roaming?.reset?.();
    apn?.set?.(" other.example ");
    expect(asked).toEqual([["roaming", true], "roaming", ["apn", "other.example"]]);
    if (apn?.control.kind === "text") {
      expect(apn.control.refused?.("other example")).toBeDefined();
      expect(apn.control.refused?.("other.example")).toBeUndefined();
    }

    const refused = { kind: 0, message: "Not authorized" };
    expect(entriesOf({ profile, choices, refused })[0]?.note).toContain("Not authorized");
  });

  test("the SIM's PIN turns on and off, and changes only while it is on", () => {
    const asked: SimChange[] = [];
    const entriesOf = (simLock: SettingsContext["simLock"]) =>
      phoneSettings(context({ simLock, changeSim: (change) => asked.push(change) }).context).entries;
    const sims = (entries: ReturnType<typeof entriesOf>) => entries.filter(({ key }) => key.startsWith("sim."));

    expect(sims(entriesOf(undefined))).toEqual([]);
    const off = entriesOf({ sim: "/sim/0", on: false, left: 3 });
    expect(off.map(({ key }) => key)).toContain("page:mobile");
    expect(sims(off).map(({ key }) => key)).toEqual(["sim.lock"]);
    expect(sims(off)[0]?.value()).toBe(false);
    sims(off)[0]?.set?.(true);

    const [lock, another] = sims(entriesOf({ sim: "/sim/0", on: true, left: 3 }));
    expect(lock?.value()).toBe(true);
    lock?.set?.(false);
    if (another?.control.kind === "action") {
      another.control.run();
    }
    expect(asked).toEqual([SimChange.TurnOn, SimChange.TurnOff, SimChange.Another]);
  });

  test("offers the camera's switch once the portal's question was answered", () => {
    const without = phoneSettings(context().context).entries;
    expect(without.some((entry) => entry.key === "cameraAccess")).toBe(false);
    const set: boolean[] = [];
    const { entries } = phoneSettings(
      context({ cameraAccess: false, setCameraAccess: (allowed) => set.push(allowed) }).context,
    );
    const access = entries.find((entry) => entry.key === "cameraAccess");
    expect(access?.value()).toBe(false);
    access?.set?.(true);
    expect(set).toEqual([true]);
  });

  test("offers vibration strength only where plugd answers for it", () => {
    const without = phoneSettings(context().context).entries;
    expect(without.some((entry) => entry.key === "vibration" || entry.key === "page:sound")).toBe(false);
    const set: number[] = [];
    const { entries } = phoneSettings(context({ vibration: 60, setVibration: (percent) => set.push(percent) }).context);
    const strength = entries.find((entry) => entry.key === "vibration");
    expect(strength?.value()).toBe(60);
    strength?.set?.(30);
    expect(set).toEqual([30]);
    expect(entries.some((entry) => entry.key === "page:sound")).toBe(true);
  });

  test("offers each kind's vibration only once a feedbackd theme is named", () => {
    const { context: c } = context();
    const kinds = () => phoneSettings(c).entries.filter((entry) => entry.key.startsWith("vibrate"));
    expect(kinds()).toEqual([]);
    c.set("feedbackTheme", "/themes/default.json");
    expect(kinds().map((entry) => [entry.key, entry.page, entry.section, entry.value()])).toEqual([
      ["vibrateKeys", "sound", "Vibration", 100],
      ["vibrateCalls", "sound", "Vibration", 100],
      ["vibrateNotifications", "sound", "Vibration", 100],
      ["vibrateAlarms", "sound", "Vibration", 100],
    ]);
    expect(phoneSettings(c).entries.some((entry) => entry.key === "page:sound")).toBe(true);
  });

  test("the font rows list the installed families once they are read", () => {
    const controlOf = (c: SettingsContext, key: string) =>
      phoneSettings(c).entries.find((entry) => entry.key === key)?.control;
    expect(controlOf(context().context, "monoFont")).toEqual({ kind: "text" });
    const { context: c } = context({ fonts: { text: ["DejaVu Sans"], mono: ["FreeMono"] } });
    expect(controlOf(c, "monoFont")).toEqual({
      kind: "choice",
      choices: [
        { value: "", label: "Hack Nerd Font Mono", about: "The default" },
        { value: '"FreeMono"', label: "FreeMono" },
      ],
    });
    const text = controlOf(c, "font");
    expect(text?.kind === "choice" ? text.choices.map((choice) => choice.label) : []).toEqual([
      "System font",
      "DejaVu Sans",
    ]);
    phoneSettings(c)
      .entries.find((entry) => entry.key === "monoFont")
      ?.set?.('"FreeMono"');
    expect(c.values.monoFont).toBe('"FreeMono"');
  });

  test("the keyboard page groups its rows, and corrections' tuning shows only with corrections on", () => {
    const { context: c } = context();
    const keyboard = () => phoneSettings(c).entries.filter((entry) => entry.page === "keyboard");
    expect([...new Set(keyboard().map((entry) => entry.section))]).toEqual([
      "Keys",
      "Suggestions",
      "Learning",
      "Word lists",
    ]);
    expect(keyboard().some((entry) => entry.key === "keyboardCorrection")).toBe(true);
    c.set("keyboardCorrect", false);
    expect(keyboard().some((entry) => entry.key === "keyboardCorrection" || entry.key === "keyboardCorrectFrom")).toBe(
      false,
    );
  });

  test("lists the learned words, forgets one or all only after a question, and hides while nothing is learned", () => {
    const forgot: string[] = [];
    const learned = [
      { word: "hus", uses: 3, languages: ["Svenska", "English"] },
      { word: "Carl", uses: 1, languages: [] },
    ];
    const { context: c } = context({
      learned,
      forgetLearned: (word) => forgot.push(word),
      forgetAllLearned: () => forgot.push("*"),
    });
    const { pages, entries } = phoneSettings(c);
    expect(pages.some((page) => page.id === "keyboardLearned" && page.parent === "keyboard")).toBe(true);
    const link = entries.find((entry) => entry.key === "page:keyboardLearned");
    expect([link?.section, link?.about]).toEqual(["Learning", "2 words; tap one to forget it"]);
    const hus = entries.find((entry) => entry.key === "learned:hus");
    expect([hus?.page, hus?.about]).toEqual(["keyboardLearned", "3 uses · Svenska · English"]);
    expect(hus?.control).toMatchObject({ kind: "action", confirm: "Tap again to forget it" });
    if (hus?.control.kind === "action") hus.control.run();
    const all = entries.find((entry) => entry.key === "learned.forgetAll");
    if (all?.control.kind === "action") all.control.run();
    expect(forgot).toEqual(["hus", "*"]);
    expect(search(entries, pages, "learned hus").map((entry) => entry.key)).toContain("learned:hus");
    c.set("learnWords", false);
    expect(phoneSettings(c).entries.some((entry) => entry.key.startsWith("learned"))).toBe(false);
  });

  test("finds a setting by a word that is not in its title", () => {
    const { pages, entries } = phoneSettings(context().context);
    expect(search(entries, pages, "zoom").map((entry) => entry.key)).toEqual(["displaySize"]);
  });
});

describe("migratedOverrides", () => {
  test("moves a scheme name kept under theme to scheme", () => {
    expect(migratedOverrides({ theme: "nord", hand: "left" })).toEqual({ hand: "left", scheme: "nord" });
  });

  test("keeps a scheme already kept, and token overrides under theme", () => {
    expect(migratedOverrides({ theme: "nord", scheme: "gruvbox" })).toEqual({ scheme: "gruvbox" });
    const tokens = { theme: { colors: { a: "1" } } };
    expect(migratedOverrides(tokens)).toBe(tokens);
  });
});

describe("overrides", () => {
  test("reads only an object", () => {
    expect(readOverrides(null)).toEqual({});
    expect(readOverrides("[1]")).toEqual({});
    expect(readOverrides("{bad")).toEqual({});
    expect(readOverrides('{"hand":"left"}')).toEqual({ hand: "left" });
  });

  test("hands a key back when it is set to the config's own value", () => {
    expect(withOverride({ hand: "left" }, "hand", "right", "right")).toEqual({});
    expect(withOverride({}, "omitApps", ["a"], ["a"])).toEqual({});
    expect(withOverride({}, "hand", "left", "right")).toEqual({ hand: "left" });
  });

  test("lays the overrides over the config", () => {
    expect(overlaid({ hand: "right", pinPad: true }, withOverride({}, "hand", "left"))).toEqual({
      hand: "left",
      pinPad: true,
    });
  });
});
