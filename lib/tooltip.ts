type Box = { left: number; top: number; width: number; height: number };
const GAP = 8;
const EDGE = 8;

/** Under the control when there is room, above it otherwise, and never past a screen edge. */
export function tipPosition(control: Box, tip: { width: number; height: number }, view: { width: number; height: number }) {
  const below = control.top + control.height + GAP;
  const top = below + tip.height + EDGE <= view.height ? below : Math.max(EDGE, control.top - GAP - tip.height);
  const centred = control.left + control.width / 2 - tip.width / 2;
  return { left: Math.round(Math.max(EDGE, Math.min(centred, view.width - tip.width - EDGE))), top: Math.round(top) };
}

/** A control needs a tooltip when it shows only an icon (a small count beside it is fine). */
export function needsTip(text: string, hasIcon: boolean) {
  return hasIcon && /^\s*\d*\s*$/.test(text);
}
