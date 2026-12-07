/**
 * A login, as a pure step function: each greetd response gives the next
 * phase and the request to send, if any. greetd answers each request with
 * exactly one response, so the conversation never has two in flight.
 *
 * The passphrase answers PAM's first secret prompt. Any later prompt, such
 * as a one-time code, goes to the person as `asked`.
 */

import type { Request, Response } from "./protocol";

export type Login = {
  username: string;
  passphrase: string;
  /** What greetd runs once the person is in. */
  command: readonly string[];
  env?: readonly string[];
};

export type Phase =
  | { kind: "authenticating"; passphraseSent: boolean }
  | { kind: "asked"; prompt: string; secret: boolean }
  | { kind: "starting" }
  | { kind: "started" }
  /** greetd still owes the answer to the `cancel_session` sent with this. */
  | { kind: "failed"; reason: string };

export type Step = {
  phase: Phase;
  send?: Request;
  /** What PAM said along the way, such as "Password expires in 3 days". */
  note?: string;
};

export const begin = (login: Login): Step => ({
  phase: { kind: "authenticating", passphraseSent: false },
  send: { type: "create_session", username: login.username },
});

const failed = (reason: string): Step => ({
  phase: { kind: "failed", reason },
  send: { type: "cancel_session" },
});

/** greetd's descriptions are PAM's codes, such as "pam_authenticate: AUTH_ERR". */
const reasonOf = (response: Extract<Response, { type: "error" }>): string =>
  response.error_type === "auth_error" ? "Wrong user or passphrase" : response.description;

export const answer = (login: Login, phase: Phase, response: Response): Step => {
  switch (phase.kind) {
    case "authenticating":
    case "asked":
      return answerAuth(login, phase.kind === "asked" || phase.passphraseSent, response);
    case "starting":
      if (response.type === "success") {
        return { phase: { kind: "started" } };
      }
      return failed(response.type === "error" ? reasonOf(response) : "greetd asked for more after the login");
    case "started":
    case "failed":
      return { phase };
  }
};

const answerAuth = (login: Login, passphraseSent: boolean, response: Response): Step => {
  switch (response.type) {
    case "success":
      return {
        phase: { kind: "starting" },
        send: { type: "start_session", cmd: login.command, env: login.env ?? [] },
      };
    case "error":
      return failed(reasonOf(response));
    case "auth_message":
      switch (response.auth_message_type) {
        case "secret":
          if (!passphraseSent) {
            return {
              phase: { kind: "authenticating", passphraseSent: true },
              send: { type: "post_auth_message_response", response: login.passphrase },
            };
          }
          return { phase: { kind: "asked", prompt: response.auth_message, secret: true } };
        case "visible":
          return { phase: { kind: "asked", prompt: response.auth_message, secret: false } };
        case "info":
        case "error":
          return {
            phase: { kind: "authenticating", passphraseSent },
            send: { type: "post_auth_message_response" },
            note: response.auth_message,
          };
      }
  }
};

/** The person's answer to an `asked` prompt. */
export const reply = (text: string): Step => ({
  phase: { kind: "authenticating", passphraseSent: true },
  send: { type: "post_auth_message_response", response: text },
});
