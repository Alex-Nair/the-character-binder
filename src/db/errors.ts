import { messages } from "../lib/messages";

// Drizzle wraps driver failures. Never expose SQL or assume that a lost COMMIT failed.
export function sheetSaveError(error: unknown): string | undefined {
  const seen = new Set<unknown>();
  while (error instanceof Error && !seen.has(error)) {
    seen.add(error);
    const code = "code" in error ? String(error.code) : "";
    if (["55P03", "57014", "40P01", "40001"].includes(code))
      return "The sheet is busy. Your change was not saved. Please try again.";
    if (/^08...$/.test(code) ||
        ["57P01", "57P02", "57P03", "53300", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN"].includes(code) ||
        /^(Connection terminated|timeout exceeded when trying to connect|Connection timeout)/i.test(error.message))
      return messages.sheet;
    error = error.cause;
  }
}
