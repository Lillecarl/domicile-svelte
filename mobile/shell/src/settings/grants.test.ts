import { describe, expect, test } from "bun:test";

import { grantPages } from "./grants";

const CAMERA = "domicile://app-0115ef866ede704bf3ab43aec9198f8d";
const NFC = "domicile://app-84814f63851f5194daaa9f930729c497";
const SCANNER = "domicile://app-11111111111111111111111111111111";

const APPS = [
  { id: "domicile-scanner", name: "Scanner", origin: SCANNER },
  { id: "domicile-nfc", name: "NFC", origin: NFC },
  { id: "domicile-camera", name: "Camera", origin: `${CAMERA}/` },
  { id: "firefox", name: "Firefox" },
];

const ALLOW = [`${CAMERA} camera microphone`, "https://meet.example notifications", "https://a.example camera"];

const links = (allow: readonly string[]) =>
  grantPages(APPS, allow, () => undefined).entries.filter((entry) => entry.control.kind === "page");

describe("the Permissions page", () => {
  test("apps with a grant first, then the rest, each A–Z; then the sites, A–Z", () => {
    expect(links(ALLOW).map(({ section, title }) => `${section ?? ""}: ${title}`)).toEqual([
      "Apps: Camera",
      "Apps: NFC",
      "Apps: Scanner",
      "Sites: a.example",
      "Sites: meet.example",
    ]);
  });

  test("an app with no origin takes no permissions, so it is not listed", () => {
    expect(links([]).map(({ title }) => title)).not.toContain("Firefox");
  });

  test("each link says what the app may use", () => {
    expect(links(ALLOW).map(({ about }) => about)).toEqual([
      "Camera, Microphone",
      "Nothing allowed",
      "Nothing allowed",
      "Camera",
      "Notifications",
    ]);
  });
});

describe("an app's page", () => {
  const onPage = (allow: readonly string[], origin: string) => {
    const written: string[][] = [];
    const { pages, entries } = grantPages(APPS, allow, (lines) => written.push(lines));
    const page = pages.find((each) => each.id === `grants:${origin}`);
    return { page, switches: entries.filter((entry) => entry.page === page?.id), written };
  };

  test("is under Permissions, named after the app, with a switch per permission", () => {
    const { page, switches } = onPage(ALLOW, CAMERA);
    expect(page?.parent).toBe("privacy");
    expect(page?.title).toBe("Camera");
    expect(switches.map(({ title, value }) => `${title} ${String(value())}`).slice(0, 3)).toEqual([
      "Camera true",
      "Microphone true",
      "Location false",
    ]);
  });

  test("a switch on adds the permission to the app's line", () => {
    const { switches, written } = onPage(ALLOW, NFC);
    switches.find(({ title }) => title === "Camera")?.set?.(true);
    expect(written).toEqual([[...ALLOW, `${NFC} camera`]]);
  });

  test("a switch off takes it away, and the line goes with its last permission", () => {
    const { switches, written } = onPage(ALLOW, "https://a.example");
    switches.find(({ title }) => title === "Camera")?.set?.(false);
    expect(written).toEqual([[`${CAMERA} camera microphone`, "https://meet.example notifications"]]);
  });
});
