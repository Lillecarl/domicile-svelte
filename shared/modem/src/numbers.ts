/**
 * Phone numbers as people write them and as the network sends them: the same
 * number comes as "+46 70-123 45 67", "0701234567" and "+46701234567".
 */

/** Digits Android's PhoneNumberUtils.compare needs equal at the end to call two numbers one. */
const MIN_MATCH = 7;

/** `number` as dialled: digits, with a leading "+" for an international one; "00" is "+". */
export const dialable = (number: string): string => {
  const trimmed = number.trim();
  const digits = trimmed.replace(/[^\d*#]/g, "");
  if (trimmed.startsWith("+")) {
    return `+${digits}`;
  }
  return digits.startsWith("00") ? `+${digits.slice(2)}` : digits;
};

/** Whether `number` holds digits: a sender such as "Hallon" does not. */
export const isNumeric = (number: string): boolean => /^\+?[\d\s\-().*#]+$/.test(number.trim()) && /\d/.test(number);

/** Digits a national and an international spelling share at the end, in most plans. */
const KEY_DIGITS = 9;

/**
 * The key that groups one person's texts into one conversation: the last
 * digits, as a national and an international spelling share them. A sender
 * name is its own key.
 */
export const numberKey = (number: string): string => {
  if (!isNumeric(number)) {
    return number.trim().toLowerCase();
  }
  const digits = dialable(number).replace(/\D/g, "");
  return digits.slice(-KEY_DIGITS);
};

/** Whether `a` and `b` are the same number, spelled either way. */
export const sameNumber = (a: string, b: string): boolean => {
  if (!isNumeric(a) || !isNumeric(b)) {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  const x = dialable(a).replace(/\D/g, "");
  const y = dialable(b).replace(/\D/g, "");
  if (x === y) {
    return true;
  }
  const shorter = Math.min(x.length, y.length);
  if (shorter < MIN_MATCH) {
    return false;
  }
  // A national number drops the country code for a trunk "0": compare what
  // follows it, so 0701234567 is +46701234567.
  const national = (digits: string) => (digits.startsWith("0") ? digits.slice(1) : digits);
  const tail = Math.min(national(x).length, national(y).length);
  return national(x).slice(-tail) === national(y).slice(-tail) && tail >= MIN_MATCH;
};

/** A phone keypad's keys and the letters each stands for, in keypad order. */
export const KEYPAD: readonly (readonly [key: string, letters: string])[] = [
  ["1", ""],
  ["2", "abc"],
  ["3", "def"],
  ["4", "ghi"],
  ["5", "jkl"],
  ["6", "mno"],
  ["7", "pqrs"],
  ["8", "tuv"],
  ["9", "wxyz"],
  ["*", ""],
  ["0", "+"],
  ["#", ""],
];
