import { expect, test } from "bun:test";

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { WEBVIEW_PERMISSION_REQUEST_EVENT } from "@domicile-desktop/sdk/webview-element";

import { Asking, type Hears } from "./asking.svelte";
import { PermissionGrants } from "./grants.svelte";

const CAMERA = "domicile://app-e85772abb3a1b5603f072008c5ab9c39";

/** What a window shows when the page at `origin` asks for the camera, and how often that was allowed. */
const asked = (grants: PermissionGrants, origin: string) => {
  const host = { hasKeyboard: () => false, regain: () => undefined, focus: () => undefined };
  const asking = new Asking(host, {} as Domicile["processes"], grants);
  let allowed = 0;
  const heard = new Map<string, (event: never) => void>();
  asking.hear(((name: string, hear: (event: never) => void) => heard.set(name, hear)) as Hears);
  const ask = () =>
    heard.get(WEBVIEW_PERMISSION_REQUEST_EVENT)?.({
      origin,
      permissions: ["camera"],
      preventDefault: () => undefined,
      allow: () => (allowed += 1),
    } as never);
  ask();
  return { asking, ask, allowed: () => allowed };
};

const named = new PermissionGrants();
named.nameOf = (origin) => (origin === CAMERA ? "Camera" : undefined);

test("an app asks by its name, a site by its address", () => {
  expect(asked(named, CAMERA).asking.request?.site).toBe("Camera");
  expect(asked(named, "https://meet.example").asking.request?.site).toBe("meet.example");
});

test("an app once allowed asks no more in its window", () => {
  const { asking, ask, allowed } = asked(named, CAMERA);
  asking.request?.allow();
  expect(asking.request).toBeUndefined();
  ask();
  expect(asking.request).toBeUndefined();
  expect(allowed()).toBe(2);
});

test("what the shell grants ahead raises no prompt", () => {
  const grants = new PermissionGrants();
  grants.lines = [`${CAMERA} camera`];
  const { asking, allowed } = asked(grants, CAMERA);
  expect(asking.request).toBeUndefined();
  expect(allowed()).toBe(1);
});
