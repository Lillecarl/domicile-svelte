import { Ok } from "@cprussin/option-result";
import { Bus, type DbusCall } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import { setFeedbackProfile } from "./feedback";

test("a profile is feedbackd's Profile property, set as a string variant", () => {
  const sent: DbusCall[] = [];
  setFeedbackProfile(
    {
      call: (call) => {
        sent.push(call);
        return Promise.resolve(Ok({ signature: "", body: [] }));
      },
    },
    "silent",
  );
  expect(sent).toEqual([
    {
      bus: Bus.Session,
      destination: "org.sigxcpu.Feedback",
      path: "/org/sigxcpu/Feedback",
      interface: "org.freedesktop.DBus.Properties",
      member: "Set",
      signature: "ssv",
      body: ["org.sigxcpu.Feedback", "Profile", { signature: "s", value: "silent" }],
    },
  ]);
});
