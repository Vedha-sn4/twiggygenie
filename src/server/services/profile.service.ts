import { getDb, type AppDatabase } from "@/lib/db";
import { rupeesToPaise } from "@/lib/utils/money";
import type { UpdateProfileInput } from "@/lib/validation/auth";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import {
  findSafeUserById,
  updateUserProfileRecord,
} from "@/server/repositories/user.repository";
import type { SafeUserProfile } from "@/types/domain";

export async function getUserProfile(
  authenticatedUserId: string,
  targetUserId: string = authenticatedUserId,
  db: AppDatabase = getDb()
): Promise<SafeUserProfile> {
  if (authenticatedUserId !== targetUserId) {
    throw new ForbiddenError("You can only view your own profile");
  }
  const user = await findSafeUserById(targetUserId, db);
  if (!user) {
    throw new NotFoundError("User profile not found");
  }
  return user;
}

export async function updateUserProfile(
  authenticatedUserId: string,
  targetUserId: string,
  input: UpdateProfileInput,
  db: AppDatabase = getDb()
): Promise<SafeUserProfile> {
  if (authenticatedUserId !== targetUserId) {
    throw new ForbiddenError("You cannot edit another user's profile");
  }

  const updated = await updateUserProfileRecord(
    targetUserId,
    {
      name: input.name,
      city: input.city,
      address: input.address,
      diet: input.diet,
      allergens: input.allergens,
      defaultBudgetPaise:
        input.defaultBudget !== undefined ? rupeesToPaise(input.defaultBudget) : undefined,
    },
    db
  );

  if (!updated) {
    throw new NotFoundError("User profile not found");
  }

  return updated;
}
