import { Checkbox } from "@/components/ui/checkbox";

/** What an import found, each with a box to tick */
export function ImportChecklist({
  title,
  hint,
  items,
  selected,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  items: { id: string; label: string; detail?: React.ReactNode }[];
  selected: Set<string>;
  disabled: boolean;
  /** Tick or untick these */
  onChange: (ids: string[], ticked: boolean) => void;
}) {
  if (items.length === 0) return null;
  const ticked = items.filter((item) => selected.has(item.id)).length;
  return (
    <fieldset className="min-w-0 space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-foreground">
        {title} ({items.length})
      </legend>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="border-y">
        <label className="flex items-center gap-3 border-b border-border px-3 py-2 max-md:min-h-10 text-sm text-muted-foreground cursor-pointer">
          <Checkbox
            checked={ticked === items.length}
            indeterminate={ticked > 0 && ticked < items.length}
            disabled={disabled}
            onCheckedChange={() => onChange(items.map((item) => item.id), ticked < items.length)}
          />
          Select all
        </label>
        <ul className="max-h-80 overflow-y-auto py-1">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex items-center gap-3 px-3 py-1.5 max-md:min-h-10 text-sm cursor-pointer hover:bg-muted/50">
                <Checkbox
                  checked={selected.has(item.id)}
                  disabled={disabled}
                  onCheckedChange={(checked) => onChange([item.id], checked === true)}
                />
                <span className="min-w-0 break-words">
                  {item.label}
                  {item.detail && <span className="text-muted-foreground"> {item.detail}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </fieldset>
  );
}
