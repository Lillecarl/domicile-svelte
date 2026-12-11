import { mdLeaf, mdScaleBalance, mdSpeedometer } from "@domicile-svelte/theme/glyphs";

/** power-profiles-daemon's object; the daemon starts on the first call. */
export const DAEMON = {
  destination: "net.hadess.PowerProfiles",
  path: "/net/hadess/PowerProfiles",
  interface: "net.hadess.PowerProfiles",
} as const;

/** From least power to most, the order a press steps through. */
const ORDER = ["power-saver", "balanced", "performance"];

/** The daemon's state: the profile in use, and those this machine has. */
export type Profiles = { active: string; names: readonly string[] };

type Variant = { signature: string; value: unknown };

const valueOf = (item: unknown): unknown =>
  typeof item === "object" && item !== null && "signature" in item && "value" in item ? (item as Variant).value : item;

/** The state from the daemon's properties; undefined until ActiveProfile reads. */
export const profilesOf = (properties: Readonly<Record<string, Variant>>): Profiles | undefined => {
  const active = valueOf(properties["ActiveProfile"]);
  if (typeof active !== "string") {
    return undefined;
  }
  const listed = valueOf(properties["Profiles"]);
  const names = (Array.isArray(listed) ? listed : [])
    .map((entry: unknown) =>
      typeof entry === "object" && entry !== null ? valueOf((entry as Record<string, unknown>)["Profile"]) : undefined,
    )
    .filter((name): name is string => typeof name === "string");
  const known = names.length === 0 ? [active] : names;
  return { active, names: [...known].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)) };
};

/** The profile after `active`, wrapping round; `active` alone has none. */
export const nextOf = ({ active, names }: Profiles): string | undefined => {
  if (names.length < 2) {
    return undefined;
  }
  return names[(names.indexOf(active) + 1) % names.length];
};

const ICONS: Readonly<Record<string, string>> = {
  "power-saver": mdLeaf,
  balanced: mdScaleBalance,
  performance: mdSpeedometer,
};

export const iconOf = (profile: string): string => ICONS[profile] ?? mdScaleBalance;

export const labelOf = (profile: string): string =>
  ({ "power-saver": "Power saver", balanced: "Balanced", performance: "Performance" })[profile] ?? profile;
