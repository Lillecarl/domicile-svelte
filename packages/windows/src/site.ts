import {
  WEBVIEW_AD_BLOCKING_MODES,
  WEBVIEW_AD_BLOCKING_SET_FOR,
  WEBVIEW_POPUP_BLOCK_REASONS,
  WEBVIEW_PRIVACY_PROTECTIONS,
  type WebViewAdBlocking,
  type WebViewAdBlockingSetFor,
  type WebViewPopupBlockReason,
  type WebViewPrivacyProtection,
} from "@domicile-desktop/sdk/webview-element";
import type { Entry } from "@domicile-svelte/menu";

/** How the bar shows a web page's address: its host apart from the rest. */
export type Site = { secure: boolean; host: string; rest: string };

/** The site `url` is on, or `undefined` for an address that is not `http` or `https`. */
export const siteOf = (url: string): Site | undefined => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return undefined;
  }
  const rest = `${parsed.pathname}${parsed.search}`;
  return { secure: parsed.protocol === "https:", host: parsed.host, rest: rest === "/" ? "" : rest };
};

/** One of a page's protections beside ad blocking: on or off, and who set it. */
export type Protection = { name: WebViewPrivacyProtection; on: boolean; setFor: WebViewAdBlockingSetFor };

/** A popup the page opened that popup blocking stopped. */
export type BlockedPopup = { id: number; url: string; reason: WebViewPopupBlockReason };

/**
 * What a page's shield says: how its site blocks ads and trackers and who set
 * that, how many requests it blocked, its other protections, and the popups
 * it stopped.
 */
export type Shield = {
  site: string;
  mode: WebViewAdBlocking;
  setFor: WebViewAdBlockingSetFor;
  blocked: number;
  protections: readonly Protection[];
  popups: readonly BlockedPopup[];
};

const isOneOf =
  <Value extends string>(values: readonly Value[]) =>
  (value: unknown): value is Value =>
    typeof value === "string" && (values as readonly string[]).includes(value);
const isMode = isOneOf(WEBVIEW_AD_BLOCKING_MODES);
const isSetFor = isOneOf(WEBVIEW_AD_BLOCKING_SET_FOR);
const isReason = isOneOf(WEBVIEW_POPUP_BLOCK_REASONS);

/** What `shieldOf` reads of a page. */
export type ShieldedPage = {
  privacySite: string;
  blockAdsAndTrackers: string;
  blockAdsAndTrackersSetFor: string;
  blockedCount: number;
  privacyProtections(): Record<string, string>;
  privacyProtectionsSetFor(): Record<string, string>;
  blockedPopups(): { id: number; reason: string; url: string }[];
};

/**
 * The shield of a page, or `undefined` for one the engine never blocks for.
 * The engine's strings are external data: a protection, popup or source this
 * shell does not know is left out.
 */
export const shieldOf = (view: ShieldedPage): Shield | undefined => {
  if (view.privacySite === "" || !isMode(view.blockAdsAndTrackers)) {
    return undefined;
  }
  const on = view.privacyProtections();
  const setFor = view.privacyProtectionsSetFor();
  return {
    site: view.privacySite,
    mode: view.blockAdsAndTrackers,
    setFor: isSetFor(view.blockAdsAndTrackersSetFor) ? view.blockAdsAndTrackersSetFor : "profile",
    blocked: view.blockedCount,
    protections: WEBVIEW_PRIVACY_PROTECTIONS.filter((name) => on[name] === "on" || on[name] === "off").map(
      (name): Protection => {
        const from = setFor[name];
        return { name, on: on[name] === "on", setFor: isSetFor(from) ? from : "profile" };
      },
    ),
    popups: view.blockedPopups().flatMap(({ id, url, reason }) => (isReason(reason) ? [{ id, url, reason }] : [])),
  };
};

/** What the shield's menu changes, on the page it was opened for. */
export type ShieldActions = {
  /** `null` goes back to the profile's, or for `"window"`, to the site's. */
  setMode: (mode: WebViewAdBlocking | null, scope: "site" | "window") => void;
  setProtection: (protection: WebViewPrivacyProtection, on: boolean | null, scope: "site" | "window") => void;
  openPopup: (id: number) => void;
};

const MODES: Readonly<Record<WebViewAdBlocking, string>> = {
  standard: "Block other sites' ads and trackers",
  strict: "Block its own ads and trackers too",
  off: "Block nothing",
};

const PROTECTIONS: Readonly<Record<WebViewPrivacyProtection, string>> = {
  hideDeviceDetails: "Hide this device's details",
  removeTrackingFromLinks: "Remove tracking from links",
  hideCookieBanners: "Hide cookie banners",
  blockPopups: "Block popups",
};

const REASONS: Readonly<Record<WebViewPopupBlockReason, string>> = {
  noClick: "no click",
  adPopup: "ad",
  popunder: "popunder",
  tabUnder: "tab-under",
};

const SET_FOR: Readonly<Record<WebViewAdBlockingSetFor, string | undefined>> = {
  profile: undefined,
  site: "this site",
  window: "this window",
};

/** `url` without its scheme, at most `length` characters. */
const shortened = (url: string, length = 48): string => {
  const bare = url.replace(/^https?:\/\//, "");
  return bare.length > length ? `${bare.slice(0, length - 1)}…` : bare;
};

/**
 * The shield's menu: what was blocked, the popups to open anyway, the site's
 * mode, a pause for this window, and the protections one by one.
 */
export const shieldMenu = (shield: Shield, act: ShieldActions): Entry[] => {
  const paused = shield.setFor === "window";
  const popups: Entry[] =
    shield.popups.length === 0
      ? []
      : [
          { kind: "separator", key: "popups" },
          { kind: "item", key: "popups-title", label: "Blocked popups: click to open", enabled: false },
          ...shield.popups.map(
            ({ id, url, reason }): Entry => ({
              kind: "item",
              key: `popup-${id}`,
              label: shortened(url),
              hint: REASONS[reason],
              enabled: true,
              run: () => act.openPopup(id),
            }),
          ),
        ];
  const protections: Entry[] =
    shield.protections.length === 0
      ? []
      : [
          { kind: "separator", key: "protections" },
          ...shield.protections.map(
            ({ name, on, setFor }): Entry => ({
              kind: "item",
              key: name,
              label: PROTECTIONS[name],
              hint: SET_FOR[setFor],
              // Every protection is off while blocking is.
              enabled: shield.mode !== "off",
              toggle: { kind: "check", on },
              run: () => act.setProtection(name, !on, "site"),
            }),
          ),
          {
            kind: "item",
            key: "protections-profile",
            label: "Protections as the profile says",
            enabled: shield.protections.some(({ setFor }) => setFor !== "profile"),
            run: () => {
              for (const { name, setFor } of shield.protections) {
                if (setFor !== "profile") {
                  act.setProtection(name, null, setFor);
                }
              }
            },
          },
        ];
  return [
    {
      kind: "item",
      key: "blocked",
      label: `${shield.blocked} blocked on ${shield.site}`,
      enabled: false,
    },
    ...popups,
    { kind: "separator", key: "modes" },
    ...WEBVIEW_AD_BLOCKING_MODES.map(
      (mode): Entry => ({
        kind: "item",
        key: mode,
        label: MODES[mode],
        // While paused the page's mode is the window's, not the site's.
        enabled: !paused,
        toggle: { kind: "radio", on: shield.setFor === "site" && shield.mode === mode },
        run: () => act.setMode(mode, "site"),
      }),
    ),
    {
      kind: "item",
      key: "profile",
      label: "As the profile says",
      enabled: !paused,
      toggle: { kind: "radio", on: shield.setFor === "profile" },
      run: () => act.setMode(null, "site"),
    },
    {
      kind: "item",
      key: "pause",
      label: "Pause in this window",
      enabled: true,
      toggle: { kind: "check", on: paused },
      run: () => act.setMode(paused ? null : "off", "window"),
    },
    ...protections,
  ];
};
