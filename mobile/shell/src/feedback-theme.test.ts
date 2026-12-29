import { describe, expect, test } from "bun:test";

import {
  domicileTheme,
  kindOf,
  readTheme,
  SHELL_EVENTS,
  scaled,
  type Strengths,
  type Theme,
  themeText,
} from "./feedback-theme";

const SHIPPED: Theme = {
  name: "default",
  profiles: [
    {
      name: "full",
      feedbacks: [
        { "event-name": "key-pressed", type: "Sound", effect: "dialog-information" },
        { "event-name": "phone-incoming-call", type: "Sound", effect: "phone-incoming-call" },
      ],
    },
    {
      name: "quiet",
      feedbacks: [
        { "event-name": "key-pressed", type: "VibraPattern", magnitudes: [0.2], durations: [7] },
        { "event-name": "phone-incoming-call", type: "VibraPeriodic", magnitude: 0.5, duration: 1000 },
        { "event-name": "message-new-sms", type: "VibraRumble", duration: 500, count: 2, pause: 100 },
        { "event-name": "alarm-clock-elapsed", type: "VibraPeriodic", magnitude: 0.5, duration: 1000 },
        { "event-name": "window-close", type: "VibraRumble", duration: 25 },
      ],
    },
  ],
};

const AS_SHIPPED: Strengths = { vibrateKeys: 100, vibrateCalls: 100, vibrateNotifications: 100, vibrateAlarms: 100 };

describe("kindOf", () => {
  test("sorts feedbackd's events into kinds", () => {
    expect(kindOf("key-pressed")).toBe("vibrateKeys");
    expect(kindOf("button-released")).toBe("vibrateKeys");
    expect(kindOf("phone-incoming-call")).toBe("vibrateCalls");
    expect(kindOf("phone-missed-call")).toBe("vibrateNotifications");
    expect(kindOf("notification-new-generic")).toBe("vibrateNotifications");
    expect(kindOf("alarm-clock-elapsed")).toBe("vibrateAlarms");
    expect(kindOf("power-plug")).toBe("vibrateNotifications");
    expect(kindOf("window-close")).toBeUndefined();
  });
});

describe("scaled", () => {
  test("scales a rumble from feedbackd's default magnitude when it names none", () => {
    expect(scaled({ "event-name": "message-new-sms", type: "VibraRumble", duration: 500 }, 0.5)).toEqual({
      "event-name": "message-new-sms",
      type: "VibraRumble",
      duration: 500,
      magnitude: 0.25,
    });
  });

  test("scales each step of a pattern and keeps it at most 1", () => {
    const pattern = { "event-name": "x", type: "VibraPattern", magnitudes: [0.25, 0, 0.75], durations: [1, 2, 3] };
    expect(scaled(pattern, 2)).toMatchObject({ magnitudes: [0.5, 0, 1], durations: [1, 2, 3] });
  });

  test("leaves out what is no vibration", () => {
    expect(scaled({ "event-name": "x", type: "Sound", effect: "bell" }, 2)).toBeUndefined();
  });
});

describe("domicileTheme", () => {
  test("adds only the shell's own events at the shipped strengths", () => {
    expect(domicileTheme(SHIPPED, AS_SHIPPED)).toEqual({
      name: "domicile",
      "parent-name": "default",
      profiles: [{ name: "quiet", feedbacks: [...SHELL_EVENTS] }],
    });
  });

  test("overrides only the vibrations of a changed kind", () => {
    expect(domicileTheme(SHIPPED, { ...AS_SHIPPED, vibrateKeys: 50, vibrateCalls: 0 }).profiles).toEqual([
      {
        name: "quiet",
        feedbacks: [
          { "event-name": "key-pressed", type: "VibraPattern", magnitudes: [0.1], durations: [7] },
          { "event-name": "phone-incoming-call", type: "VibraPeriodic", magnitude: 0, duration: 1000 },
          ...SHELL_EVENTS,
        ],
      },
    ]);
  });

  test("gives a cable's plug two pulses and its unplug one longer, at the notifications' strength", () => {
    const { feedbacks } = domicileTheme(SHIPPED, { ...AS_SHIPPED, vibrateNotifications: 50 }).profiles[0];
    const [plug, unplug] = ["power-plug", "power-unplug"].map((name) =>
      feedbacks.find((feedback) => feedback["event-name"] === name),
    );
    expect(plug).toEqual({
      "event-name": "power-plug",
      type: "VibraPattern",
      magnitudes: [0.5, 0, 0.5],
      durations: [60, 90, 60],
    });
    expect(unplug).toEqual({ "event-name": "power-unplug", type: "VibraPattern", magnitudes: [0.5], durations: [200] });
  });
});

describe("readTheme", () => {
  test("reads back what themeText writes", () => {
    expect(readTheme(themeText(SHIPPED))).toEqual(SHIPPED);
  });

  test("is undefined for text that is no theme", () => {
    expect(readTheme("{")).toBeUndefined();
    expect(readTheme('{"name": "x"}')).toBeUndefined();
  });

  test("drops feedbacks without an event or type", () => {
    expect(readTheme('{"name": "x", "profiles": [{"name": "full", "feedbacks": [{"type": "Sound"}]}]}')).toEqual({
      name: "x",
      profiles: [{ name: "full", feedbacks: [] }],
    });
  });
});
