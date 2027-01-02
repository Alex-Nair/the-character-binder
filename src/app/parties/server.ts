"use server";
import { getSession } from "@/lib/account";
import { getDb } from "@/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { contentError } from "@/lib/sheet/action-error";
import { partyList, changeParty } from "@/lib/parties";
async function userId() {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number(session.user.id);
}
export async function loadParties() {
  const user = await userId();
  return partyList(await getDb(), user);
}
export async function saveParty(form: FormData) {
  try {
    const user = await userId();
    const error = await changeParty(await getDb(), user, form);
    if (error) return error;
    revalidatePath("/parties");
  } catch (error) {
    return contentError(error, "party");
  }
}
