/**
 * For the portal of a modal menu or select. Base UI's backdrop in it has no
 * z-index, so a click on the sidebar, the header or a dialog's overlay would
 * reach that instead of only closing the popup.
 */
export const BACKDROP_LAYER = "relative z-50"
