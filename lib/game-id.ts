/** BoardGameGeek ids are numbers; new games must have one */
export function isBggId(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,12}$/.test(value);
}
