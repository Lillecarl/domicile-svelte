/** Where the system says what the greeter starts; the NixOS module writes it. */
export const CONFIG_PATH = "/etc/domicile-greeter.json";

export type GreeterConfig = {
  /** What greetd runs once the person is in, such as `["domicile", "/etc/shell.js"]`. */
  command: readonly string[];
  /** `NAME=value` pairs added to the session's environment. */
  env: readonly string[];
  /** The user filled in, so the field starts at the passphrase. */
  username: string | undefined;
  /**
   * `NAME=value` pairs a "Debug mode" checkbox adds to the session's
   * environment, such as one that lets devtools run script in pages. Empty:
   * no checkbox.
   */
  debugEnv: readonly string[];
};

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((each) => typeof each === "string");

/** The config's JSON, checked; an error names what is wrong. */
export const parseConfig = (text: string): GreeterConfig => {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null) {
    throw new Error(`${CONFIG_PATH} is not an object`);
  }
  const { command, env, username, debugEnv } = value as Record<string, unknown>;
  if (!isStrings(command) || command.length === 0) {
    throw new Error(`${CONFIG_PATH} needs "command", a list of strings`);
  }
  if (env !== undefined && !isStrings(env)) {
    throw new Error(`${CONFIG_PATH}'s "env" must be a list of strings`);
  }
  if (username !== undefined && typeof username !== "string") {
    throw new Error(`${CONFIG_PATH}'s "username" must be a string`);
  }
  if (debugEnv !== undefined && !isStrings(debugEnv)) {
    throw new Error(`${CONFIG_PATH}'s "debugEnv" must be a list of strings`);
  }
  return { command, env: env ?? [], username, debugEnv: debugEnv ?? [] };
};

/** The session's environment, with the debug pairs when the person asked for them. */
export const sessionEnv = (config: GreeterConfig, debug: boolean): readonly string[] =>
  debug ? [...config.env, ...config.debugEnv] : config.env;
