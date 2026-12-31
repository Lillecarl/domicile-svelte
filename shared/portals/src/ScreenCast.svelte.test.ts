import { CastSource, PortalAnswer, type ScreenCastBody, SHELL_APP_ID } from "@domicile-desktop/sdk/portal";
import { mountShell, provideKeyboard } from "@domicile-svelte/svelte";
import { beforeEach, expect, test } from "bun:test";
import { type Component, flushSync } from "svelte";

import { RECORDING } from "./recording";
import ScreenCast from "./ScreenCast.svelte";

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

const screen = CastSource.Monitor({ name: "DSI-1", description: "", size: [432, 936] });
const other = CastSource.Monitor({ name: "DP-1", description: "", size: [1920, 1080] });

const asked = (appId: string, sources: ScreenCastBody["sources"] = [screen]) => {
  const target = document.createElement("div");
  document.body.append(target);
  const answers: PortalAnswer[] = [];
  const body: ScreenCastBody = { multiple: false, sources, region: false, browserWindows: false, desk: undefined };
  const dialog: Component = (anchor) => {
    provideKeyboard({ toShell: () => undefined, toWindows: () => undefined, elsewhere: () => false });
    return ScreenCast(anchor, { appId, body, answer: (given: PortalAnswer) => void answers.push(given) });
  };
  mountShell(dialog)(target, { browser: { windows: [] } } as never);
  flushSync();
  return {
    answers,
    accept: target.querySelector<HTMLButtonElement>(".accept"),
    flip: (name: string) => {
      target.querySelector<HTMLInputElement>(`[aria-label="${name}"]`)?.click();
      flushSync();
    },
    switches: () => [...target.querySelectorAll("[role=switch]")].map((each) => each.ariaLabel),
  };
};

test("a recording takes the only screen, with the sound and no microphone, at one press", () => {
  const { accept, answers } = asked(SHELL_APP_ID);
  accept?.click();
  expect(answers).toEqual([PortalAnswer.ScreenCast([screen])]);
});

test("each switch is kept for the next recording", () => {
  const first = asked(SHELL_APP_ID);
  first.flip("Sound");
  first.flip("Microphone");
  const next = asked(SHELL_APP_ID);
  next.accept?.click();
  expect(next.answers).toEqual([
    PortalAnswer.ScreenCast([screen], { microphone: { node: undefined, ownTrack: false } }, true),
  ]);
});

test("with two screens a recording picks neither", () => {
  const { accept } = asked(SHELL_APP_ID, [screen, other]);
  expect(accept?.disabled).toBe(true);
});

test("an application gets no switches, no screen picked and no microphone", () => {
  localStorage.setItem(RECORDING, '{"sound":false,"microphone":true}');
  const { accept, switches } = asked("org.example.App");
  expect(switches()).toEqual([]);
  expect(accept?.disabled).toBe(true);
});
