import { expect, test } from "bun:test";

import type { AudioDevice, AudioStream } from "@domicile-desktop/system-audio/audio";

import { byApp, keyRole, keyStep, onTheMeter, primary, profileName, roleSinks, routesOf } from "./mixer";

const device = (id: string, more: Partial<AudioDevice> = {}): AudioDevice => ({
  id,
  description: id,
  volume: 1,
  muted: false,
  default: false,
  monitor: false,
  ports: [],
  port: undefined,
  ...more,
});
const port = (name: string, available = true) => ({ name, description: name, available });

test("the sliders control the default device, else the first", () => {
  expect(primary([device("a"), device("b", { default: true })])?.id).toBe("b");
  expect(primary([device("a"), device("b")])?.id).toBe("a");
  expect(primary([])).toBeUndefined();
});

test("routes are a device's plugged ports, monitors left out", () => {
  const card = device("card", {
    default: true,
    ports: [port("Speakers"), port("Headphones", false), port("Line out", false)],
    port: "Line out",
  });
  const routes = routesOf([card, device("card.monitor", { monitor: true }), device("usb")]);
  expect(routes.map(({ key, picked }) => [key, picked])).toEqual([
    ["card Speakers", false],
    ["card Line out", true],
    ["usb", false],
  ]);
});

test("two routes with one label are told apart by their device", () => {
  const one = device("one", { ports: [port("Speakers")], description: "Card one" });
  const two = device("two", { ports: [port("Speakers")], description: "Card two" });
  expect(routesOf([one, two]).map(({ detail }) => detail)).toEqual(["Card one", "Card two"]);
});

test("streams group by app", () => {
  const stream = (id: string, application: string): AudioStream => ({
    id,
    application,
    title: undefined,
    volume: 1,
    muted: false,
    device: undefined,
  });
  const apps = byApp([stream("1", "Firefox"), stream("2", "mpv")], [stream("3", "Firefox")]);
  expect(apps.map(({ name, playback, recording }) => [name, playback.length, recording.length])).toEqual([
    ["Firefox", 1, 1],
    ["mpv", 1, 0],
  ]);
});

test("card modes read as words", () => {
  const mode = (name: string) => profileName({ name, description: `raw ${name}`, available: true });
  expect(mode("output:analog-stereo+input:analog-stereo")).toBe("Stereo sound and microphone");
  expect(mode("output:analog-surround-51")).toBe("5.1 surround sound only");
  expect(mode("input:analog-stereo")).toBe("Microphone only");
  expect(mode("off")).toBe("Off");
  expect(mode("pro-audio")).toBe("raw pro-audio");
});

test("a meter reads in dB from -60", () => {
  expect(onTheMeter(0)).toBe(0);
  expect(onTheMeter(1)).toBe(1);
  expect(onTheMeter(0.001)).toBeCloseTo(0);
  expect(onTheMeter(0.1)).toBeCloseTo(2 / 3);
});

test("a volume key steps to a whole percent between 0 and 100%", () => {
  expect(keyStep(0.5, 0.05)).toBe(0.55);
  expect(keyStep(0.98, 0.05)).toBe(1);
  expect(keyStep(0.02, -0.05)).toBe(0);
  expect(keyStep(0.333, 0.05)).toBe(0.38);
});

test("a volume key never pulls a level the wheel set past 100% back down to it", () => {
  expect(keyStep(1.3, 0.05)).toBe(1.3);
  expect(keyStep(1.3, -0.05)).toBe(1.25);
});

const role = (name: string) => device(`output:input.loopback.sink.role.${name}`);
const playing = (on: AudioDevice): AudioStream => ({
  id: `playback:${on.id}`,
  application: "app",
  title: undefined,
  volume: 1,
  muted: false,
  device: on.id,
});

test("role sinks are found by name, alarms first, and are no place to pick", () => {
  const speaker = device("output:speaker", { default: true });
  const outputs = [role("multimedia"), speaker, role("alert"), role("notification")];
  expect(roleSinks(outputs).map(({ role }) => role)).toEqual(["alert", "notification", "multimedia"]);
  expect(routesOf(outputs).map(({ label }) => label)).toEqual(["output:speaker"]);
});

test("the keys change the highest role playing, else ring and notifications", () => {
  const sinks = roleSinks([role("multimedia"), role("notification"), role("communication")]);
  const [communication, notification, multimedia] = sinks.map(({ device }) => device);
  expect(keyRole(sinks, [])?.role).toBe("notification");
  expect(keyRole(sinks, [playing(multimedia!)])?.role).toBe("multimedia");
  expect(keyRole(sinks, [playing(multimedia!), playing(communication!)])?.role).toBe("communication");
  expect(keyRole(sinks, [playing(notification!), playing(multimedia!)])?.role).toBe("notification");
  expect(keyRole([], [])).toBeUndefined();
});
