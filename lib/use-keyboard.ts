"use client";

import { useEffect, useState } from "react";

/** How much of the window the on-screen keyboard covers: fixed elements stay under it */
export function useKeyboard() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => {
      // Zoomed in, the difference is not the keyboard
      const zoomed = viewport.scale > 1.01;
      setInset(zoomed ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);
  return inset;
}
