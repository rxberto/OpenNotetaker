/**
 * Installed iOS web apps (status bar `black-translucent`) can lay out `position: fixed` against a
 * viewport shorter than the screen, leaving bottom-anchored UI (sheets, backdrops, the composer,
 * the player) floating above a blank band. This returns how far the layout viewport falls short
 * of the physical screen, so those elements can reach the real bottom edge. Zero everywhere else.
 */
export const MAX_VIEWPORT_GAP = 120;

export function viewportGap(opts: {
  standalone: boolean;
  screenW: number;
  screenH: number;
  landscape: boolean;
  layoutH: number;
}): number {
  if (!opts.standalone || opts.layoutH <= 0) return 0;
  // iOS reports screen size in portrait regardless of orientation.
  const screenH = opts.landscape
    ? Math.min(opts.screenW, opts.screenH)
    : Math.max(opts.screenW, opts.screenH);
  const gap = Math.round(screenH - opts.layoutH);
  return gap > 0 && gap <= MAX_VIEWPORT_GAP ? gap : 0;
}
