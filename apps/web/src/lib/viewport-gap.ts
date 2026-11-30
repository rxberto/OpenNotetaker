/**
 * Installed iOS web apps (status bar `black-translucent`) can anchor `position: fixed; bottom: 0`
 * above the physical bottom edge, leaving bottom UI (sheets, backdrops, composer, player) floating
 * over a blank band. We measure where a fixed `bottom: 0` probe really lands and compare it with
 * the screen height; the difference is how far that UI must be pushed down. Zero everywhere else,
 * and zero for anything implausible, so a wrong read can never push UI off screen.
 */
export const MAX_VIEWPORT_GAP = 80;

export function viewportGap(opts: {
  standalone: boolean;
  screenW: number;
  screenH: number;
  landscape: boolean;
  /** `getBoundingClientRect().top` of a zero-height fixed element with `bottom: 0`. */
  fixedBottom: number;
}): number {
  if (!opts.standalone || opts.fixedBottom <= 0) return 0;
  // iOS reports the screen size in portrait regardless of orientation.
  const screenH = opts.landscape
    ? Math.min(opts.screenW, opts.screenH)
    : Math.max(opts.screenW, opts.screenH);
  const gap = Math.round(screenH - opts.fixedBottom);
  return gap > 0 && gap <= MAX_VIEWPORT_GAP ? gap : 0;
}

/**
 * Height for full-screen overlays in an installed app: never shorter than the physical screen
 * (iOS can report a short viewport on cold launch), never shorter than the dynamic viewport.
 */
export function appHeight(opts: {
  standalone: boolean;
  screenW: number;
  screenH: number;
  landscape: boolean;
}): string {
  if (!opts.standalone) return "100dvh";
  const screenH = opts.landscape
    ? Math.min(opts.screenW, opts.screenH)
    : Math.max(opts.screenW, opts.screenH);
  return screenH > 0 ? `max(100dvh, ${Math.round(screenH)}px)` : "100dvh";
}
