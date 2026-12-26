"use client";

import "./globals.css";
import ErrorPage from "./error";

// Replaces the root layout, so there is no ThemeProvider: light colours
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <title>Something went wrong</title>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
