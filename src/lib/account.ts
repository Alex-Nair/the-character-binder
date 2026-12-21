import { cache } from "react";
import { headers } from "next/headers";
import { getAuth } from "./auth";

export const getSession = cache(async function getSession() {
  const requestHeaders = await headers();
  if (!requestHeaders.has("cookie")) return null;
  const auth = await getAuth();
  return auth.api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true, disableRefresh: true },
  });
});

export async function get_account() {
  const session = await getSession();
  if (!session) return null;
  return { username: session.user.name, email: session.user.email };
}
