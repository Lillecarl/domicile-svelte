// The engine writes each console argument to the desk log as a string, so an
// object there reads "[object Object]". Every failure goes through `failed` or
// `describe`, which put it in words; failure-owners.test.ts keeps it so.
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

const isDeskError = (value: object): value is { kind: SystemErrorKind; message: string } =>
  "kind" in value && "message" in value && typeof value.kind === "number" && typeof value.message === "string";

/** A failure, or any value, in words a log line keeps. */
export const describe = (value: unknown): string => {
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  if (typeof value === "object" && value !== null) {
    if (isDeskError(value)) {
      return `${SystemErrorKind[value.kind] ?? value.kind}: ${value.message}`;
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
};

/**
 * A handler that logs a failure after `what`, as `Err: failed("[tag]", key)`.
 * It answers undefined, so it also stands for a missing value.
 */
export const failed =
  (...what: unknown[]) =>
  (error: unknown): undefined => {
    console.error(...what.map(describe), describe(error));
    return undefined;
  };
