import { describe, expect, it } from "vitest";
import { readNumber } from "../src/blocks/motion/count.ts";

describe("Motion: counting a number up as it was written", () => {
  it.each([
    ["120", 120, "120"],
    ["1.200", 1200, "1.200"],
    ["1,200,000", 1200000, "1,200,000"],
    ["1 200", 1200, "1 200"],
    ["4,5", 4.5, "4,5"],
    ["3.75", 3.75, "3.75"],
    ["98", 98, "98"],
  ])("reads %s and writes it back the same way", (written, value, back) => {
    const number = readNumber(written);
    expect(number.value).toBe(value);
    expect(number.format(value)).toBe(back);
  });

  it("writes the numbers on the way up in the same form", () => {
    expect(readNumber("1.200").format(600)).toBe("600");
    expect(readNumber("1.200").format(1050.4)).toBe("1.050");
    expect(readNumber("4,5").format(2.25)).toMatch(/^2,[23]$/);
  });
});
