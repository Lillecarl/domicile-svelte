import type { Box } from "./columns";
import { clampPan, panTo, type Size, turned, zoomFor } from "./overview";

/**
 * The overview's camera: how small it draws what it shows, and where it
 * looks, across and down, in the page's coordinates.
 */
export class Camera {
  readonly #bounds: () => Box;
  readonly #view: () => Size;
  #wanted = $state(0);
  #wantedDown = $state(0);
  readonly zoom: number;
  readonly pan: number;
  readonly panDown: number;
  /** Where what the camera looks at is drawn, down from the room's top. */
  readonly top: number;

  /**
   * `bounds` is what the overview shows, `view` the screen it is drawn on.
   * `zoom`, when given, is shared with other screens' cameras instead of fit
   * to `bounds`.
   */
  constructor(bounds: () => Box, view: () => Size, zoom?: () => number) {
    this.#bounds = bounds;
    this.#view = view;
    this.zoom = $derived(zoom === undefined ? zoomFor(bounds(), view()) : zoom());
    this.pan = $derived(clampPan(this.#wanted, bounds(), view(), this.zoom));
    this.panDown = $derived(clampPan(this.#wantedDown, turned(bounds()), turned(view()), this.zoom));
    this.top = $derived(view().height / 2 - this.zoom * this.panDown);
  }

  /** Looks at `x`, `y`. */
  center(x: number, y: number) {
    this.#wanted = x;
    this.#wantedDown = y;
  }

  /** Looks far enough to show `box`. */
  lookAt(box: Box) {
    const view = this.#view();
    this.#wanted = panTo(this.pan, box, view, this.zoom);
    this.#wantedDown = panTo(this.panDown, turned(box), turned(view), this.zoom);
  }

  /** Pans by a wheel; up and down only where what is shown reaches further than the view. */
  wheel({ deltaX, deltaY }: Pick<WheelEvent, "deltaX" | "deltaY">) {
    const bounds = this.#bounds();
    const view = this.#view();
    const tall = bounds.height * this.zoom > view.height;
    this.#wanted = clampPan(this.pan + (deltaX || (tall ? 0 : deltaY)) / this.zoom, bounds, view, this.zoom);
    if (tall) {
      this.#wantedDown = clampPan(this.panDown + deltaY / this.zoom, turned(bounds), turned(view), this.zoom);
    }
  }
}
