import { storagePolicy } from "../server-policy";
import { Validation } from "./mutate";

export const backupLimit = storagePolicy.hardBytes;
export const sizeError = `Choose a non-empty JSON backup up to ${backupLimit / 1000000} MB.`;

// Read only as fast as the parser and staging writer can consume the input.
export async function* uploadChunks(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Validation(sizeError);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, complete = false;
  try {
    if (Number(request.headers.get("content-length")) > backupLimit) throw new Validation(sizeError);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > backupLimit) throw new Validation(sizeError);
      for (let i=0; i<value.length; i+=65536) {
        const text = decoder.decode(value.subarray(i,i+65536), {stream:true});
        if (text) yield text;
      }
    }
    decoder.decode();
    if (!bytes) throw new Validation(sizeError);
    complete = true;
  } catch (error) {
    if (error instanceof Validation) throw error;
    throw new Validation("Unable to read this backup. Choose a UTF-8 JSON file.");
  } finally {
    if (!complete) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
