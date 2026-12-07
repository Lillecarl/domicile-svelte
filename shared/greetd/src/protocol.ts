/**
 * greetd's IPC, as greetd-ipc(7) describes it: each message is a 32-bit
 * length in the machine's byte order, then that many bytes of JSON.
 */

export type Request =
  | { type: "create_session"; username: string }
  | { type: "post_auth_message_response"; response?: string }
  | { type: "start_session"; cmd: readonly string[]; env: readonly string[] }
  | { type: "cancel_session" };

export type AuthMessageType = "visible" | "secret" | "info" | "error";

export type Response =
  | { type: "success" }
  | { type: "error"; error_type: "auth_error" | "error"; description: string }
  | { type: "auth_message"; auth_message_type: AuthMessageType; auth_message: string };

// Every machine Domicile runs on (x86-64, aarch64) is little-endian.
const LITTLE_ENDIAN = true;

export const encode = (request: Request): Uint8Array => {
  const body = new TextEncoder().encode(JSON.stringify(request));
  const frame = new Uint8Array(4 + body.length);
  new DataView(frame.buffer).setUint32(0, body.length, LITTLE_ENDIAN);
  frame.set(body, 4);
  return frame;
};

const AUTH_MESSAGE_TYPES: readonly string[] = ["visible", "secret", "info", "error"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One response's JSON, checked; throws on anything greetd does not send. */
export const parseResponse = (text: string): Response => {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value)) {
    throw new Error(`greetd sent a response that is not an object: ${text}`);
  }
  switch (value.type) {
    case "success":
      return { type: "success" };
    case "error":
      if (
        (value.error_type === "auth_error" || value.error_type === "error") &&
        typeof value.description === "string"
      ) {
        return { type: "error", error_type: value.error_type, description: value.description };
      }
      break;
    case "auth_message":
      if (
        typeof value.auth_message_type === "string" &&
        AUTH_MESSAGE_TYPES.includes(value.auth_message_type) &&
        typeof value.auth_message === "string"
      ) {
        return {
          type: "auth_message",
          auth_message_type: value.auth_message_type as AuthMessageType,
          auth_message: value.auth_message,
        };
      }
      break;
  }
  throw new Error(`greetd sent a response this client does not know: ${text}`);
};

/** The whole responses in `buffer`, and the bytes of the next one so far. */
export const decode = (buffer: Uint8Array): { responses: Response[]; rest: Uint8Array } => {
  const responses: Response[] = [];
  let at = 0;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  while (buffer.length - at >= 4) {
    const length = view.getUint32(at, LITTLE_ENDIAN);
    if (buffer.length - at - 4 < length) {
      break;
    }
    responses.push(parseResponse(new TextDecoder().decode(buffer.subarray(at + 4, at + 4 + length))));
    at += 4 + length;
  }
  return { responses, rest: buffer.slice(at) };
};
