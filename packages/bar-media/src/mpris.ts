/**
 * MPRIS media players, read from their properties as the shell's D-Bus calls
 * return them: a property is `{ signature, value }`, `a{sv}` an object. Times
 * are in microseconds, as MPRIS has them. Pure functions.
 */

/** Every player's well-known name starts with this. */
export const MPRIS_PREFIX = "org.mpris.MediaPlayer2.";

export type Status = "Playing" | "Paused" | "Stopped";

export type Player = {
  /** Its bus name, such as `org.mpris.MediaPlayer2.mpv`. */
  name: string;
  /** What it calls itself, such as `mpv` or `Spotify`. */
  identity: string;
  status: Status;
  title: string;
  artists: string[];
  album: string;
  /** The cover's address, if the track has one. */
  art: string | undefined;
  /** The track's object path, which seeking names. */
  track: string | undefined;
  /** Unknown for a stream. */
  length: number | undefined;
  /** Where it was when read, at `readAt` milliseconds. */
  position: number;
  readAt: number;
  rate: number;
  canPlay: boolean;
  canPause: boolean;
  canGoNext: boolean;
  canGoPrevious: boolean;
  canSeek: boolean;
};

type Properties = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const unwrapped = (held: unknown): unknown => (isRecord(held) && "value" in held ? held["value"] : held);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const number = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
// A player that leaves a capability out has it, as the spec's defaults go.
const flag = (value: unknown): boolean => value !== false;

/** The properties GetAll answered, if its body has their shape. */
export const propertiesOf = (body: readonly unknown[]): Properties | undefined => {
  const [all] = body;
  return isRecord(all) ? all : undefined;
};

const statusOf = (value: unknown): Status => (value === "Playing" || value === "Paused" ? value : "Stopped");

/** A player, from its `org.mpris.MediaPlayer2` and `org.mpris.MediaPlayer2.Player` properties. */
export const playerOf = (name: string, root: Properties, player: Properties, readAt: number): Player => {
  const got = (from: Properties, key: string) => unwrapped(from[key]);
  const metadata = got(player, "Metadata");
  const meta = (key: string) => (isRecord(metadata) ? unwrapped(metadata[key]) : undefined);
  const artists = meta("xesam:artist");
  const art = text(meta("mpris:artUrl"));
  const track = text(meta("mpris:trackid"));
  const length = number(meta("mpris:length"));
  return {
    name,
    identity: text(got(root, "Identity")) || name.slice(MPRIS_PREFIX.length),
    status: statusOf(got(player, "PlaybackStatus")),
    title: text(meta("xesam:title")),
    artists: Array.isArray(artists) ? artists.filter((each): each is string => typeof each === "string") : [],
    album: text(meta("xesam:album")),
    art: art === "" ? undefined : art,
    track: track === "" ? undefined : track,
    length: length !== undefined && length > 0 ? length : undefined,
    position: number(got(player, "Position")) ?? 0,
    readAt,
    rate: number(got(player, "Rate")) ?? 1,
    canPlay: flag(got(player, "CanPlay")),
    canPause: flag(got(player, "CanPause")),
    canGoNext: flag(got(player, "CanGoNext")),
    canGoPrevious: flag(got(player, "CanGoPrevious")),
    canSeek: flag(got(player, "CanSeek")),
  };
};

/** Where a player is at `now` milliseconds: it moves on while it plays, and no further than the track. */
export const positionAt = (player: Player, now: number): number => {
  const moved = player.status === "Playing" ? (now - player.readAt) * 1000 * player.rate : 0;
  const at = Math.max(0, player.position + moved);
  return player.length === undefined ? at : Math.min(player.length, at);
};

/**
 * The player to show: one that has just started playing, else the one shown
 * before while it is still there, else the first playing, then paused, one.
 */
export const following = (
  shown: string | undefined,
  before: readonly Player[],
  now: readonly Player[],
): string | undefined => {
  const started = now.find(
    (player) => player.status === "Playing" && before.find((was) => was.name === player.name)?.status !== "Playing",
  );
  if (started !== undefined) {
    return started.name;
  }
  if (now.some((player) => player.name === shown)) {
    return shown;
  }
  return (
    now.find((player) => player.status === "Playing") ??
    now.find((player) => player.status === "Paused") ??
    now[0]
  )?.name;
};

/** What the bar says of a track: its title and artists, or the player's name. */
export const trackText = (player: Player): string => {
  const artists = player.artists.join(", ");
  if (player.title === "") {
    return player.identity;
  }
  return artists === "" ? player.title : `${player.title} · ${artists}`;
};

/** A time in microseconds as `m:ss`, or `h:mm:ss` from an hour. */
export const timeText = (microseconds: number): string => {
  const seconds = Math.floor(microseconds / 1_000_000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
};
