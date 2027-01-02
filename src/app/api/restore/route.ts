import { messages } from "@/lib/messages";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/account";
import { getDb } from "@/db";
import { admit } from "@/lib/storage";
import { restoreBackup } from "@/lib/sheet/backup";
import { backupLimit, sizeError } from "@/lib/sheet/backup-limit";
import { Validation } from "@/lib/sheet/mutate";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = new URL(process.env.BETTER_AUTH_URL || url.origin).origin;
  if (request.headers.get("origin") !== origin || request.headers.get("content-type") !== "application/json")
    return Response.json({ error: "Invalid restore request." }, { status: 403 });
  const type = url.searchParams.get("type");
  if (type !== "blueprint" && type !== "character")
    return Response.json({ error: "Invalid sheet type." }, { status: 400 });
  try {
    const session = await getSession();
    if (!session) return Response.json({ error: "Sign in again to restore a backup." }, { status: 401 });
    const user = Number(session.user.id);
    const db = await getDb();
    const declared = Number(request.headers.get("content-length"));
    if (declared > backupLimit) throw new Validation(sizeError);
    await admit(db, user, user);
    if (declared > 1) await admit(db, user, null, declared);
    const sheet = await restoreBackup(db, user, request, type === "blueprint");
    revalidatePath("/" + type + "s");
    return Response.json({ id: sheet.id });
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Validation) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: messages.library }, { status: 500 });
  }
}
