// Client-safe helpers for cursor-paged lists.

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  total: number;
}

export type FetchPage<T> = (cursor: string, limit: number) => Promise<Page<T>>;

/** Add the next page; a row fetched again replaces the older copy */
export function appendPage<T extends { id: string }>(items: T[], next: T[]): T[] {
  const newer = new Set(next.map((item) => item.id));
  return [...items.filter((item) => !newer.has(item.id)), ...next];
}

/**
 * Follow cursors from `page` until it holds `count` items or the list ends:
 * reloads everything a user had on screen.
 */
export async function loadUpTo<T extends { id: string }>(
  page: Page<T>,
  count: number,
  pageSize: number,
  fetchPage: FetchPage<T>
): Promise<Page<T>> {
  let result = page;
  while (result.nextCursor && result.items.length < count) {
    const next = await fetchPage(
      result.nextCursor,
      Math.min(pageSize, count - result.items.length)
    );
    result = { ...next, items: appendPage(result.items, next.items) };
  }
  return result;
}
