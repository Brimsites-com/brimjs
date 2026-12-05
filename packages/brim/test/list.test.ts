import { describe, expect, it } from "vitest";
import { listRows, markRow, newRowKey } from "../src/content/list-rows.ts";
import { parseNodeValue } from "../src/content/validate.ts";

describe("List: rows", () => {
  it("starts with one row per item of the code, keyed by position", () => {
    expect(listRows(3, undefined)).toEqual([
      { key: "1", from: 0 },
      { key: "2", from: 1 },
      { key: "3", from: 2 },
    ]);
    expect(listRows(0, [{ key: "1", from: 0 }])).toEqual([]);
  });

  it("keeps the owner's rows, pointing at an item the code still has", () => {
    expect(
      listRows(2, [
        { key: "nab12", from: 5 },
        { key: "1", from: 0 },
      ]),
    ).toEqual([
      { key: "nab12", from: 1 },
      { key: "1", from: 0 },
    ]);
  });

  it("marks the first element of a row, after comments and spaces", () => {
    expect(markRow('<li class="a">x</li>', "2")).toBe('<li data-brim-row="2" class="a">x</li>');
    expect(markRow("\n <!-- a --> <div-x>y</div-x>", "n1")).toBe('\n <!-- a --> <div-x data-brim-row="n1">y</div-x>');
    expect(markRow("plain words", "1")).toBe("plain words");
  });

  it("gives a new row a key no other row has", () => {
    const key = newRowKey(["1", "2"]);
    expect(key).toMatch(/^n[a-z0-9]{1,11}$/);
  });

  it("checks what is saved: keys, their shape and where rows start from", () => {
    expect(
      parseNodeValue("list", {
        rows: [
          { key: "1", from: 0 },
          { key: "nx", from: 0, extra: 1 },
        ],
      }),
    ).toEqual({
      rows: [
        { key: "1", from: 0 },
        { key: "nx", from: 0 },
      ],
    });
    expect(() => parseNodeValue("list", { rows: [{ key: "A b", from: 0 }] })).toThrow(/key/);
    expect(() => parseNodeValue("list", { rows: [{ key: "1" }, { key: "1" }] })).toThrow(/Two rows/);
    expect(() => parseNodeValue("list", { rows: [{ key: "1", from: -1 }] })).toThrow(/from/);
  });
});
