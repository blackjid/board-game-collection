"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const THEMES = [
  { value: "light", label: "Light", help: "Always light on this device." },
  { value: "dark", label: "Dark", help: "Always dark on this device." },
  { value: "system", label: "System", help: "Follows this device." },
];

export const themeHelp = (theme: string | undefined) => THEMES.find((t) => t.value === theme)?.help;

const never = () => () => {};

/** Light, dark or as the device: kept on this device */
export function ThemeChoice({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  // The server does not know this device's choice
  const known = useSyncExternalStore(never, () => true, () => false);
  return (
    <div role="group" aria-label="Theme" className={cn("flex rounded-lg bg-muted p-0.5", className)}>
      {THEMES.map(({ value, label }) => {
        const chosen = known && theme === value;
        return (
          <Button
            key={value}
            variant="ghost"
            size="sm"
            aria-pressed={chosen}
            onClick={() => setTheme(value)}
            className={cn(
              "px-3 max-md:h-10",
              chosen
                ? "bg-background shadow-sm ring-1 ring-input hover:bg-background dark:hover:bg-background"
                : "text-muted-foreground"
            )}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}
