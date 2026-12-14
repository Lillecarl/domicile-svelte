import { expect, test } from "bun:test";

import type { Entry } from "@domicile-svelte/menu";

import { type Shield, type ShieldActions, type ShieldedPage, shieldMenu, shieldOf, siteOf } from "./site";

test("a web address shows its host apart from the rest", () => {
  expect(siteOf("https://example.com/")).toEqual({ secure: true, host: "example.com", rest: "" });
  expect(siteOf("http://example.com:8080/a?b=c#d")).toEqual({
    secure: false,
    host: "example.com:8080",
    rest: "/a?b=c",
  });
});

test("an address that is not on the web has no site", () => {
  expect(siteOf("about:blank")).toBeUndefined();
  expect(siteOf("")).toBeUndefined();
  expect(siteOf("file:///etc/hosts")).toBeUndefined();
});

const page: ShieldedPage = {
  privacySite: "example.com",
  blockAdsAndTrackers: "strict",
  blockAdsAndTrackersSetFor: "site",
  blockedCount: 3,
  privacyProtections: () => ({ hideDeviceDetails: "on", hideCookieBanners: "off", someday: "on" }),
  privacyProtectionsSetFor: () => ({ hideDeviceDetails: "profile", hideCookieBanners: "site" }),
  blockedPopups: () => [
    { id: 7, url: "https://ads.example/win", reason: "adPopup" },
    { id: 8, url: "https://x.example/", reason: "telepathy" },
  ],
};

const shieldOfPage = (overrides: Partial<ShieldedPage> = {}): Shield => {
  const shield = shieldOf({ ...page, ...overrides });
  if (shield === undefined) {
    throw new Error("no shield");
  }
  return shield;
};

const ticked = (menu: Entry[]) =>
  menu.flatMap((entry) => (entry.kind === "item" && entry.toggle?.on === true ? [entry.key] : []));

const recorder = () => {
  const calls: unknown[][] = [];
  const act: ShieldActions = {
    setMode: (...args) => calls.push(["mode", ...args]),
    setProtection: (...args) => calls.push(["protection", ...args]),
    openPopup: (...args) => calls.push(["popup", ...args]),
  };
  const run = (menu: Entry[], key: string) => {
    const item = menu.find((entry) => entry.kind === "item" && entry.key === key);
    if (item?.kind !== "item" || item.run === undefined) {
      throw new Error(`no item ${key}`);
    }
    item.run();
  };
  return { calls, act, run };
};

test("a page off the web, or with a mode the shell does not know, has no shield", () => {
  expect(shieldOf({ ...page, privacySite: "", blockAdsAndTrackers: "" })).toBeUndefined();
  expect(shieldOf({ ...page, blockAdsAndTrackers: "paranoid" })).toBeUndefined();
});

test("a shield keeps only the protections and popups the shell knows", () => {
  const shield = shieldOfPage();
  expect(shield.protections).toEqual([
    { name: "hideDeviceDetails", on: true, setFor: "profile" },
    { name: "hideCookieBanners", on: false, setFor: "site" },
  ]);
  expect(shield.popups).toEqual([{ id: 7, url: "https://ads.example/win", reason: "adPopup" }]);
});

test("the shield menu ticks the site's mode and each protection that is on", () => {
  const { calls, act, run } = recorder();
  const menu = shieldMenu(shieldOfPage(), act);
  expect(ticked(menu)).toEqual(["strict", "hideDeviceDetails"]);
  run(menu, "standard");
  run(menu, "profile");
  run(menu, "hideCookieBanners");
  run(menu, "popup-7");
  expect(calls).toEqual([
    ["mode", "standard", "site"],
    ["mode", null, "site"],
    ["protection", "hideCookieBanners", true, "site"],
    ["popup", 7],
  ]);
});

test("a site with nothing kept follows the profile", () => {
  expect(ticked(shieldMenu(shieldOfPage({ blockAdsAndTrackersSetFor: "profile" }), recorder().act))).toContain(
    "profile",
  );
});

test("pausing sets this window's mode off, and resuming hands it back to the site", () => {
  const { calls, act, run } = recorder();
  run(shieldMenu(shieldOfPage(), act), "pause");
  // Every protection is off while blocking is.
  const paused = shieldMenu(
    shieldOfPage({
      blockAdsAndTrackers: "off",
      blockAdsAndTrackersSetFor: "window",
      privacyProtections: () => ({ hideDeviceDetails: "off", hideCookieBanners: "off" }),
    }),
    act,
  );
  expect(ticked(paused)).toEqual(["pause"]);
  run(paused, "pause");
  expect(calls).toEqual([
    ["mode", "off", "window"],
    ["mode", null, "window"],
  ]);
});

test("protections back to the profile's resets only the ones set elsewhere", () => {
  const { calls, act, run } = recorder();
  run(shieldMenu(shieldOfPage(), act), "protections-profile");
  expect(calls).toEqual([["protection", "hideCookieBanners", null, "site"]]);
});
