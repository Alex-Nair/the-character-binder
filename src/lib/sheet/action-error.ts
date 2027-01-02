import { unstable_rethrow } from "next/navigation";
import { messages } from "../messages";
import { Validation } from "./mutate";

// Only explicit validation failures may supply their own client-facing text.
export function contentError(error: unknown, scope: "library" | "transfer" | "party") {
  unstable_rethrow(error);
  return error instanceof Validation ? error.message : messages[scope];
}
