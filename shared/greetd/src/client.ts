import type { Processes } from "@domicile-desktop/sdk/desktop/processes";
import type { Subprocess, SystemError } from "@domicile-desktop/sdk/system";
import type { Result } from "@cprussin/option-result";

import { decode, encode, type Request, type Response } from "./protocol";

export type Greetd = {
  /** Send one request and wait for its response. Calls queue: greetd answers in order. */
  request: (request: Request) => Promise<Response>;
  close: () => void;
};

/**
 * greetd's socket through socat, since a shell page reaches sockets only
 * through a process. greetd names the socket in the greeter's
 * `GREETD_SOCK`, which the desktop's processes inherit.
 */
export const connectGreetd = async (spawn: Processes["spawn"]): Promise<Result<Greetd, SystemError>> =>
  (await spawn(["sh", "-c", 'exec socat - UNIX-CONNECT:"$GREETD_SOCK"'], { stdin: true })).map(over);

/**
 * End the greeter's login session once greetd has the session to start.
 * greetd starts it when the greeter exits, and otherwise waits 5 s before it
 * sends SIGTERM. This is how domicile's own Logout ends a desktop.
 */
export const leave = (spawn: Processes["spawn"]): Promise<unknown> =>
  spawn(["sh", "-c", 'exec loginctl terminate-session "$XDG_SESSION_ID"']);

/** The client over a process whose stdout and stdin are greetd's socket. */
export const over = (child: Pick<Subprocess, "stdout" | "write" | "kill">): Greetd => {
  const reader = child.stdout.getReader();
  let buffer: Uint8Array = new Uint8Array();
  const ready: Response[] = [];

  const next = async (): Promise<Response> => {
    while (ready.length === 0) {
      const { done, value } = await reader.read();
      if (done) {
        throw new Error("greetd closed the connection");
      }
      const joined = new Uint8Array(buffer.length + value.length);
      joined.set(buffer);
      joined.set(value, buffer.length);
      const { responses, rest } = decode(joined);
      ready.push(...responses);
      buffer = rest;
    }
    return ready.shift() as Response;
  };

  let last: Promise<unknown> = Promise.resolve();
  return {
    request: (request) => {
      const answered = last
        // The earlier request's caller hears its failure; this one only waits its turn.
        .catch(() => undefined)
        .then(() => {
          child.write(encode(request));
          return next();
        });
      last = answered;
      return answered;
    },
    close: () => child.kill(),
  };
};
