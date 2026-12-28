/** The most steps a slider marks; past it the steps are too close to tell apart, as a volume's are. */
export const MOST_MARKS = 12;

/**
 * The values a slider marks: one at each step from `min` to `max`, or none
 * for a continuous slider, with too many steps to count or no step at all.
 */
export const marksOf = (min: number, max: number, step: number | "any"): number[] => {
  if (step === "any" || !(step > 0) || !(max > min)) {
    return [];
  }
  const steps = Math.round((max - min) / step);
  if (steps > MOST_MARKS || Math.abs(min + steps * step - max) > step / 1000) {
    return [];
  }
  // Each from min, not by adding up, so 0.1 steps do not drift.
  return Array.from({ length: steps + 1 }, (_, at) => Number((min + at * step).toPrecision(12)));
};
