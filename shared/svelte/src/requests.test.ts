import { afterEach, beforeEach, expect, test } from "bun:test";

import { followRequests } from "./requests";

let taken: [string, boolean][];
let stop: () => void;

/** What the engine does as the shell sends the page to `#fragment`. */
const sent = (fragment: string) => {
  history.pushState(null, "", `#${fragment}`);
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
};
const start = () => {
  stop = followRequests((request, added) => taken.push([request, added]));
};

beforeEach(() => {
  taken = [];
  history.replaceState(null, "", location.pathname);
});
afterEach(() => stop());

test("the request the page was opened at comes at once, and leaves the address", () => {
  history.replaceState(1, "", "#sms:%2B46701");
  start();
  expect(taken).toEqual([["sms:+46701", false]]);
  expect(location.hash).toBe("");
  expect(history.state).toBe(1);
});

test("each later request comes, the same one twice too", () => {
  start();
  sent("sms:1");
  sent("sms:1");
  expect(taken).toEqual([
    ["sms:1", true],
    ["sms:1", true],
  ]);
});

test("a step in the page's own history is no request", () => {
  start();
  history.pushState(2, "", "#sms:1");
  window.dispatchEvent(new PopStateEvent("popstate", { state: 2 }));
  history.pushState(null, "", location.pathname);
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
  expect(taken).toEqual([]);
});
