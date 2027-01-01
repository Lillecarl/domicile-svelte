/**
 * What a browser window's pages ask: dialogs, sign-ins, prompts, an app for
 * a link, devices, permissions and pickers. Each is answered over the page,
 * and the keyboard goes back to the page once it is.
 */

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import {
  WEBVIEW_DEVICE_REQUEST_CHANGE_EVENT,
  WEBVIEW_DEVICE_REQUEST_EVENT,
  WEBVIEW_DEVICE_REQUEST_WITHDRAWN_EVENT,
  WEBVIEW_DIALOG_EVENT,
  WEBVIEW_DIALOG_WITHDRAWN_EVENT,
  WEBVIEW_EXTERNAL_APP_EVENT,
  WEBVIEW_EXTERNAL_APP_WITHDRAWN_EVENT,
  WEBVIEW_IDENTITY_EVENT,
  WEBVIEW_IDENTITY_WITHDRAWN_EVENT,
  WEBVIEW_PERMISSION_REQUEST_EVENT,
  WEBVIEW_PERMISSION_REQUEST_WITHDRAWN_EVENT,
  WEBVIEW_PICKER_EVENT,
  WEBVIEW_PICKER_WITHDRAWN_EVENT,
  WEBVIEW_PROMPT_EVENT,
  WEBVIEW_PROMPT_WITHDRAWN_EVENT,
  WEBVIEW_SIGN_IN_EVENT,
  WEBVIEW_SIGN_IN_WITHDRAWN_EVENT,
} from "@domicile-desktop/sdk/webview-element";

import { type Ask, dialogAsk } from "./ask";
import { deviceAsk } from "./device";
import { type Grants, granted, keepsAnswers, PermissionGrants, remember } from "./grants.svelte";
import { appIn, externalAppAsk } from "./external-app";
import type { Request } from "./Permission.svelte";
import { asksTo } from "./permissions";
import { promptAsk } from "./prompt";
import { identityAsk, signInAsk } from "./sign-in";
import { failed } from "@domicile-svelte/svelte";

/** What an ask is answered to: one of the window's pages, through the event it asked with, or its app. */
export type Asker = { readonly target: EventTarget | null };
export type Heard<Name> = Name extends keyof HTMLElementEventMap ? HTMLElementEventMap[Name] : Event;
/** Listens to the window's views for `name` until they go. */
export type Hears = <Name extends string>(name: Name, heard: (event: Heard<Name>) => void) => void;

export type AskingHost = {
  /** Whether the window's page or what is drawn over it has the keyboard. */
  hasKeyboard: () => boolean;
  /** Gives the keyboard back to the page, if `had`. */
  regain: (had: boolean) => void;
  focus: () => void;
};

export class Asking {
  /** A permission the page asks for. */
  request = $state.raw<Request>();
  /** What the page asks, oldest first; the engine sends one of a kind at a time. */
  queue = $state.raw<readonly { kind: string; event: Asker; ask: Ask }[]>([]);
  picking = $state.raw<DomicilePickerEvent>();
  readonly #host: AskingHost;
  readonly #processes: Domicile["processes"];
  readonly #grants: PermissionGrants;
  // What the user allowed pages the browser keeps no answer for, while the window lives.
  #allowed: Grants = new Map();

  constructor(
    host: AskingHost,
    processes: Domicile["processes"],
    /** What the shell grants an origin ahead, which it then allows with no prompt. */
    grants: PermissionGrants = new PermissionGrants(),
  ) {
    this.#host = host;
    this.#processes = processes;
    this.#grants = grants;
  }

  /** Asks `ask`, in the place of any other of its kind and page. */
  ask(kind: string, event: Asker, ask: Ask) {
    const next = { kind, event, ask };
    this.queue = this.queue.some((each) => each.event === event)
      ? this.queue.map((each) => (each.event === event ? next : each))
      : [...this.queue.filter((each) => each.kind !== kind || each.event.target !== event.target), next];
  }

  /** Takes back what `target` asked of `kind`. */
  withdraw(kind: string, { target }: Asker) {
    const had = this.#host.hasKeyboard();
    this.queue = this.queue.filter((each) => each.kind !== kind || each.event.target !== target);
    this.#host.regain(had);
  }

  picked(answer: () => void) {
    const had = this.#host.hasKeyboard();
    try {
      answer();
    } catch (error) {
      console.error("[windows] picker", error);
    }
    this.picking = undefined;
    this.#host.regain(had);
  }

  answered(event: Asker, answer: () => void) {
    const had = this.#host.hasKeyboard();
    // Still asked while it is answered: the answer reads it.
    try {
      answer();
    } catch (error) {
      // Its page went meanwhile.
      console.error("[windows] answer", error);
    }
    this.queue = this.queue.filter((each) => each.event !== event);
    this.#host.regain(had);
  }

  /** Forgets every ask: a view that goes hears of no more, and the browser asks the next one again. */
  clear() {
    this.request = undefined;
    this.queue = [];
    this.picking = undefined;
  }

  /** Hears what a view's pages ask. */
  hear(hears: Hears) {
    // Unclaimed, the engine answers no.
    hears(WEBVIEW_DIALOG_EVENT, (event) => {
      const ask = dialogAsk(event);
      if (ask !== undefined) {
        event.preventDefault();
        this.ask("dialog", event, ask);
      }
    });
    hears(WEBVIEW_DIALOG_WITHDRAWN_EVENT, (event) => this.withdraw("dialog", event));
    hears(WEBVIEW_PICKER_EVENT, (event) => {
      event.preventDefault();
      this.picking = event;
    });
    hears(WEBVIEW_PICKER_WITHDRAWN_EVENT, (event) => {
      if (this.picking?.target === event.target) {
        this.picked(() => undefined);
      }
    });
    hears(WEBVIEW_SIGN_IN_EVENT, (event) => {
      event.preventDefault();
      this.ask("sign-in", event, signInAsk(event));
    });
    hears(WEBVIEW_SIGN_IN_WITHDRAWN_EVENT, (event) => this.withdraw("sign-in", event));
    hears(WEBVIEW_IDENTITY_EVENT, (event) => {
      event.preventDefault();
      this.ask("identity", event, identityAsk(event));
    });
    hears(WEBVIEW_IDENTITY_WITHDRAWN_EVENT, (event) => this.withdraw("identity", event));
    hears(WEBVIEW_PROMPT_EVENT, (event) => {
      const ask = promptAsk(event);
      if (ask !== undefined) {
        event.preventDefault();
        this.ask("prompt", event, ask);
      }
    });
    hears(WEBVIEW_PROMPT_WITHDRAWN_EVENT, (event) => this.withdraw("prompt", event));
    let link: Event | undefined;
    hears(WEBVIEW_EXTERNAL_APP_EVENT, (event) => {
      event.preventDefault();
      link = event;
      this.#processes
        .run(["domicile", "open", "--which", event.url])
        .then((ran) =>
          ran.match({
            Ok: appIn,
            Err: failed("[windows] what opens", event.url),
          }),
        )
        .then((app) => {
          if (link === event) {
            this.ask("external-app", event, externalAppAsk(event, app));
          }
        })
        .catch(failed("[windows] what opens", event.url));
    });
    hears(WEBVIEW_EXTERNAL_APP_WITHDRAWN_EVENT, (event) => {
      if (link?.target === event.target) {
        link = undefined;
      }
      this.withdraw("external-app", event);
    });
    let devices: DomicileDeviceRequestEvent | undefined;
    hears(WEBVIEW_DEVICE_REQUEST_EVENT, (event) => {
      event.preventDefault();
      devices = event;
      this.ask("device", event, deviceAsk(event));
    });
    hears(WEBVIEW_DEVICE_REQUEST_CHANGE_EVENT, () => {
      const event = devices;
      if (event !== undefined && this.queue.some((each) => each.event === event)) {
        this.ask("device", event, deviceAsk(event));
      }
    });
    hears(WEBVIEW_DEVICE_REQUEST_WITHDRAWN_EVENT, (event) => this.withdraw("device", event));
    // The browser sends one at a time. Unclaimed, the page gets nothing.
    hears(WEBVIEW_PERMISSION_REQUEST_EVENT, (event) => {
      const asks = asksTo(event.permissions);
      if (asks === undefined) {
        return;
      }
      event.preventDefault();
      if (
        this.#grants.allows(event.origin, event.permissions) ||
        granted(this.#allowed, event.origin, event.permissions)
      ) {
        event.allow();
        return;
      }
      const answering = (answer: () => void) => () => {
        this.request = undefined;
        answer();
        this.#host.focus();
      };
      this.request = {
        // An app's origin is a hash, which tells nobody who asks.
        site: this.#grants.nameOf(event.origin) ?? event.origin.replace(/^https:\/\//u, ""),
        asks,
        allow: answering(() => {
          if (!keepsAnswers(event.origin)) {
            this.#allowed = remember(this.#allowed, event.origin, event.permissions);
          }
          event.allow();
        }),
        deny: answering(() => event.deny()),
        dismiss: answering(() => event.dismiss()),
      };
    });
    hears(WEBVIEW_PERMISSION_REQUEST_WITHDRAWN_EVENT, () => {
      this.request = undefined;
    });
  }
}
