import { describe, it, expect } from "vitest";
import { toCsv } from "./csv";

/** The one data cell of a one-column file */
const cell = (value: string | number | null) => toCsv(["h"], [[value]]).slice("\uFEFFh\r\n".length, -2);

/** A minimal RFC 4180 reader, as a spreadsheet with this separator splits */
function parse(text: string, separator: string): string[][] {
  const rows: string[][] = [[]];
  const field = new RegExp(`("(?:[^"]|"")*"|[^"${separator}\r\n]*)(${separator}|\r\n)`, "y");
  for (let match; (match = field.exec(text)); ) {
    const [, raw, end] = match;
    rows.at(-1)!.push(raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw);
    if (end !== separator) rows.push([]);
  }
  return rows.slice(0, -1);
}

describe("toCsv", () => {
  it("should start with a byte order mark and end lines with CRLF", () => {
    expect(toCsv(["a", "b"], [[1, "Ñandú"]])).toBe("\uFEFFa,b\r\n1,Ñandú\r\n");
  });

  it.each([
    ["a,b", '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ["two\nlines", '"two\nlines"'],
    ["cr\r\nlf", '"cr\r\nlf"'],
    [" padded ", '" padded "'],
    ["plain", "plain"],
  ])("should quote %j as RFC 4180 does", (value, expected) => {
    expect(cell(value)).toBe(expected);
  });

  it.each([
    ["=1+1", "'=1+1"],
    ["+SUM(A1)", "'+SUM(A1)"],
    ["-2+3", "'-2+3"],
    ["@cmd", "'@cmd"],
    ["\tx", '"\'\tx"'],
    ["\rx", '"\'\rx"'],
    ['=HYPERLINK("u","x")', '"\'=HYPERLINK(""u"",""x"")"'],
  ])("should defuse the formula %j", (value, expected) => {
    expect(cell(value)).toBe(expected);
  });

  it.each([
    [-5, "-5"],
    [-0.5, "-0.5"],
    ["-12", "-12"],
    ["+3.5", "+3.5"],
  ])("should leave the number %j alone", (value, expected) => {
    expect(cell(value)).toBe(expected);
  });

  it("should leave \";\" alone when \",\" separates", () => {
    expect(cell("a;b")).toBe("a;b");
  });

  it("should read back cell by cell when split on \";\"", () => {
    const text = toCsv(["a", "b", "c", "d", "e"], [["x;=1+1", "a,b", 2.5, -3, "=1"]], ";");

    expect(parse(text.slice(1), ";")[1]).toEqual(["x;=1+1", "a,b", "2,5", "-3", "'=1"]);
  });

  it("should write nothing for a missing value", () => {
    expect(cell(null)).toBe("");
  });
});
