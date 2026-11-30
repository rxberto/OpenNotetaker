import { describe, expect, it } from "vitest";
import { appHeight, viewportGap } from "./viewport-gap";

const iphone = { screenW: 402, screenH: 874, landscape: false };

describe("viewportGap", () => {
  it("is zero in a normal browser tab", () => {
    expect(viewportGap({ ...iphone, standalone: false, fixedBottom: 812 })).toBe(0);
  });

  it("measures how far fixed bottom UI sits above the real edge", () => {
    expect(viewportGap({ ...iphone, standalone: true, fixedBottom: 812 })).toBe(62);
  });

  it("is zero when fixed elements already reach the edge", () => {
    expect(viewportGap({ ...iphone, standalone: true, fixedBottom: 874 })).toBe(0);
  });

  it("uses the short side of the screen in landscape", () => {
    expect(viewportGap({ ...iphone, landscape: true, standalone: true, fixedBottom: 402 })).toBe(0);
    expect(viewportGap({ ...iphone, landscape: true, standalone: true, fixedBottom: 380 })).toBe(
      22,
    );
  });

  it("never pushes UI off screen on an implausible read", () => {
    expect(viewportGap({ ...iphone, standalone: true, fixedBottom: 754 })).toBe(0);
    expect(viewportGap({ ...iphone, standalone: true, fixedBottom: 900 })).toBe(0);
    expect(viewportGap({ ...iphone, standalone: true, fixedBottom: 0 })).toBe(0);
  });
});

describe("appHeight (full-screen overlays in installed apps)", () => {
  it("covers the physical screen even when iOS reports a short viewport", () => {
    expect(appHeight({ standalone: true, screenW: 402, screenH: 874, landscape: false })).toBe(
      "max(100dvh, 874px)",
    );
    expect(appHeight({ standalone: true, screenW: 402, screenH: 874, landscape: true })).toBe(
      "max(100dvh, 402px)",
    );
  });
  it("is the plain dynamic viewport outside installed apps or with a bogus screen", () => {
    expect(appHeight({ standalone: false, screenW: 402, screenH: 874, landscape: false })).toBe(
      "100dvh",
    );
    expect(appHeight({ standalone: true, screenW: 0, screenH: 0, landscape: false })).toBe(
      "100dvh",
    );
  });
});
