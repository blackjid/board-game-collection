/** RFC 4180 CSV that is safe to open in a spreadsheet */

export type CsvCell = string | number | boolean | null | undefined;

// What Excel and friends run as a formula. A plain number such as -3 is not one.
const FORMULA_START = /^[=+\-@\t\r\n]/;
const PLAIN_NUMBER = /^[+-]?\d+([.,]\d+)?$/;

export type CsvSeparator = "," | ";";

function csvCell(value: CsvCell, separator: CsvSeparator): string {
  if (value === null || value === undefined) return "";
  // Where ";" separates, "," is the decimal mark
  if (typeof value === "number") {
    return separator === ";" ? String(value).replace(".", ",") : String(value);
  }
  let text = String(value);
  if (typeof value === "string" && FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) {
    text = `'${text}`;
  }
  const quote = text.includes(separator) || /["\t\r\n]|^ | $/.test(text);
  return quote ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * With a byte order mark, so Excel reads it as UTF-8. The separator must be the
 * one the reader's spreadsheet expects: opened with another, cells split in the
 * wrong places and quoting no longer keeps a formula from starting one.
 */
export function toCsv(header: string[], rows: CsvCell[][], separator: CsvSeparator = ","): string {
  const line = (row: CsvCell[]) => row.map((cell) => csvCell(cell, separator)).join(separator);
  return "\uFEFF" + [header, ...rows].map((row) => line(row) + "\r\n").join("");
}
