import { expect, test } from "bun:test";

import { allowPinchZoom } from "./pinch-zoom";

/** A page a test magnifies. */
const page = () => {
  const root = { style: { touchAction: "" } } as unknown as HTMLElement;
  const viewport = { scale: 1, onresize: null } as unknown as { scale: number; onresize: (() => void) | null };
  const allow = (allowed: boolean) => allowPinchZoom(root, allowed, viewport as unknown as VisualViewport);
  const scaled = (scale: number) => {
    viewport.scale = scale;
    viewport.onresize?.();
  };
  return { allow, scaled, action: () => root.style.touchAction };
};

test("a pinch magnifies only where it is allowed", () => {
  const { allow, action } = page();
  allow(false);
  expect(action()).toBe("pan-x pan-y");
  allow(true);
  expect(action()).toBe("");
});

test("a magnified page keeps the pinch until it is back at its own size", () => {
  const { allow, scaled, action } = page();
  allow(true);
  scaled(2.2);
  allow(false);
  expect(action()).toBe("");
  scaled(1.4);
  expect(action()).toBe("");
  scaled(1);
  expect(action()).toBe("pan-x pan-y");
});

test("allowed again, a page back at its own size stays free", () => {
  const { allow, scaled, action } = page();
  allow(false);
  allow(true);
  scaled(1);
  expect(action()).toBe("");
});
