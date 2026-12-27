"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster(props: ToasterProps) {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      // Above the phone's tab bar, where there is one (globals.css)
      offset={{ bottom: "calc(24px + var(--tab-bar, 0px))" }}
      mobileOffset={{ bottom: "calc(16px + var(--tab-bar, 0px))" }}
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

export { Toaster };
