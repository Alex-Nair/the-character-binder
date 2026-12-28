import { storagePolicy } from "../server-policy";
import { Validation } from "./mutate";

export const backupLimit = storagePolicy.hardBytes;
export const sizeError = `Choose a non-empty JSON backup up to ${backupLimit / 1000000} MB.`;

// Enforce the real byte count even on chunked requests or missing length headers.
export async function readUpload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader || Number(request.headers.get("content-length")) > backupLimit)
    throw new Validation(sizeError);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > backupLimit) throw new Validation(sizeError);
      parts.push(decoder.decode(value, { stream: true }));
    }
    if (!bytes) throw new Validation(sizeError);
    parts.push(decoder.decode());
    return parts.join("");
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof Validation) throw error;
    throw new Validation("Unable to read this backup. Choose a UTF-8 JSON file.");
  }
}
