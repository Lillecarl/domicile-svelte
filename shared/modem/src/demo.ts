/**
 * What the demo builds start with: a FakeModem and files in memory holding
 * contacts and logs. The numbers are in 070-174 06 05 to 070-174 06 99,
 * which PTS keeps for fiction: none of them is anyone's.
 */
import { CONTACTS } from "./contacts";
import { FakeModem } from "./fake";
import { CallOutcome, CALLS, MessageState, MESSAGES } from "./logs";
import { memoryFiles } from "./memory-files";

const ADA = "+46701740605";
const BO = "+46701740606";
const CILLA = "+46701740607";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const vcard = (name: string, number: string) =>
  ["BEGIN:VCARD", "VERSION:3.0", `FN:${name}`, `TEL;TYPE=cell:${number}`, "END:VCARD", ""].join("\r\n");

export const demo = () => {
  const modem = new FakeModem({ ims: true, imsSwitches: true });
  const files = memoryFiles({
    [`${CONTACTS}/demo/ada.vcf`]: vcard("Ada Lovelace", ADA),
    [`${CONTACTS}/demo/bo.vcf`]: vcard("Bo Ek", BO),
    [MESSAGES]: JSON.stringify([
      {
        id: "d1",
        number: ADA,
        text: "Are we still on for lunch?",
        at: ago(60 * 26),
        state: MessageState.Received,
        read: true,
      },
      {
        id: "d2",
        number: ADA,
        text: "Yes! 12 at the usual place.",
        at: ago(60 * 25),
        state: MessageState.Sent,
        read: true,
      },
      {
        id: "d3",
        number: BO,
        text: "Your parcel is at the door",
        at: ago(42),
        state: MessageState.Received,
        read: false,
      },
      {
        id: "d4",
        number: "Hallon",
        text: "Welcome to Hallon!",
        at: ago(60 * 24 * 3),
        state: MessageState.Received,
        read: true,
      },
    ]),
    [CALLS]: JSON.stringify([
      { id: "c1", number: ADA, incoming: true, at: ago(90), outcome: CallOutcome.Answered, seconds: 312 },
      { id: "c2", number: CILLA, incoming: true, at: ago(30), outcome: CallOutcome.Missed, seconds: 0 },
      { id: "c3", number: BO, incoming: false, at: ago(10), outcome: CallOutcome.Unanswered, seconds: 0 },
    ]),
  });
  return { modem, files, numbers: { ADA, BO, CILLA } };
};
