"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster(props: ToasterProps) {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          // A modal dialog turns pointer events off on <body>
          pointerEvents: "auto",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

/** For modal content: using a toast is not "clicking outside" */
function ignoreToasts<E extends Event>(handler?: (event: E) => void) {
  return (event: E) => {
    if ((event.target as Element).closest?.("[data-sonner-toaster]")) event.preventDefault();
    handler?.(event);
  };
}

export { Toaster, ignoreToasts };
