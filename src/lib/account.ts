import { cache } from "react";
import { headers } from "next/headers";
import { io } from "next/cache";

export const getSession = cache(async function getSession() {
  const requestHeaders = await headers();
  if (!requestHeaders.has("cookie")) return null;
  // Better Auth can read the clock during module initialization and session checks.
  await io();
  const { getAuth } = await import("./auth");
  const auth = await getAuth();
  return auth.api.getSession({
    headers: requestHeaders,
  });
});

export async function get_account() {
  const session = await getSession();
  if (!session) return null;
  return { username: session.user.name, email: session.user.email };
}
