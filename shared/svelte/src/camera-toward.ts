/** Which way a camera looks, in `facingMode`'s words. */
export type Facing = "environment" | "user";

/** By its name, such as WirePlumber's "Built-in Back Camera"; undefined for one that does not say. */
export const facingOf = (label: string): Facing | undefined =>
  /\b(?:back|rear)\b/iu.test(label) ? "environment" : /\bfront\b/iu.test(label) ? "user" : undefined;

type Cameras = Pick<MediaDevices, "enumerateDevices" | "getUserMedia">;

/**
 * A camera that looks `facing`, or any if none says that it does.
 *
 * The engine gets its cameras from PipeWire, which does not tell it their
 * direction, and lists them in no fixed order: `facingMode` alone opens either.
 * The names are there only once the page may use a camera, so the first open
 * can be of the wrong one, and is then done again.
 */
export const cameraToward = async (
  facing: Facing,
  video: MediaTrackConstraints,
  cameras: Cameras = navigator.mediaDevices,
): Promise<MediaStream> => {
  const named = async () =>
    (await cameras.enumerateDevices()).find(
      ({ kind, label, deviceId }) => kind === "videoinput" && deviceId !== "" && facingOf(label) === facing,
    );
  const open = (by: MediaTrackConstraints) => cameras.getUserMedia({ video: { ...video, ...by }, audio: false });

  const known = await named();
  if (known !== undefined) return open({ deviceId: { exact: known.deviceId } });
  const opened = await open({ facingMode: facing });
  const looks = facingOf(opened.getVideoTracks()[0]?.label ?? "");
  const right = looks === undefined || looks === facing ? undefined : await named();
  if (right === undefined) return opened;
  for (const track of opened.getTracks()) track.stop();
  return open({ deviceId: { exact: right.deviceId } });
};
