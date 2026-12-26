import { getDb, type AppDatabase } from "@/lib/db";
import { DEFAULT_EVAL_TOKEN_TTL_HOURS } from "@/lib/auth/session";
import {
  generateEvalEmail,
  generateOpaqueToken,
  generateUnusablePasswordHash,
  getTokenPrefix,
  hashToken,
} from "@/lib/auth/tokens";
import { rupeesToPaise } from "@/lib/utils/money";
import type { EvalTokenRequestInput } from "@/lib/validation/auth";
import {
  createEvalTokenRecord,
  findActiveEvalTokenByHash,
  touchEvalToken,
} from "@/server/repositories/eval-token.repository";
import {
  createUserWithProfile,
  findSafeUserById,
} from "@/server/repositories/user.repository";
import type { SafeUserProfile } from "@/types/domain";

export interface CreatedEvalTokenResult {
  token: string;
  userId: string;
  expiresAt: Date;
}

/**
 * Provisions a fresh evaluation user + hashed opaque bearer token.
 * The raw token is returned exactly once and never persisted in plaintext.
 */
export async function issueEvalToken(
  input: EvalTokenRequestInput,
  db: AppDatabase = getDb()
): Promise<CreatedEvalTokenResult> {
  const ttlHours =
    Number.isFinite(DEFAULT_EVAL_TOKEN_TTL_HOURS) && DEFAULT_EVAL_TOKEN_TTL_HOURS > 0
      ? DEFAULT_EVAL_TOKEN_TTL_HOURS
      : 24;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  const user = await createUserWithProfile(
    {
      name: `Eval User (${input.city})`,
      email: generateEvalEmail(),
      passwordHash: generateUnusablePasswordHash(),
      isEvalUser: true,
      address: `Eval Address, ${input.city}`,
      city: input.city,
      diet: input.diet,
      allergens: input.allergens,
      defaultBudgetPaise: rupeesToPaise(input.budget),
    },
    db
  );

  const rawToken = generateOpaqueToken("tg_eval_");
  const tokenHash = hashToken(rawToken);
  const tokenPrefix = getTokenPrefix(rawToken, 12);

  await createEvalTokenRecord(
    {
      userId: user.id,
      tokenHash,
      tokenPrefix,
      expiresAt,
    },
    db
  );

  return {
    token: rawToken,
    userId: user.id,
    expiresAt,
  };
}

/**
 * Verifies a bearer token issued by POST /api/eval/token.
 * Designed to be reused directly by the remote MCP server authentication layer.
 */
export async function authenticateEvalToken(
  rawToken: string | null,
  db: AppDatabase = getDb()
): Promise<SafeUserProfile | null> {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const record = await findActiveEvalTokenByHash(tokenHash, new Date(), db);
  if (!record) return null;

  const user = await findSafeUserById(record.userId, db);
  if (!user) return null;

  await touchEvalToken(record.id, new Date(), db);
  return user;
}
