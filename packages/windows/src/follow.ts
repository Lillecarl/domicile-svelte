/**
 * A gesture the view follows: what it shows moves with the fingers, and the
 * change it stands for is made, or not, when they let go.
 */
export type Follower = {
  /** How far the gesture went its way, in whole steps; less than 0 back past its start. */
  update: (progress: number) => void;
  /** It ended, going `velocity` steps a millisecond; a canceled one changes nothing. */
  end: (velocity: number, canceled: boolean) => void;
};

// How far ahead a let-go gesture is carried by its speed, as niri's swipes
// are: a flick goes the whole step.
const CARRY_MS = 200;
// How far past a step that is not there the view still follows.
const BEYOND = 0.15;

/** The whole step a gesture lands on: -1, 0 or 1, of those `allowed`. */
export const landing = (
  progress: number,
  velocity: number,
  allowed: { back: boolean; ahead: boolean } = { back: true, ahead: true },
): -1 | 0 | 1 => {
  const step = Math.round(progress + velocity * CARRY_MS);
  if (step >= 1 && allowed.ahead) {
    return 1;
  }
  if (step <= -1 && allowed.back) {
    return -1;
  }
  return 0;
};

/** Where the view goes for `progress`: up to a step each way, and only a little toward one that is not there. */
export const followed = (progress: number, allowed: { back: boolean; ahead: boolean }): number => {
  const most = allowed.ahead ? 1 : BEYOND;
  const least = allowed.back ? -1 : -BEYOND;
  return Math.max(least, Math.min(most, progress));
};
