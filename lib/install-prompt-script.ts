// Apart from install-prompt.ts, which is for the browser: the server layout prints this

export const INSTALL_PROMPT_CHANGED = "installpromptchange";

/**
 * Runs before React (app/layout.tsx): the offer can come first, and only once.
 * It is not cancelled, so the browser's own banner still shows.
 */
export const CAPTURE_INSTALL_PROMPT = `(function(){function set(e){window.__installPrompt=e;window.dispatchEvent(new Event("${INSTALL_PROMPT_CHANGED}"))}
addEventListener("beforeinstallprompt",set);addEventListener("appinstalled",function(){set(null)})})()`;
