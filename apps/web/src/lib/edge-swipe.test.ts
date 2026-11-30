import { describe, expect, it } from "vitest";
import { edgeOf, swipeIntent } from "./edge-swipe";

describe("edgeOf", () => {
  it("only the outer 24 px of each side count as an edge", () => {
    expect(edgeOf(3, 390)).toBe("left");
    expect(edgeOf(24, 390)).toBe("left");
    expect(edgeOf(25, 390)).toBeNull();
    expect(edgeOf(200, 390)).toBeNull();
    expect(edgeOf(380, 390)).toBe("right");
  });
});

describe("swipeIntent", () => {
  it("a horizontal drag of 50 px or more opens or closes", () => {
    expect(swipeIntent(80, 10)).toBe("open");
    expect(swipeIntent(-80, 10)).toBe("close");
  });

  it("short or mostly vertical drags (scrolling) do nothing", () => {
    expect(swipeIntent(30, 0)).toBeNull();
    expect(swipeIntent(60, 70)).toBeNull();
  });
});
