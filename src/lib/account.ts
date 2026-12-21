import { cache } from "react";
import { headers } from "next/headers";
import { getAuth } from "./auth";

export const get_account = cache(async function get_account() {
  const requestHeaders = await headers();
  if (!requestHeaders.has("cookie")) return null;
  const auth = await getAuth();
  const session = await auth.api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true, disableRefresh: true },
  });
  if (!session) return null;
  return { username: session.user.name, email: session.user.email };
});
