import { type Capturing, CapturingKind } from "@domicile-desktop/sdk/portal";

/** What apps record or control: a screen, a camera, the input. Agents are the agents item's. */
export const appCaptures = (portals: { readonly capturing: readonly Capturing[] | undefined }): Capturing[] =>
  (portals.capturing ?? []).filter(({ kind }) => kind !== CapturingKind.Agent);

/** What a capture does and who does it, such as "ScreenCast by obs". */
export const captureName = ({ kind, appId }: Capturing): string =>
  `${CapturingKind[kind]} by ${appId || "an application"}`;
