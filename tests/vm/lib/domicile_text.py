"""Scripts for a shell's page that find text the text size setting breaks, or does not reach."""

from __future__ import annotations

from typing import Final

_DRAWN: Final = """
  const nameOf = (el) => el.localName + [...el.classList].filter((c) => !c.startsWith("svelte-")).map((c) => "." + c).join("");
  const drawn = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node.textContent.trim();
    const el = node.parentElement;
    if (!text || !el || el.closest(".visually-hidden, script, style")) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) drawn.push({ text: text.slice(0, 28), el, box });
  }
"""

CROWDED: Final = (
    "(() => {"
    + _DRAWN
    + """
  const faults = [];
  const seen = [];
  const hides = (v) => v === "hidden" || v === "clip";
  const scrolls = (v) => v === "auto" || v === "scroll";
  for (const { text, el, box } of drawn) {
    const size = parseFloat(getComputedStyle(el).fontSize);
    const label = `"${text}" ${nameOf(el)} ${size}px`;
    let shortened = false;
    for (let at = el; at && at !== document.documentElement; at = at.parentElement) {
      const style = getComputedStyle(at);
      const edge = at.getBoundingClientRect();
      if (scrolls(style.overflowX) || scrolls(style.overflowY)) break;
      // A shortened line says so with its ellipsis; a clamp hides whole lines.
      const clamped = style.webkitLineClamp !== "none";
      if (!clamped && hides(style.overflowY) && (box.top < edge.top - 2 || box.bottom > edge.bottom + 2)) {
        faults.push(`cut high: ${label} by ${nameOf(at)}`);
        break;
      }
      shortened ||= hides(style.overflowX) && style.textOverflow === "ellipsis";
      if (!shortened && hides(style.overflowX) && box.right > edge.right + 1) {
        faults.push(`cut wide: ${label} by ${nameOf(at)}`);
        break;
      }
      const wide = !shortened && (box.left < edge.left - 1 || box.right > edge.right + 1);
      const high = !clamped && (box.top < edge.top - 3 || box.bottom > edge.bottom + 3);
      if (at.localName === "button" && (wide || high)) {
        faults.push(`out of ${nameOf(at)}: ${label}`);
        break;
      }
    }
    // What an ellipsis or a clamp hides lies on nothing, so only what a finger there would meet.
    const top = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    const whole = getComputedStyle(el).textOverflow !== "ellipsis" && getComputedStyle(el).webkitLineClamp === "none";
    if (whole && top && (el.contains(top) || top.contains(el))) seen.push({ text, el, box, size });
  }
  seen.forEach((a, at) => {
    for (const b of seen.slice(at + 1)) {
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (wide > 2 && high > 0.35 * Math.min(a.size, b.size))
        faults.push(`overlap: "${a.text}" ${nameOf(a.el)}, "${b.text}" ${nameOf(b.el)}`);
    }
  });
  for (const el of document.querySelectorAll("*")) {
    // A row of cards snaps: it is there to be swiped.
    const style = getComputedStyle(el);
    if (scrolls(style.overflowX) && style.scrollSnapType === "none" && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && el.checkVisibility())
      faults.push(`scrolls sideways: ${nameOf(el)} ${el.scrollWidth} > ${el.clientWidth}`);
  }
  return [...new Set(faults)];
})()"""
)
"""Each text that is cut, sticks out of its button or lies on another, and each box that scrolls sideways."""

UNSCALED: Final = (
    "(() => {"
    + _DRAWN
    + """
  const root = document.documentElement.style;
  const worn = root.getPropertyValue("--ui-text-scale");
  const sizes = (scale) => {
    root.setProperty("--ui-text-scale", scale);
    return drawn.map(({ el }) => parseFloat(getComputedStyle(el).fontSize));
  };
  const own = sizes("1");
  const grown = sizes("1.5");
  root.setProperty("--ui-text-scale", worn);
  // A letter of Latin or a digit: an icon's glyph takes --ui-icon.
  const words = /[a-z0-9]/i;
  return [...new Set(
    drawn
      .map(({ text, el }, at) => ({ text, el, own: own[at], grown: grown[at] }))
      .filter(({ text, el, own, grown }) => grown === own && own < 32 && words.test(text) && !el.closest(".fixed-text"))
      .map(({ text, el, own }) => `"${text}" ${nameOf(el)} ${own}px`),
  )];
})()"""
)
"""Each text under 32px that stays as large when the factor grows, and is not ``.fixed-text``."""
