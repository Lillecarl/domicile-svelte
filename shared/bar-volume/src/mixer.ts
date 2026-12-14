/**
 * The mixer's logic, ported from manganese's volume module: which device the
 * sliders control, the routes a person picks between, the apps and their
 * streams, and names for sound card modes. Pure functions over the sound
 * server's state.
 */
import type { Result } from "@cprussin/option-result";
import type { Asked } from "@domicile-desktop/system-audio/asked";
import type { AudioError } from "@domicile-desktop/system-audio/audio-error";
import type { AudioChoice, AudioDevice, AudioStream } from "@domicile-desktop/system-audio/audio";
import { failed } from "@domicile-svelte/svelte";

/**
 * The device the sliders control: the default, else the first. The server
 * falls back the same way when its default is gone.
 */
export const primary = (devices: readonly AudioDevice[]): AudioDevice | undefined =>
  devices.find((device) => device.default) ?? devices[0];

/** Somewhere sound can go, or come from: a device, through one of its ports. */
export type Route = {
  device: AudioDevice;
  /** Absent for a device without ports. */
  port: AudioChoice | undefined;
  /** Unique among the routes. */
  key: string;
  /** The port's name, such as "Speakers", else the device's. */
  label: string;
  /** The device's name, when another route has the same label. */
  detail: string | undefined;
  /** Whether sound goes this way now. */
  picked: boolean;
};

/**
 * Each way to send or take sound, as people name them: "Speakers",
 * "Headphones", rather than the card that has them. A port whose jack is
 * empty is left out unless it is in use. Monitors are left out: they record
 * an output, which is no choice of input.
 */
export const routesOf = (devices: readonly AudioDevice[]): Route[] => {
  const shown = devices.filter((device) => !device.monitor && !isRoleSink(device));
  const current = primary(shown);
  const ways = shown.flatMap((device): Pick<Route, "device" | "label" | "port">[] =>
    device.ports.length === 0
      ? [{ device, label: device.description, port: undefined }]
      : device.ports
          .filter((port) => port.available || port.name === device.port)
          .map((port) => ({ device, label: port.description, port })),
  );
  return ways.map(({ device, label, port }) => ({
    device,
    port,
    key: port === undefined ? device.id : `${device.id} ${port.name}`,
    label,
    detail: ways.filter((way) => way.label === label).length > 1 ? device.description : undefined,
    picked: device === current && (port === undefined || port.name === device.port),
  }));
};

/**
 * WirePlumber's role-based policy: one loopback sink per media role, each
 * with its own volume, in front of the real output. Configured by the host,
 * as in WirePlumber's `media-role-nodes.conf` example.
 */
const ROLE_SINK = "input.loopback.sink.role.";

/** The roles the volume keys step through, loudest claim first. */
const ROLES = ["alert", "communication", "notification", "multimedia"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  alert: "Alarms",
  communication: "Calls",
  notification: "Ringer",
  multimedia: "Media",
};

/** A role's loopback sink. */
export type RoleSink = { role: Role; device: AudioDevice };

/** The name a device id carries after its kind, such as `output:`. */
const nameOf = (id: string) => id.slice(id.indexOf(":") + 1);

/** The role sinks among the outputs, alarms first and media last. */
export const roleSinks = (outputs: readonly AudioDevice[]): RoleSink[] =>
  ROLES.flatMap((role) => {
    const device = outputs.find(({ id }) => nameOf(id) === `${ROLE_SINK}${role}`);
    return device === undefined ? [] : [{ role, device }];
  });

/** Whether an output is a role's loopback, which no one picks as a place for sound. */
export const isRoleSink = (device: AudioDevice): boolean => nameOf(device.id).startsWith(ROLE_SINK);

/**
 * The role a volume key changes: the highest that plays now, as WirePlumber
 * ducks and corks by it. With nothing playing, ring and notifications, as
 * Android's keys do.
 */
export const keyRole = (sinks: readonly RoleSink[], playback: readonly AudioStream[]): RoleSink | undefined =>
  sinks.find(({ device }) => playback.some((stream) => stream.device === device.id)) ??
  sinks.find(({ role }) => role === "notification");

/** An app and its playback and recording streams. */
export type App = { name: string; playback: readonly AudioStream[]; recording: readonly AudioStream[] };

/** Streams grouped by app, in the order apps are first seen. */
export const byApp = (playback: readonly AudioStream[], recording: readonly AudioStream[]): App[] =>
  [...new Set([...playback, ...recording].map((stream) => stream.application))].map((name) => ({
    name,
    playback: playback.filter((stream) => stream.application === name),
    recording: recording.filter((stream) => stream.application === name),
  }));

const SURROUND = /^output:analog-surround-(\d)(\d)$/;

/** The kind of sound an `output:…` part plays, such as "5.1 surround". */
const outputName = (part: string): string | undefined => {
  if (part === "output:analog-stereo") {
    return "Stereo";
  }
  if (SURROUND.test(part)) {
    return part.replace(SURROUND, "$1.$2 surround");
  }
  return /^output:hdmi-stereo(-extra\d+)?$/.test(part) ? "HDMI stereo" : undefined;
};

/** `output:…` and `input:…` parts named together; `undefined` when any is unknown. */
const mixedName = (parts: readonly string[]): string | undefined => {
  const outputs = parts.map(outputName).filter((name) => name !== undefined);
  const inputs = parts.filter((part) => part === "input:analog-stereo");
  if (outputs.length + inputs.length !== parts.length) {
    return undefined;
  }
  const [output] = outputs;
  if (output === undefined) {
    return "Microphone only";
  }
  return inputs.length > 0 ? `${output} sound and microphone` : `${output} sound only`;
};

/**
 * A sound card mode as people put it: "Stereo sound and microphone" for
 * `output:analog-stereo+input:analog-stereo`. A mode it does not know keeps
 * the server's description.
 */
export const profileName = (profile: AudioChoice): string => {
  if (profile.name === "off") {
    return "Off";
  }
  if (profile.name.startsWith("a2dp-sink")) {
    return "High-quality sound";
  }
  if (profile.name.startsWith("headset-head-unit")) {
    return "Headset with microphone";
  }
  return mixedName(profile.name.split("+")) ?? profile.description;
};

/**
 * The volume a key press asks for: `from` moved `by`, to a whole percent,
 * between 0 and 100%. A level past 100%, which the wheel can set, is never
 * pulled down by a press up.
 */
export const keyStep = (from: number, by: number): number =>
  Math.round(Math.min(Math.max(1, from), Math.max(0, from + by)) * 100) / 100;

/** The lowest level a meter shows, in dB. Quieter reads as empty. */
const FLOOR_DB = -60;

/** A linear peak as a meter's fill from 0 to 1, on a dB scale from {@link FLOOR_DB}. */
export const onTheMeter = (peak: number): number =>
  peak <= 0 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(peak) - FLOOR_DB) / -FLOOR_DB));

/**
 * Sends a request without waiting. The mixer follows the server's state, so a
 * refusal shows as a control that does not move; it is logged.
 */
export const ask = (asking: Promise<Result<Asked, AudioError>>): void => {
  asking.then(
    (asked) =>
      asked.match({
        Err: failed("[mixer] the sound server refused"),
        Ok: () => undefined,
      }),
    (error: unknown) => console.error("[mixer] could not ask the sound server", error),
  );
};
