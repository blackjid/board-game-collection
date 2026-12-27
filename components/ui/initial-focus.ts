import * as React from "react"

const TABBABLE =
  'input:not([type=hidden]):not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]):not([tabindex="-1"]), a[href], [tabindex]:not([tabindex="-1"])'

/**
 * Spread on a Base UI popup. On open it focuses the first control for touch
 * too, where Base UI would focus the popup itself, and selects an input's text.
 */
export function useInitialFocus() {
  const ref = React.useRef<HTMLDivElement>(null)
  return {
    ref,
    initialFocus: (openType: string) => {
      const first = ref.current?.querySelector<HTMLElement>(TABBABLE)
      if (first instanceof HTMLInputElement) {
        first.focus()
        first.select()
        return first
      }
      return openType !== "touch" || (first ?? true)
    },
  }
}
