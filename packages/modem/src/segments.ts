/**
 * How many SMS a text takes (3GPP TS 23.038 and 23.040). A text in the GSM
 * 7-bit alphabet fits 160 characters in one SMS, 153 a part once split; any
 * other character makes the whole text UCS-2, 70 and 67.
 */

const BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
/** Each takes two septets: an escape, then the character. */
const EXTENSION = "^{}\\[~]|€\f";

export type Segments = {
  /** SMS the text takes. */
  parts: number;
  /** Characters left in the last part. */
  left: number;
  gsm: boolean;
};

export const segments = (text: string): Segments => {
  let septets = 0;
  let gsm = true;
  for (const char of text) {
    if (BASIC.includes(char)) {
      septets += 1;
    } else if (EXTENSION.includes(char)) {
      septets += 2;
    } else {
      gsm = false;
      break;
    }
  }
  // UCS-2 counts UTF-16 code units: an emoji takes two.
  const [used, single, part] = gsm ? [septets, 160, 153] : [text.length, 70, 67];
  if (used <= single) {
    return { parts: used === 0 ? 0 : 1, left: single - used, gsm };
  }
  const parts = Math.ceil(used / part);
  return { parts, left: parts * part - used, gsm };
};
