/**
 * The OpenAI key, set on the server only. Without it nothing about "Ask" exists:
 * no settings, no pages, no routes. Never send it to a browser or log it.
 */
export const getAiKey = (): string | null => process.env.OPENAI_API_KEY?.trim() || null;

export const askEnabled = (): boolean => getAiKey() !== null;
