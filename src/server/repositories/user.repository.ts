import { eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import { userProfiles, users } from "@/lib/db/schema";
import { paiseToRupees } from "@/lib/utils/money";
import type { Diet, SafeUserProfile } from "@/types/domain";

export interface UserWithProfileRow {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  isEvalUser: boolean;
  address: string;
  city: string;
  diet: Diet;
  allergens: string[];
  defaultBudgetPaise: number;
  createdAt: Date;
  updatedAt: Date;
}

export function toSafeUserProfile(row: UserWithProfileRow): SafeUserProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    isEvalUser: row.isEvalUser,
    address: row.address,
    city: row.city,
    diet: row.diet,
    allergens: row.allergens ?? [],
    defaultBudgetPaise: row.defaultBudgetPaise,
    defaultBudgetInr: paiseToRupees(row.defaultBudgetPaise),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findUserAuthByEmail(
  email: string,
  db: AppDatabase = getDb()
): Promise<UserWithProfileRow | null> {
  const normalized = email.trim().toLowerCase();
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      isEvalUser: users.isEvalUser,
      address: userProfiles.address,
      city: userProfiles.city,
      diet: userProfiles.diet,
      allergens: userProfiles.allergens,
      defaultBudgetPaise: userProfiles.defaultBudgetPaise,
      createdAt: users.createdAt,
      updatedAt: userProfiles.updatedAt,
    })
    .from(users)
    .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(eq(users.email, normalized))
    .limit(1);

  return rows[0] ?? null;
}

export async function findSafeUserById(
  userId: string,
  db: AppDatabase = getDb()
): Promise<SafeUserProfile | null> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      isEvalUser: users.isEvalUser,
      address: userProfiles.address,
      city: userProfiles.city,
      diet: userProfiles.diet,
      allergens: userProfiles.allergens,
      defaultBudgetPaise: userProfiles.defaultBudgetPaise,
      createdAt: users.createdAt,
      updatedAt: userProfiles.updatedAt,
    })
    .from(users)
    .innerJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(eq(users.id, userId))
    .limit(1);

  const row = rows[0];
  return row ? toSafeUserProfile(row) : null;
}

export async function createUserWithProfile(
  input: {
    name: string;
    email: string;
    passwordHash: string;
    isEvalUser?: boolean;
    address: string;
    city: string;
    diet: Diet;
    allergens: string[];
    defaultBudgetPaise: number;
  },
  db: AppDatabase = getDb()
): Promise<SafeUserProfile> {
  const normalizedEmail = input.email.trim().toLowerCase();

  return db.transaction(async (tx) => {
    const [createdUser] = await tx
      .insert(users)
      .values({
        name: input.name,
        email: normalizedEmail,
        passwordHash: input.passwordHash,
        isEvalUser: input.isEvalUser ?? false,
      })
      .returning();

    if (!createdUser) {
      throw new Error("Failed to insert user record");
    }

    const [createdProfile] = await tx
      .insert(userProfiles)
      .values({
        userId: createdUser.id,
        address: input.address,
        city: input.city,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudgetPaise: input.defaultBudgetPaise,
      })
      .returning();

    if (!createdProfile) {
      throw new Error("Failed to insert user profile record");
    }

    return toSafeUserProfile({
      id: createdUser.id,
      name: createdUser.name,
      email: createdUser.email,
      passwordHash: createdUser.passwordHash,
      isEvalUser: createdUser.isEvalUser,
      address: createdProfile.address,
      city: createdProfile.city,
      diet: createdProfile.diet,
      allergens: createdProfile.allergens,
      defaultBudgetPaise: createdProfile.defaultBudgetPaise,
      createdAt: createdUser.createdAt,
      updatedAt: createdProfile.updatedAt,
    });
  });
}

export async function updateUserProfileRecord(
  userId: string,
  updates: {
    name?: string;
    address?: string;
    city?: string;
    diet?: Diet;
    allergens?: string[];
    defaultBudgetPaise?: number;
  },
  db: AppDatabase = getDb()
): Promise<SafeUserProfile | null> {
  const now = new Date();

  await db.transaction(async (tx) => {
    if (updates.name !== undefined) {
      await tx
        .update(users)
        .set({ name: updates.name, updatedAt: now })
        .where(eq(users.id, userId));
    }

    const profilePatch: Partial<typeof userProfiles.$inferInsert> = {
      updatedAt: now,
    };
    if (updates.address !== undefined) profilePatch.address = updates.address;
    if (updates.city !== undefined) profilePatch.city = updates.city;
    if (updates.diet !== undefined) profilePatch.diet = updates.diet;
    if (updates.allergens !== undefined) profilePatch.allergens = updates.allergens;
    if (updates.defaultBudgetPaise !== undefined) {
      profilePatch.defaultBudgetPaise = updates.defaultBudgetPaise;
    }

    await tx
      .update(userProfiles)
      .set(profilePatch)
      .where(eq(userProfiles.userId, userId));
  });

  return findSafeUserById(userId, db);
}
