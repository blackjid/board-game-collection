import Link from "next/link";

export interface BarItem {
  key: string;
  label: string;
  value: number;
  href?: string;
  detail?: string;
}

const plural = (n: number, unit: string) => (n === 1 ? unit : `${unit}s`);

/**
 * A horizontal bar chart as a list: the label and number are real text, the bar
 * is decoration, so it needs no separate table for screen readers.
 */
export function BarList({ items, unit, label }: { items: BarItem[]; unit: string; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ul className="space-y-2" aria-label={label}>
      {items.map((item) => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words text-foreground">
              {item.href ? (
                <Link href={item.href} className="hover:text-primary hover:underline">
                  {item.label}
                </Link>
              ) : (
                item.label
              )}
              {item.detail && (
                <span className="ml-2 text-xs text-muted-foreground">{item.detail}</span>
              )}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {item.value}
              <span className="sr-only"> {plural(item.value, unit)}</span>
            </span>
          </div>
          <div aria-hidden="true" className="mt-1 h-2">
            <div
              className="h-full rounded-r bg-primary forced-colors:bg-[CanvasText]"
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
