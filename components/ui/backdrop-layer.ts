/**
 * For the portal of a modal menu or select. Base UI's backdrop in it has no
 * z-index, so a click on the sidebar, the header or a dialog's overlay would
 * reach that instead of only closing the popup.
 *
 * It is at the top of the page, not at its end: Base UI places a popup from the
 * top of the page first, and focuses a row of it at once when it is opened from
 * the keyboard. From the end of the page, that scrolled all the way down.
 */
export const BACKDROP_LAYER = "absolute inset-x-0 top-0 z-50"
