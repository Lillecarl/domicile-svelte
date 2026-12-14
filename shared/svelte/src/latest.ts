/**
 * Latest wins: each `take()` answers a check that stays true only until the
 * next `take()`. An await that resumes after a newer request, or after the
 * user acted, checks it before it writes, so an old answer never lands over
 * a newer state.
 */
export class Latest {
  #turn = 0;

  take(): () => boolean {
    this.#turn += 1;
    const mine = this.#turn;
    return () => mine === this.#turn;
  }
}
