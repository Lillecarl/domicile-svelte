// The rules as polkit runs them: `polkit.addRule` hands each its action. What
// the shell asks for on a locked desk, and what is close to it but is not.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

type Details = Record<string, string>;
type Rule = (action: { id: string; lookup: (name: string) => string | undefined }) => string | undefined;

const rules: Rule[] = [];
runInNewContext(readFileSync(`${import.meta.dir}/../lock.rules`, "utf8"), {
  polkit: { addRule: (rule: Rule) => rules.push(rule), Result: { YES: "yes" } },
});

const asked = (id: string, details: Details): boolean =>
  rules.some((rule) => rule({ id, lookup: (name) => details[name] }) === "yes");

const IMSD = "net.catcrafts.IMS1";
const POWER = "dev.lillecarl.plugd.Power";
const PROPERTIES = "org.freedesktop.DBus.Properties";

const calls = (
  destination: string,
  path: string,
  iface: string,
  member: string,
  signature = "",
  body: unknown[] = [],
  bus = "system",
): boolean =>
  asked("org.domicile.lock.dbus-call", {
    bus,
    destination,
    path,
    interface: iface,
    member,
    signature,
    body: JSON.stringify(body),
  });
const ims = (member: string, signature = "", body: unknown[] = []): boolean =>
  calls(IMSD, "/net/catcrafts/IMS1", IMSD, member, signature, body);
const hears = (details: Details): boolean => asked("org.domicile.lock.dbus-match", details);

test("a call over IMS is seen, answered and ended", () => {
  expect(ims("GetCalls")).toBe(true);
  expect(ims("Accept", "s", ["call-1"])).toBe(true);
  expect(ims("HangUp", "s", ["call-1"])).toBe(true);
});

test("a waiting call is answered by ending the one that is up", () => {
  expect(ims("HangupAndAccept")).toBe(true);
  expect(ims("HangupAndAccept", "s", ["call-1"])).toBe(false);
});

test("a call is held to answer the waiting one, and taken up again", () => {
  expect(ims("HoldAndAccept")).toBe(true);
  expect(ims("HoldAndAccept", "s", ["call-1"])).toBe(false);
});

test("a call over IMS is muted and unmuted, and it alone", () => {
  expect(ims("SetMuted", "sb", ["call-1", true])).toBe(true);
  expect(ims("SetMuted", "sb", ["call-1", false])).toBe(true);
  expect(ims("SetMuted", "b", [false])).toBe(false);
});

test("a call's recording is stopped, and never started", () => {
  expect(ims("SetRecording", "sb", ["call-1", false])).toBe(true);
  expect(ims("SetRecording", "sb", ["call-1", true])).toBe(false);
  expect(ims("SetRecording", "sb", ["call-1"])).toBe(false);
  expect(ims("SetRecording", "sb", ["call-1", 0])).toBe(false);
});

test("no call is dialed, no tone or text sent, and the owner's number stays unread", () => {
  expect(ims("Dial", "s", ["112"])).toBe(false);
  expect(ims("SendDtmf", "ss", ["call-1", "1"])).toBe(false);
  expect(ims("SendMessage", "ss", ["112", "hi"])).toBe(false);
  expect(ims("GetStatus")).toBe(false);
});

test("a text buzzes once, and only so", () => {
  const FEEDBACK = "org.sigxcpu.Feedback";
  const buzz = (body: unknown[], member = "TriggerFeedback", bus = "session") =>
    calls(FEEDBACK, "/org/sigxcpu/Feedback", FEEDBACK, member, "ssa{sv}i", body, bus);
  expect(buzz(["org.domicile.Phone", "message-new-instant", {}, -1])).toBe(true);
  expect(buzz(["org.domicile.Phone", "message-new-instant", {}, 0])).toBe(false);
  expect(buzz(["org.example.Other", "message-new-instant", {}, -1])).toBe(false);
  expect(buzz(["org.domicile.Phone", "alarm-clock-elapsed", {}, -1])).toBe(false);
  expect(buzz(["org.domicile.Phone", "message-new-instant", {}, -1], "TriggerFeedback", "system")).toBe(false);
  expect(buzz(["org.domicile.Phone", "message-new-instant", {}, -1], "Other")).toBe(false);
});

test("the battery is read, and nothing set", () => {
  const at = "/dev/lillecarl/plugd/power";
  expect(calls(POWER, at, PROPERTIES, "GetAll", "s", [`${POWER}1`])).toBe(true);
  expect(calls(POWER, at, PROPERTIES, "GetAll", "s", ["net.example.Other"])).toBe(false);
  expect(calls(POWER, at, PROPERTIES, "Set", "ssv", [`${POWER}1`])).toBe(false);
});

test("a service is on its own bus", () => {
  expect(calls(IMSD, "/net/catcrafts/IMS1", IMSD, "Accept", "s", ["call-1"], "session")).toBe(false);
});

test("it hears calls and the battery, and not the texts that imsd tells of", () => {
  expect(hears({ bus: "system", sender: IMSD, path: "/net/catcrafts/IMS1", interface: IMSD })).toBe(true);
  expect(hears({ bus: "system", sender: POWER })).toBe(true);
  expect(hears({ bus: "system", sender: IMSD, path: "/net/catcrafts/IMS1" })).toBe(false);
  expect(hears({ bus: "system", sender: "org.bluez" })).toBe(false);
});

test("a match allowed is no call allowed", () => {
  const details = { bus: "system", destination: POWER, sender: POWER };
  expect(asked("org.domicile.lock.dbus-match", details)).toBe(true);
  expect(asked("org.domicile.lock.dbus-call", details)).toBe(false);
  expect(asked("org.freedesktop.login1.power-off", details)).toBe(false);
});
