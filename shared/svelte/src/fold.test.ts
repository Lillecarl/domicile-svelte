import { expect, test } from "bun:test";

import { fold } from "./fold";

test("drops diacritics, ligatures and case", () => {
  expect(fold("Kärnan ÅSA Öberg")).toBe("karnan asa oberg");
  expect(fold("Søren Ærø")).toBe("soren aero");
  expect(fold("ﬁnd")).toBe("find");
});
