/**
 * Split a list for queries with `in` / `notIn` or `updateMany` / `deleteMany`:
 * SQLite limits bound parameters and Prisma does not split those itself.
 */
export function chunk<T>(items: T[], size = 500): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size)
  );
}
