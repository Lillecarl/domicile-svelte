import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";

/**
 * A key's tap, through feedbackd: its theme and profile decide whether the
 * phone vibrates, so "quiet" or "silent" turns it off. A desk with no
 * feedbackd answers an error, which a tap ignores.
 */
export const tapFeedback = (dbus: Pick<Dbus, "call">): void => {
  dbus
    .call({
      bus: Bus.Session,
      destination: "org.sigxcpu.Feedback",
      path: "/org/sigxcpu/Feedback",
      interface: "org.sigxcpu.Feedback",
      member: "TriggerFeedback",
      signature: "ssa{sv}i",
      // -1: the event's own length.
      body: ["org.domicile.ScreenKeyboard", "button-pressed", {}, -1],
    })
    .catch(() => undefined);
};
