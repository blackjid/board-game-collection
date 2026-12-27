import { cn } from "@/lib/utils";

export interface Column {
  label: string;
  value: number;
  /** Drawn under the column where the label has no room */
  short?: string;
}

const plural = (n: number, unit: string) => (n === 1 ? unit : `${unit}s`);

/** More columns than this at the top and none stands out */
const MAX_HIGHLIGHTED = 3;

/** The columns worth pointing at: the highest ones, unless many share that */
export function peaks(items: Column[]): Column[] {
  const max = Math.max(0, ...items.map((item) => item.value));
  const top = max ? items.filter((item) => item.value === max) : [];
  return top.length > MAX_HIGHLIGHTED ? [] : top;
}

/**
 * A column chart as a list: screen readers get "label: value unit",
 * the drawn count, column and label are hidden from them.
 */
export function ColumnChart({ items, unit, label }: { items: Column[]; unit: string; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  const top = peaks(items);

  return (
    <ol className="flex gap-0.5 sm:gap-2 md:gap-3.5" aria-label={label}>
      {items.map((item, i) => (
        <li key={item.label} className="flex min-w-0 flex-1 flex-col items-center text-[13px]">
          <span className="sr-only">
            {item.label}: {item.value} {plural(item.value, unit)}
          </span>
          <div aria-hidden="true" className="flex h-40 w-full flex-col items-center justify-end gap-1.5">
            {item.value > 0 && (
              <span
                className={cn(
                  "tabular-nums",
                  top.includes(item) ? "font-semibold" : "text-muted-foreground"
                )}
              >
                {item.value}
              </span>
            )}
            <div
              className={cn(
                "w-full max-w-22 rounded-t forced-colors:bg-[CanvasText]",
                top.includes(item) ? "bg-primary" : "bg-input"
              )}
              style={{ height: `${(item.value / max) * 8.25}rem` }}
            />
          </div>
          <span
            aria-hidden="true"
            className={cn(
              "pt-1.5 text-[11px] text-muted-foreground sm:text-[13px]",
              // A phone fits every other one, counted back from the latest
              items.length > 12 && (items.length - 1 - i) % 2 === 1 && "max-sm:invisible"
            )}
          >
            {item.short ?? item.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
