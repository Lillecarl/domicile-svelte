/**
 * What a finger held on an app's document does: it selects no text and opens
 * no context menu, so a long press is free for the app's own gestures. Fields
 * and what is marked `data-selectable` keep both, to edit and to copy.
 */

/** Where a held finger still selects and opens the context menu. */
export const SELECTABLE = 'input, textarea, [contenteditable]:not([contenteditable="false"]), [data-selectable]';

export const NO_TOUCH_SELECTION = `:root { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
:where(${SELECTABLE}), :where([data-selectable]) * { user-select: text; -webkit-user-select: text; }`;

/** Whether the context menu opens on `target`: a field or selectable text. */
export const keepsMenu = (target: unknown): boolean =>
  typeof target === "object" &&
  target !== null &&
  "closest" in target &&
  typeof target.closest === "function" &&
  target.closest(SELECTABLE) !== null;

/** Applies {@link NO_TOUCH_SELECTION} and the context menu rule to `doc`. */
export const noTouchSelection = (doc: Document = document): void => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(NO_TOUCH_SELECTION);
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  doc.addEventListener("contextmenu", (event) => {
    if (!keepsMenu(event.target)) {
      event.preventDefault();
    }
  });
};
