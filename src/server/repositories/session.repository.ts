import { and, eq, gt } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import { userSessions } from "@/lib/db/schema";

export async function createSessionRecord(
  input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    userAgent?: string | null;
    ipAddress?: string | null;
  },
  db: AppDatabase = getDb()
) {
  const [session] = await db
    .insert(userSessions)
    .values({
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      userAgent: input.userAgent ?? null,
      ipAddress: input.ipAddress ?? null,
    })
    .returning();

  if (!session) {
    throw new Error("Failed to create session record");
  }
  return session;
}

export async function findActiveSessionByTokenHash(
  tokenHash: string,
  now: Date = new Date(),
  db: AppDatabase = getDb()
) {
  const rows = await db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, now)))
    .limit(1);

  return rows[0] ?? null;
}

export async function touchSession(
  sessionId: string,
  now: Date = new Date(),
  db: AppDatabase = getDb()
): Promise<void> {
  await db
    .update(userSessions)
    .set({ lastSeenAt: now })
    .where(eq(userSessions.id, sessionId));
}

export async function deleteSessionByTokenHash(
  tokenHash: string,
  db: AppDatabase = getDb()
): Promise<void> {
  await db.delete(userSessions).where(eq(userSessions.tokenHash, tokenHash));
}
