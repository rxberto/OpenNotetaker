import { describe, expect, it } from "vitest";
import { viewportGap } from "./viewport-gap";

const iphone = { screenW: 402, screenH: 874, landscape: false };

describe("viewportGap", () => {
  it("is zero in a normal browser tab", () => {
    expect(viewportGap({ ...iphone, standalone: false, layoutH: 812 })).toBe(0);
  });

  it("measures the band an installed app loses at the bottom", () => {
    expect(viewportGap({ ...iphone, standalone: true, layoutH: 812 })).toBe(62);
  });

  it("is zero when the layout viewport already fills the screen", () => {
    expect(viewportGap({ ...iphone, standalone: true, layoutH: 874 })).toBe(0);
  });

  it("uses the short side of the screen in landscape", () => {
    expect(viewportGap({ ...iphone, landscape: true, standalone: true, layoutH: 402 })).toBe(0);
    expect(viewportGap({ ...iphone, landscape: true, standalone: true, layoutH: 380 })).toBe(22);
  });

  it("ignores implausible values (desktop windows, bad reads)", () => {
    expect(viewportGap({ ...iphone, standalone: true, layoutH: 500 })).toBe(0);
    expect(viewportGap({ ...iphone, standalone: true, layoutH: 0 })).toBe(0);
  });
});
