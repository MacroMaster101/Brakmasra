import { describe, expect, it } from "vitest";
import { needsTip, tipPosition } from "@/lib/tooltip";

const tip = { width: 120, height: 34 };
const view = { width: 375, height: 800 };

describe("tooltips", () => {
  it("names icon-only controls, with or without a count, and leaves worded ones alone", () => {
    expect(needsTip("", true)).toBe(true); expect(needsTip("3", true)).toBe(true);
    expect(needsTip("Add to cart", true)).toBe(false); expect(needsTip("", false)).toBe(false);
  });
  it("sits centred under the control", () => {
    expect(tipPosition({ left: 150, top: 20, width: 40, height: 40 }, tip, view)).toEqual({ left: 110, top: 68 });
  });
  it("moves above near the bottom and never leaves the screen", () => {
    expect(tipPosition({ left: 340, top: 750, width: 30, height: 40 }, tip, view)).toEqual({ left: 247, top: 708 });
    expect(tipPosition({ left: 0, top: 20, width: 20, height: 20 }, tip, view).left).toBe(8);
  });
});
