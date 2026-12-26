/**
 * When two names mean the same tracked player: case and surrounding spaces are
 * ignored, accents are not. Shared by the server and PlayerInput.
 */
export const playerNameKey = (name: string) => name.trim().normalize("NFC").toLowerCase();
