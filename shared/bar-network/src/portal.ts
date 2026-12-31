/**
 * Shows a captive portal's sign-in page while the desk is on a network that
 * has one. Ported from manganese's portal-sign-in.ts.
 */
import type { Option, Result } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { type Link, LinkKind, type Network } from "@domicile-desktop/system-network/network";
import { after, failed } from "@domicile-svelte/svelte";

/** How long to wait between checks while the sign-in page shows. */
const RECHECK_MS = 3000;

/** The longest wait after checks that got no answer, which double from `RECHECK_MS`. */
const MOST_PATIENCE_MS = 60_000;

export type FollowOptions = {
  /** Calls `on` with each reading of the network; returns what stops it. */
  watch: (on: (network: Result<Network, SystemError>) => void) => () => void;
  /** Where to sign in, or `None` for a network with no portal. */
  check: () => Promise<Result<Option<string>, SystemError>>;
  /** Called with the sign-in page to show and the network it is for, or `undefined` to hide it. */
  show: (url: string | undefined, network?: string) => void;
  /** Hears a check that got no answer. */
  report: (error: SystemError) => void;
  /** How long to wait before the next check while the sign-in page shows; 3 s unless given. */
  recheck?: () => number;
  /** Calls `then` after `ms`; returns what cancels it. */
  wait?: (ms: number, then: () => void) => () => void;
};

export type PortalWatch = {
  /** Check now instead of at the end of the wait, as `recheck` may have a shorter one from here on. */
  again: () => void;
  /** The user closed the sign-in page: stop checking until the next network. */
  dismiss: () => void;
  stop: () => void;
};

/**
 * Checks each network the desk joins for a captive portal, once on joining,
 * so a change of signal does not check again. While the page shows the check
 * repeats, and the page hides once the portal lets the desk through or the
 * desk leaves. A check that gets no answer repeats too, each wait twice the
 * last, up to a minute.
 */
export const followPortals = ({
  watch,
  check,
  show,
  report,
  recheck = () => RECHECK_MS,
  wait = after,
}: FollowOptions): PortalWatch => {
  // Set only between two checks.
  let cancel: (() => void) | undefined;
  let name: string | undefined;
  let label: string | undefined;
  // Counts networks joined, so a check for one left behind is ignored.
  let round = 0;
  let shown = false;

  const forget = () => {
    round += 1;
    cancel?.();
    cancel = undefined;
  };

  const hide = () => {
    if (shown) {
      shown = false;
      show(undefined);
    }
  };

  const later = (ms: number, asked: number, unanswered: number) => {
    cancel = wait(ms, () => {
      cancel = undefined;
      run(asked, unanswered);
    });
  };

  const run = (asked: number, unanswered: number) => {
    check()
      .then((checked) => {
        if (asked !== round) {
          return;
        }
        checked.match({
          Err: (error) => {
            report(error);
            later(Math.min(RECHECK_MS * 2 ** unanswered, MOST_PATIENCE_MS), asked, unanswered + 1);
          },
          Ok: (portal) =>
            portal.match({
              None: hide,
              Some: (url) => {
                if (!shown) {
                  shown = true;
                  show(url, label);
                }
                later(recheck(), asked, 0);
              },
            }),
        });
      })
      .catch(failed("[network] checking for a captive portal:"));
  };

  const unwatch = watch((reading) =>
    reading.match({
      // A failed reading is the bar item's to show; the joined network stays.
      Err: () => undefined,
      Ok: ({ link }) => {
        const now = nameOf(link);
        if (now !== name) {
          name = now;
          label = labelOf(link);
          forget();
          hide();
          if (now !== undefined) {
            run(round, 0);
          }
        }
      },
    }),
  );

  return {
    again: () => {
      if (cancel !== undefined) {
        forget();
        run(round, 0);
      }
    },
    dismiss: () => {
      forget();
      shown = false;
    },
    stop: () => {
      forget();
      unwatch();
    },
  };
};

/** What a person calls the network `link` is on. */
const labelOf = (link: Link): string | undefined => {
  switch (link.kind) {
    case LinkKind.None:
      return undefined;
    case LinkKind.Wifi:
      return link.ssid;
    case LinkKind.Wired:
    case LinkKind.Other:
      return link.name;
  }
};

/** Which network `link` is, or `undefined` for none. */
const nameOf = (link: Link): string | undefined => {
  switch (link.kind) {
    case LinkKind.None:
      return undefined;
    case LinkKind.Wifi:
      return `wifi:${link.ssid}`;
    case LinkKind.Wired:
    case LinkKind.Other:
      return `${LinkKind[link.kind]}:${link.name}`;
  }
};
