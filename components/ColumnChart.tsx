export interface Column {
  label: string;
  value: number;
}

const plural = (n: number, unit: string) => (n === 1 ? unit : `${unit}s`);

/**
 * A compact column chart as a list: screen readers get "label: value unit",
 * the drawn count, column and label are hidden from them.
 */
export function ColumnChart({ items, unit, label }: { items: Column[]; unit: string; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ol
      className="grid gap-0.5"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      aria-label={label}
    >
      {items.map((item) => (
        <li key={item.label} className="flex flex-col justify-end text-center">
          <span className="sr-only">
            {item.label}: {item.value} {plural(item.value, unit)}
          </span>
          <div aria-hidden="true" className="flex h-28 flex-col justify-end items-center">
            {item.value > 0 && (
              <span className="text-xs tabular-nums text-muted-foreground">{item.value}</span>
            )}
            <div
              className="w-full max-w-6 rounded-t bg-primary forced-colors:bg-[CanvasText]"
              style={{ height: `${(item.value / max) * 5.5}rem` }}
            />
          </div>
          <span
            aria-hidden="true"
            className="border-t border-border pt-1 text-[10px] sm:text-xs text-muted-foreground"
          >
            {item.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
