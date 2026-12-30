// The keyboard's measured defaults that settings may change. Plain values, so
// the shell's options module can read them without the keyboard's components.

/**
 * What any correction costs on top of its slips: the typed letters are more
 * likely right than not. Measured with `pynix task eval-keyboard --correct`
 * (domicile-svelte#104): at 0, corrections took the strip from completions of
 * correctly typed starts (3 letters: 64.5 % to 53.7 % top 3 in English); at
 * 0.6 they cost at most 0.3 points there, and still recover 71–94 % of one
 * slip typed whole; at 1.0, 1–2 points less of those.
 */
export const CORRECTION = 0.6;

/** The settings' names for how readily corrections are offered. */
export const CORRECTION_STRENGTHS = ["cautious", "balanced", "eager"] as const;
export type CorrectionStrength = (typeof CORRECTION_STRENGTHS)[number];

/**
 * Each strength's {@link CORRECTION} cost (domicile-svelte#153). Eager, at
 * 0.3, recovers 1.3–1.4 points more of a slip typed whole than balanced, and
 * costs 2.2–3.5 points of correct starts with 3 letters typed.
 */
export const CORRECTION_COSTS: Readonly<Record<CorrectionStrength, number>> = {
  cautious: 1.0,
  balanced: CORRECTION,
  eager: 0.3,
};

/** Typed words shorter than this get no corrections: a short slip has too many readings. */
export const CORRECT_FROM = 3;
