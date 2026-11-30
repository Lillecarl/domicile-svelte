import { describe, expect, test } from "bun:test";

import { over } from "./client";
import { answer, begin, reply, type Login, type Phase, type Step } from "./conversation";
import { decode, encode, type Request, type Response } from "./protocol";

const frame = (value: unknown): Uint8Array => {
  const body = new TextEncoder().encode(JSON.stringify(value));
  const out = new Uint8Array(4 + body.length);
  new DataView(out.buffer).setUint32(0, body.length, true);
  out.set(body, 4);
  return out;
};

const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

describe("the wire format", () => {
  test("a request is its JSON's length, little-endian, then the JSON", () => {
    const bytes = encode({ type: "create_session", username: "alice" });
    const json = '{"type":"create_session","username":"alice"}';
    expect(new DataView(bytes.buffer).getUint32(0, true)).toBe(json.length);
    expect(new TextDecoder().decode(bytes.subarray(4))).toBe(json);
  });

  test("two responses in one read both come out", () => {
    const { responses, rest } = decode(
      join(
        frame({ type: "auth_message", auth_message_type: "secret", auth_message: "Password: " }),
        frame({ type: "success" }),
      ),
    );
    expect(responses).toEqual([
      { type: "auth_message", auth_message_type: "secret", auth_message: "Password: " },
      { type: "success" },
    ]);
    expect(rest.length).toBe(0);
  });

  test("a response split across reads waits for its tail", () => {
    const whole = frame({ type: "error", error_type: "auth_error", description: "pam_authenticate: AUTH_ERR" });
    const first = decode(whole.subarray(0, 7));
    expect(first.responses).toEqual([]);
    const second = decode(join(first.rest, whole.subarray(7)));
    expect(second.responses).toEqual([
      { type: "error", error_type: "auth_error", description: "pam_authenticate: AUTH_ERR" },
    ]);
  });

  test("a response greetd never sends is refused, not guessed", () => {
    expect(() => decode(frame({ type: "auth_message", auth_message_type: "shout", auth_message: "" }))).toThrow();
    expect(() => decode(frame({ type: "nope" }))).toThrow();
  });
});

const login: Login = { username: "alice", passphrase: "hunter2", command: ["domicile", "/etc/shell.js"] };

/** Steps through `responses`, as the greeter does, and keeps every step. */
const converse = (responses: Response[], start: Step = begin(login)): Step[] => {
  const steps = [start];
  let phase: Phase = start.phase;
  for (const response of responses) {
    const step = answer(login, phase, response);
    steps.push(step);
    phase = step.phase;
  }
  return steps;
};

const secret: Response = { type: "auth_message", auth_message_type: "secret", auth_message: "Password: " };

describe("the login conversation", () => {
  test("user, passphrase, then the session", () => {
    const steps = converse([secret, { type: "success" }, { type: "success" }]);
    expect(steps.map((step) => step.send)).toEqual<(Request | undefined)[]>([
      { type: "create_session", username: "alice" },
      { type: "post_auth_message_response", response: "hunter2" },
      { type: "start_session", cmd: ["domicile", "/etc/shell.js"], env: [] },
      undefined,
    ]);
    expect(steps.at(-1)?.phase).toEqual({ kind: "started" });
  });

  test("a wrong passphrase fails and cancels the session", () => {
    const steps = converse([
      secret,
      { type: "error", error_type: "auth_error", description: "pam_authenticate: AUTH_ERR" },
    ]);
    expect(steps.at(-1)).toEqual({
      phase: { kind: "failed", reason: "Wrong user or passphrase" },
      send: { type: "cancel_session" },
    });
    // The answer to the cancel changes nothing and sends nothing.
    expect(answer(login, { kind: "failed", reason: "x" }, { type: "success" })).toEqual({
      phase: { kind: "failed", reason: "x" },
    });
  });

  test("a second secret prompt goes to the person, and their answer goes on", () => {
    const steps = converse([
      secret,
      { type: "auth_message", auth_message_type: "secret", auth_message: "Verification code: " },
    ]);
    expect(steps.at(-1)).toEqual({ phase: { kind: "asked", prompt: "Verification code: ", secret: true } });
    const answered = reply("123456");
    expect(answered.send).toEqual({ type: "post_auth_message_response", response: "123456" });
    expect(converse([{ type: "success" }], answered).at(-1)?.send?.type).toBe("start_session");
  });

  test("PAM's info is acknowledged and kept as a note", () => {
    const steps = converse([{ type: "auth_message", auth_message_type: "info", auth_message: "Expires soon" }]);
    expect(steps.at(-1)).toEqual({
      phase: { kind: "authenticating", passphraseSent: false },
      send: { type: "post_auth_message_response" },
      note: "Expires soon",
    });
  });

  test("a session that does not start fails with greetd's reason", () => {
    const steps = converse([
      secret,
      { type: "success" },
      { type: "error", error_type: "error", description: "no such file" },
    ]);
    expect(steps.at(-1)).toEqual({
      phase: { kind: "failed", reason: "no such file" },
      send: { type: "cancel_session" },
    });
  });
});

describe("the client", () => {
  /** A greetd that answers each request with the next of `answers`, one byte at a time. */
  const fake = (answers: Response[]) => {
    const sent: Request[] = [];
    let push: (bytes: Uint8Array) => void = () => undefined;
    const stdout = new ReadableStream<Uint8Array>({
      start: (controller) => {
        push = (bytes) => {
          for (const byte of bytes) {
            controller.enqueue(Uint8Array.of(byte));
          }
        };
      },
    });
    const child = {
      stdout,
      write: (data: Uint8Array | string) => {
        const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        sent.push(JSON.parse(new TextDecoder().decode(bytes.subarray(4))) as Request);
        const next = answers.shift();
        if (next !== undefined) {
          push(frame(next));
        }
      },
      kill: () => undefined,
    };
    return { child, sent };
  };

  test("requests queue and each gets its own response", async () => {
    const { child, sent } = fake([secret, { type: "success" }]);
    const greetd = over(child);
    const [first, second] = await Promise.all([
      greetd.request({ type: "create_session", username: "alice" }),
      greetd.request({ type: "post_auth_message_response", response: "hunter2" }),
    ]);
    expect(first).toEqual(secret);
    expect(second).toEqual({ type: "success" });
    expect(sent.map((request) => request.type)).toEqual(["create_session", "post_auth_message_response"]);
  });
});
