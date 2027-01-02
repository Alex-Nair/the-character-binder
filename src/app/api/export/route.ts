import { messages } from "@/lib/messages";
import { unstable_rethrow } from "next/navigation";
import { validId } from "@/db/id";
import { getSession } from "@/lib/account";
import { getDb } from "@/db";
import { ArchiveOnly, exportSheet } from "@/lib/sheet/export";
import { Validation } from "@/lib/sheet/mutate";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const failure = (text: string, status: number) =>
    new Response(text, { status, headers: { "Cache-Control":"private, no-store" } });
  if (request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL || url.origin).origin)
    return failure("Invalid download request.", 403);
  const type = url.searchParams.get("type");
  const archive = url.searchParams.get("archive") === "1";
  const id = Number(url.searchParams.get("id"));
  if (!validId(id) || (type !== "character" && type !== "blueprint"))
    return failure("Invalid sheet.", 400);
  try {
    const session = await getSession();
    if (!session) return failure("Sign in again to download a backup.", 401);
    const {name,stream} = await exportSheet(await getDb(),Number(session.user.id),id,type==="blueprint",archive);
    const safe = Array.from(name.replace(/[^\p{L}\p{N} _-]/gu,"_")).slice(0,100).join("");
    const suffix = "." + type + (archive ? ".offline-archive.json" : ".json");
    const filename = encodeURIComponent(safe || "Sheet") + suffix;
    return new Response(stream, {headers:{
      "Content-Type":"application/json; charset=utf-8",
      "Content-Disposition":"attachment; filename=\"sheet"+suffix+"\"; filename*=UTF-8''"+filename,
      "Cache-Control":"private, no-store, no-transform",
      "X-Content-Type-Options":"nosniff",
      "X-Accel-Buffering":"no",
    }});
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ArchiveOnly) return failure("ARCHIVE: " + error.message, 409);
    return error instanceof Validation ? failure(error.message,400) : failure(messages.retry,500);
  }
}
