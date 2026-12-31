import type { AudioCard } from "@domicile-desktop/system-audio/audio";
import { expect, test } from "bun:test";

import { callRoute } from "./call-route";

const card = (profile: string, ...profiles: string[]): AudioCard => ({
  id: "card",
  description: "card",
  profile,
  profiles: profiles.map((name) => ({ name, description: name, available: true })),
});

const FP4 = [
  "HiFi (Mic, Speaker)",
  "HiFi (Earpiece, Mic)",
  "Voice Call (Earpiece, Mic)",
  "Voice Call (Mic, Speaker)",
  "pro-audio",
  "off",
];

test("the Fairphone 4 moves a call between its HiFi profiles, never the modem's Voice Call ones", () => {
  expect(callRoute({ cards: [card("HiFi (Mic, Speaker)", ...FP4)] })).toEqual({
    card: "card",
    earpiece: "HiFi (Earpiece, Mic)",
    speaker: "HiFi (Mic, Speaker)",
    before: "HiFi (Mic, Speaker)",
  });
});

test("a card left on the earpiece goes back to the loudspeaker after the call", () => {
  expect(callRoute({ cards: [card("HiFi (Earpiece, Mic)", ...FP4)] })?.before).toBe("HiFi (Mic, Speaker)");
});

test("a card without an earpiece, or on a profile without devices, has no route", () => {
  expect(callRoute({ cards: [card("HiFi (Mic, Speaker)", "HiFi (Mic, Speaker)", "off")] })).toBeUndefined();
  expect(callRoute({ cards: [card("pro-audio", ...FP4)] })).toBeUndefined();
  expect(callRoute({ cards: [] })).toBeUndefined();
});

test("a card that callaudiod has for the modem's call is not imsd's to move", () => {
  expect(callRoute({ cards: [card("Voice Call (Earpiece, Mic)", ...FP4)] })).toBeUndefined();
});
