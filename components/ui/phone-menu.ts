/*
 * The one look of menus and pickers on a phone: a rounded, see-through surface
 * with rows for a finger. Wider windows keep the classes these are added to.
 */
export const PHONE_SURFACE = "max-md:glass max-md:rounded-2xl max-md:border-0"
export const PHONE_MENU = `${PHONE_SURFACE} max-md:min-w-52 max-md:p-1.5`
export const PHONE_ITEM =
  "max-md:min-h-11 max-md:gap-3 max-md:rounded-xl max-md:px-3 max-md:text-[15px] max-md:focus:bg-foreground/10"
/** Rows with a mark before the text */
export const PHONE_MARKED_ITEM = `${PHONE_ITEM} max-md:pl-9 max-md:[&>span:first-child]:left-3`
export const PHONE_SEPARATOR = "max-md:mx-1.5 max-md:my-1.5 max-md:bg-foreground/12"

const isPhone = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 767px)")?.matches

/** Behind the clock and the battery, where the app is installed (--safe-top, globals.css) */
export const safeTop = () =>
  typeof window === "undefined"
    ? 0
    : parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-top")) || 0

/** How far a menu stays from the window's edges; read when it opens */
export const edgeGap = () => {
  const gap = isPhone() ? 8 : 0
  return { top: gap + safeTop(), right: gap, bottom: gap, left: gap }
}

/**
 * Where a menu goes that has no room beside its button. On a phone it moves over
 * the button, so that all of it is in sight; read when it opens.
 */
export const makeRoom = () =>
  isPhone() ? ({ side: "shift", align: "shift" } as const) : ({ side: "flip", align: "shift" } as const)
/** Goes with makeRoom: as tall as the window lets it be */
export const PHONE_TALL = "max-md:max-h-[calc(100dvh-1rem-var(--safe-top))]"
