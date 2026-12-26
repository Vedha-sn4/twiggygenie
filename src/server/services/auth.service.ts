import { getDb, type AppDatabase } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { generateOpaqueToken, hashToken } from "@/lib/auth/tokens";
import { SESSION_TTL_MS } from "@/lib/auth/session";
import { rupeesToPaise } from "@/lib/utils/money";
import type { SignupInput, LoginInput } from "@/lib/validation/auth";
import { ConflictError, UnauthorizedError } from "@/server/errors";
import {
  createUserWithProfile,
  findSafeUserById,
  findUserAuthByEmail,
} from "@/server/repositories/user.repository";
import {
  createSessionRecord,
  deleteSessionByTokenHash,
  findActiveSessionByTokenHash,
  touchSession,
} from "@/server/repositories/session.repository";
import type { SafeUserProfile } from "@/types/domain";

export interface AuthSessionResult {
  user: SafeUserProfile;
  sessionToken: string;
  expiresAt: Date;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; cause?: { code?: string } };
  return err.code === "23505" || err.cause?.code === "23505";
}

export async function signupUser(
  input: SignupInput,
  metadata: { userAgent?: string | null; ipAddress?: string | null } = {},
  db: AppDatabase = getDb()
): Promise<AuthSessionResult> {
  const existing = await findUserAuthByEmail(input.email, db);
  if (existing) {
    throw new ConflictError("An account with this email already exists");
  }

  const passwordHash = await hashPassword(input.password);
  const defaultBudgetPaise = rupeesToPaise(input.defaultBudget);

  let user: SafeUserProfile;
  try {
    user = await createUserWithProfile(
      {
        name: input.name,
        email: input.email,
        passwordHash,
        isEvalUser: false,
        address: input.address,
        city: input.city,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudgetPaise,
      },
      db
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError("An account with this email already exists");
    }
    throw error;
  }

  const sessionToken = generateOpaqueToken("tg_sess_");
  const tokenHash = hashToken(sessionToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await createSessionRecord(
    {
      userId: user.id,
      tokenHash,
      expiresAt,
      userAgent: metadata.userAgent ?? null,
      ipAddress: metadata.ipAddress ?? null,
    },
    db
  );

  return { user, sessionToken, expiresAt };
}

export async function loginUser(
  input: LoginInput,
  metadata: { userAgent?: string | null; ipAddress?: string | null } = {},
  db: AppDatabase = getDb()
): Promise<AuthSessionResult> {
  const account = await findUserAuthByEmail(input.email, db);
  if (!account || account.isEvalUser) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const valid = await verifyPassword(account.passwordHash, input.password);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const safeUser = await findSafeUserById(account.id, db);
  if (!safeUser) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const sessionToken = generateOpaqueToken("tg_sess_");
  const tokenHash = hashToken(sessionToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await createSessionRecord(
    {
      userId: safeUser.id,
      tokenHash,
      expiresAt,
      userAgent: metadata.userAgent ?? null,
      ipAddress: metadata.ipAddress ?? null,
    },
    db
  );

  return { user: safeUser, sessionToken, expiresAt };
}

export async function logoutSession(
  rawSessionToken: string | null,
  db: AppDatabase = getDb()
): Promise<void> {
  if (!rawSessionToken) return;
  const tokenHash = hashToken(rawSessionToken);
  await deleteSessionByTokenHash(tokenHash, db);
}

export async function validateSessionToken(
  rawSessionToken: string | null,
  db: AppDatabase = getDb()
): Promise<SafeUserProfile | null> {
  if (!rawSessionToken) return null;
  const tokenHash = hashToken(rawSessionToken);
  const session = await findActiveSessionByTokenHash(tokenHash, new Date(), db);
  if (!session) return null;

  const user = await findSafeUserById(session.userId, db);
  if (!user) return null;

  await touchSession(session.id, new Date(), db);
  return user;
}
