/**
 * App-like gestures for the installed app (pure, unit-tested): a swipe that starts at the very
 * edge of the screen is ours, not the system's "go back" gesture.
 */
export const EDGE_PX = 24;
const MIN_DISTANCE_PX = 50;

export type Edge = "left" | "right" | null;

/** Which screen edge a touch starts on (null = the middle of the screen). */
export function edgeOf(x: number, width: number, edge = EDGE_PX): Edge {
  if (x <= edge) return "left";
  if (x >= width - edge) return "right";
  return null;
}

/** A mostly horizontal drag of at least 50 px: "open" (to the right) or "close" (to the left). */
export function swipeIntent(dx: number, dy: number): "open" | "close" | null {
  if (Math.abs(dx) < MIN_DISTANCE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx > 0 ? "open" : "close";
}

/** Taps on controls must still work, even right at the edge. */
export const INTERACTIVE =
  "a,button,input,textarea,select,label,[role=button],[role=slider],[contenteditable=true]";
