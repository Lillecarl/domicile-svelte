/**
 * The mobile connection's profile in NetworkManager: whether data may roam,
 * and the access point. NixOS writes a declared profile again at each boot,
 * over the copy that holds a change, so what a person chooses is kept here
 * beside the profile's own value, and put back whenever the two differ.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { failed, rerun, watchService } from "@domicile-svelte/svelte";

import { DEVICE, modemDevice, NM, NM_ROOT, nm, type NmBus } from "./data";
import { propertiesOf, valueOf } from "./mm";

const SETTINGS = `${NM}.Settings`;
const PROFILE = `${SETTINGS}.Connection`;
const PROPERTIES = "org.freedesktop.DBus.Properties";

/** A profile as GetSettings tells it, by section and key. Update takes it whole, so every part is kept as it came. */
export type NmSettings = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

/** What a person can choose of a profile. */
export type DataValues = {
  /** Whether data goes on in another operator's network. */
  readonly roaming: boolean;
  /** The access point's name; empty for the one ModemManager knows for the SIM. */
  readonly apn: string;
};

export type DataProfile = {
  readonly path: string;
  /** Stays the same across boots, also for a declared profile. */
  readonly uuid: string;
  readonly settings: NmSettings;
  readonly values: DataValues;
  /** When it was last in use, in Unix seconds; 0 for never. */
  readonly used: number;
};

/** The profile at `path`, if `settings` is one for mobile data. */
export const dataProfileOf = (path: string, settings: unknown): DataProfile | undefined => {
  const all = propertiesOf([settings]) as NmSettings | undefined;
  const uuid = valueOf(all?.connection, "uuid");
  if (all === undefined || valueOf(all.connection, "type") !== "gsm" || typeof uuid !== "string") {
    return undefined;
  }
  const [apn, used] = [valueOf(all.gsm, "apn"), valueOf(all.connection, "timestamp")];
  return {
    path,
    uuid,
    settings: all,
    values: { roaming: valueOf(all.gsm, "home-only") !== true, apn: typeof apn === "string" ? apn : "" },
    used: typeof used === "number" ? used : 0,
  };
};

/** The profile that carries data, else the one NetworkManager takes for it: the last used that the modem can use. */
export const profileInUse = (
  profiles: readonly DataProfile[],
  active: readonly string[],
  available: readonly string[],
): DataProfile | undefined =>
  profiles.find(({ path }) => active.includes(path)) ??
  profiles.toSorted(
    (a, b) => Number(available.includes(b.path)) - Number(available.includes(a.path)) || b.used - a.used,
  )[0];

/** `profile`'s settings with `values` in them. */
export const settingsWith = ({ settings, values: now }: DataProfile, { roaming, apn }: DataValues): NmSettings => {
  const { apn: _, ...rest } = settings.gsm ?? {};
  return {
    ...settings,
    gsm: {
      ...(apn === now.apn ? settings.gsm : rest),
      ...(roaming === now.roaming ? {} : { "home-only": { signature: "b", value: !roaming } }),
      ...(apn === now.apn
        ? {}
        : {
            // NetworkManager looks for an access point only while the profile names none.
            "auto-config": { signature: "b", value: apn === "" },
            ...(apn === "" ? {} : { apn: { signature: "s", value: apn } }),
          }),
    },
  };
};

const APN_LONGEST = 64;

/** Why NetworkManager would refuse `apn`; undefined for one it takes, as for none. */
export const apnRefused = (apn: string): string | undefined => {
  if (apn.length > APN_LONGEST) {
    return `At most ${APN_LONGEST.toString()} characters`;
  }
  return /^[A-Za-z0-9._-]*$/.test(apn) ? undefined : "Only letters, digits, dots, dashes and underscores";
};

type Value = DataValues[keyof DataValues];

/** One thing chosen, against what the profile has. */
export type Choice = {
  readonly set: Value;
  /** The profile's own value, which Reset hands back. */
  readonly own: Value;
  /** The value last written to the profile, which is so not its own. */
  readonly put?: Value;
};

/** What was chosen for one profile. */
export type Chosen = { readonly [Key in keyof DataValues]?: Choice };

/** What was chosen, by the profile's UUID: another SIM's profile has its own. */
export type Choices = Readonly<Record<string, Chosen>>;

const KEYS = ["roaming", "apn"] as const satisfies readonly (keyof DataValues)[];

const isChoice = (choice: unknown, like: "boolean" | "string"): boolean => {
  const { set, own, put } = (choice ?? {}) as Partial<Choice>;
  return typeof set === like && typeof own === like && (put === undefined || typeof put === like);
};

/** The kept choices, or none for nothing kept or text that holds something else. */
export const readChoices = (text: string | null): Choices => {
  try {
    const parsed: unknown = JSON.parse(text ?? "{}");
    return Object.fromEntries(
      Object.entries(parsed ?? {}).map(([uuid, chosen]) => {
        const { roaming, apn } = (chosen ?? {}) as Chosen;
        return [
          uuid,
          { ...(isChoice(roaming, "boolean") ? { roaming } : {}), ...(isChoice(apn, "string") ? { apn } : {}) },
        ];
      }),
    );
  } catch {
    return {};
  }
};

/** Whether the choice is another value than the profile's own; one that is not goes once it is written. */
export const differs = (choice: Choice | undefined): boolean => choice !== undefined && choice.set !== choice.own;

/** `choices` with `key` set to `value` for `profile`. */
export const chosenFor = (
  choices: Choices,
  { uuid, values }: DataProfile,
  key: keyof DataValues,
  value: Value,
): Choices => {
  const before = choices[uuid]?.[key];
  return { ...choices, [uuid]: { ...choices[uuid], [key]: { own: values[key], ...before, set: value } } };
};

/** `choices` with the profile's own value chosen for `key`. */
export const handedBack = (choices: Choices, profile: DataProfile, key: keyof DataValues): Choices => {
  const own = choices[profile.uuid]?.[key]?.own;
  return own === undefined ? choices : chosenFor(choices, profile, key, own);
};

const seen = (choice: Choice, now: Value): Choice | undefined => {
  if (now === choice.set) {
    return differs(choice) ? { ...choice, put: now } : undefined;
  }
  if (now === choice.own || now === choice.put) {
    return choice;
  }
  // Somebody else wrote it, such as a new system: that is its own value now.
  return differs(choice) ? { ...choice, own: now } : undefined;
};

/** `choices` after `profile` was read. */
export const settledWith = (choices: Choices, { uuid, values }: DataProfile): Choices => {
  const chosen = choices[uuid];
  if (chosen === undefined) {
    return choices;
  }
  const kept = KEYS.flatMap((key) => {
    const choice = chosen[key];
    const after = choice === undefined ? undefined : seen(choice, values[key]);
    return after === undefined ? [] : [[key, after] as const];
  });
  const { [uuid]: _, ...others } = choices;
  return kept.length === 0 ? others : { ...others, [uuid]: Object.fromEntries(kept) };
};

/** `choices` after the values wanted for `profile` were written to it. */
export const written = (choices: Choices, { uuid }: DataProfile, values: DataValues): Choices => {
  const chosen = choices[uuid];
  return chosen === undefined
    ? choices
    : {
        ...choices,
        [uuid]: Object.fromEntries(
          KEYS.flatMap((key) => (chosen[key] === undefined ? [] : [[key, { ...chosen[key], put: values[key] }]])),
        ),
      };
};

/** The values `profile` is to have; undefined while it has them. */
export const wantedOf = (choices: Choices, { uuid, values }: DataProfile): DataValues | undefined => {
  const { roaming, apn } = choices[uuid] ?? {};
  const wanted = { roaming: roaming?.set ?? values.roaming, apn: apn?.set ?? values.apn } as DataValues;
  return wanted.roaming === values.roaming && wanted.apn === values.apn ? undefined : wanted;
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : [];

const all = async (bus: NmBus, path: string, iface: string) =>
  (await nm(bus, path, PROPERTIES, "GetAll", "s", [iface])).match({
    Ok: ({ body }) => propertiesOf(body),
    Err: () => undefined,
  });

/** NMActiveConnectionState's Activating and Activated. */
const GOING_UP: readonly unknown[] = [1, 2];

/**
 * The profiles of the connections that are up, or on their way: such a one
 * has the profile's values from when it began. The device names none between
 * one and the next.
 */
const profilesUp = async (bus: NmBus): Promise<readonly string[]> => {
  const listed = (await nm(bus, NM_ROOT, PROPERTIES, "Get", "ss", [NM, "ActiveConnections"])).match({
    Ok: ({ body: [paths] }) => strings(valueOf({ paths }, "paths")),
    Err: () => [],
  });
  const read = await Promise.all(listed.map((path) => all(bus, path, `${NM}.Connection.Active`)));
  return strings(
    read.flatMap((each) => (GOING_UP.includes(valueOf(each, "State")) ? [valueOf(each, "Connection")] : [])),
  );
};

type Device = { readonly device?: string; readonly available: readonly string[] };

/** The modem's device in NetworkManager, and the profiles it can use. */
const deviceOf = async (bus: NmBus): Promise<Device> =>
  (await modemDevice(bus)).match<Promise<Device>>({
    // No device, as before the modem started: there can be a profile.
    Err: async () => ({ available: [] }),
    Ok: async (device) => ({
      device,
      available: strings(valueOf(await all(bus, device, DEVICE), "AvailableConnections")),
    }),
  });

/** The profile for mobile data now; undefined while NetworkManager has none. */
export const readDataProfile = async (
  bus: NmBus,
): Promise<Result<{ readonly profile: DataProfile | undefined }, SystemError>> =>
  (await nm(bus, `${NM_ROOT}/Settings`, SETTINGS, "ListConnections")).match({
    Err: async (error) => Err(error),
    Ok: async ({ body: [paths] }) => {
      const [{ available }, active, read] = await Promise.all([
        deviceOf(bus),
        profilesUp(bus),
        Promise.all(
          strings(paths).map(async (path) =>
            // One can go between the two calls.
            (await nm(bus, path, PROFILE, "GetSettings")).match({
              Ok: ({ body: [settings] }) => dataProfileOf(path, settings),
              Err: () => undefined,
            }),
          ),
        ),
      ]);
      const profiles = read.filter((each) => each !== undefined);
      return Ok({ profile: profileInUse(profiles, active, available) });
    },
  });

/**
 * Writes `values` to `profile`, where it is: a declared profile lives in
 * /run, and a copy in /etc would outlive its declaration. The modem has them
 * only from its next connection, so one that is up is made again.
 */
export const writeDataProfile = async (
  bus: NmBus,
  profile: DataProfile,
  values: DataValues,
): Promise<Result<"done", SystemError>> =>
  (await nm(bus, profile.path, PROFILE, "Update2", "a{sa{sv}}ua{sv}", [settingsWith(profile, values), 0, {}])).match<
    Promise<Result<"done", SystemError>>
  >({
    Err: async (error) => Err(error),
    Ok: async () => {
      // Read after the write: a connection that began before it has the old values.
      const [{ device }, active] = await Promise.all([deviceOf(bus), profilesUp(bus)]);
      return device === undefined || !active.includes(profile.path)
        ? Ok("done")
        : (await nm(bus, NM_ROOT, NM, "ActivateConnection", "ooo", [profile.path, device, "/"])).map(
            () => "done" as const,
          );
    },
  });

/** Mobile data's settings, as Settings shows them. */
export type DataSettings = {
  /** Undefined while there is no profile for mobile data. */
  readonly profile: DataProfile | undefined;
  readonly choices: Choices;
  /** Why the last write failed; undefined after one that did not. */
  readonly refused: SystemError | undefined;
};

/** Mobile data's settings while they are kept. */
export type DataKeeper = {
  /** Sets `key` now, and again whenever the profile loses it. */
  readonly choose: <Key extends keyof DataValues>(key: Key, value: DataValues[Key]) => void;
  /** Gives the profile its own value of `key` back. */
  readonly handBack: (key: keyof DataValues) => void;
  readonly stop: () => void;
};

/** Keeps what was chosen in the profile, from now until stopped. `store` keeps the choices past the shell. */
export const keepDataSettings = (
  bus: Pick<Dbus, "call" | "match">,
  store: { readonly read: () => Choices; readonly write: (choices: Choices) => void },
  onSettings: (settings: DataSettings) => void,
  retryMs?: number,
): DataKeeper => {
  let choices = store.read();
  let profile: DataProfile | undefined;
  let refused: SystemError | undefined;
  let stopped = false;
  // The write that did not bring the values: it is not made again until something changes.
  let tried: string | undefined;

  const keep = (next: Choices) => {
    if (JSON.stringify(next) !== JSON.stringify(choices)) {
      store.write(next);
    }
    choices = next;
  };
  const tell = () => {
    if (!stopped) {
      onSettings({ profile, choices, refused });
    }
  };
  const read = async (): Promise<boolean> =>
    (await readDataProfile(bus)).match({
      // As while the desk is locked: what was read last still holds.
      Err: () => false,
      Ok: ({ profile: now }) => {
        profile = now;
        if (now !== undefined) {
          keep(settledWith(choices, now));
        }
        return true;
      },
    });
  const round = rerun(async () => {
    if (stopped || !(await read())) {
      return;
    }
    const wanted = profile === undefined ? undefined : wantedOf(choices, profile);
    if (profile === undefined || wanted === undefined) {
      tried = undefined;
      refused = undefined;
      tell();
      return;
    }
    const now = JSON.stringify([profile.uuid, profile.values, wanted]);
    if (stopped || now === tried) {
      tell();
      return;
    }
    tried = now;
    const target = profile;
    (await writeDataProfile(bus, target, wanted)).match({
      Err: (error) => {
        refused = error;
        failed("[modem] mobile data's settings")(error);
      },
      Ok: () => {
        refused = undefined;
        keep(written(choices, target, wanted));
      },
    });
    await read();
    tell();
  }, failed("[modem] mobile data's settings"));

  const change = (next: (of: DataProfile) => Choices) => {
    if (profile !== undefined) {
      keep(next(profile));
      tried = undefined;
      tell();
      round();
    }
  };
  const stopWatching = watchService({
    dbus: bus,
    sender: NM,
    interface: PROFILE,
    also: [
      { sender: NM, interface: SETTINGS },
      { sender: NM, interface: DEVICE },
    ],
    read: async () => true,
    onValue: round,
    tag: "mobile data's settings",
    ...(retryMs === undefined ? {} : { retryMs }),
  });
  return {
    choose: (key, value) => change((of) => chosenFor(choices, of, key, value)),
    handBack: (key) => change((of) => handedBack(choices, of, key)),
    stop: () => {
      stopped = true;
      stopWatching();
    },
  };
};
