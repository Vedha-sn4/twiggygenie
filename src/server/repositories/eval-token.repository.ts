import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import { evalTokens } from "@/lib/db/schema";

export async function createEvalTokenRecord(
  input: {
    userId: string;
    tokenHash: string;
    tokenPrefix: string;
    expiresAt: Date;
  },
  db: AppDatabase = getDb()
) {
  const [record] = await db
    .insert(evalTokens)
    .values({
      userId: input.userId,
      tokenHash: input.tokenHash,
      tokenPrefix: input.tokenPrefix,
      expiresAt: input.expiresAt,
    })
    .returning();

  if (!record) {
    throw new Error("Failed to store evaluation token");
  }
  return record;
}

export async function findActiveEvalTokenByHash(
  tokenHash: string,
  now: Date = new Date(),
  db: AppDatabase = getDb()
) {
  const rows = await db
    .select()
    .from(evalTokens)
    .where(
      and(
        eq(evalTokens.tokenHash, tokenHash),
        isNull(evalTokens.revokedAt),
        gt(evalTokens.expiresAt, now)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function touchEvalToken(
  tokenId: string,
  now: Date = new Date(),
  db: AppDatabase = getDb()
): Promise<void> {
  await db
    .update(evalTokens)
    .set({ lastUsedAt: now })
    .where(eq(evalTokens.id, tokenId));
}
