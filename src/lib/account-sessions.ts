import { and, eq, gt, ne } from "drizzle-orm";
import { sessions } from "@/db/schema";
import { authWrite, lockUser, type DB } from "@/db/auth-storage";

export function activeSessions(db: DB, userId: number) {
  return db.select({ id: sessions.id, created: sessions.createdAt, agent: sessions.userAgent })
    .from(sessions).where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())));
}

export function revokeSession(db: DB, userId: number, current: number, target: number) {
  return authWrite(db, async tx => {
    if (!await lockUser(tx,userId)) return false;
    const [active] = await tx.select({ id: sessions.id }).from(sessions).where(and(
      eq(sessions.id, current), eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())));
    if (!active) return false;
    const rows = await tx.delete(sessions).where(and(
      eq(sessions.userId, userId), ne(sessions.id, current), eq(sessions.id, target),
    )).returning({ id: sessions.id });
    return rows.length === 1;
  });
}
