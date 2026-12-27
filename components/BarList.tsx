import Link from "next/link";

export interface BarItem {
  key: string;
  label: string;
  value: number;
  href?: string;
}

const plural = (n: number, unit: string) => (n === 1 ? unit : `${unit}s`);

/**
 * A horizontal bar chart as a list: the label and number are real text, the bar
 * is decoration, so it needs no separate table for screen readers.
 */
export function BarList({ items, unit, label }: { items: BarItem[]; unit: string; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ul aria-label={label}>
      {items.map((item) => {
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words text-foreground">{item.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {item.value}
                <span className="sr-only"> {plural(item.value, unit)}</span>
              </span>
            </div>
            <div aria-hidden="true" className="mt-1.5 h-1.5">
              <div
                className="h-full rounded-full bg-input forced-colors:bg-[CanvasText]"
                style={{ width: `${(item.value / max) * 100}%` }}
              />
            </div>
          </>
        );
        return (
          <li key={item.key}>
            {item.href ? (
              <Link href={item.href} className="-mx-2.5 block rounded-lg px-2.5 py-1.5 hover:bg-muted/60">
                {row}
              </Link>
            ) : (
              <div className="py-1.5">{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
