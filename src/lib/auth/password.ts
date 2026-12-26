import { hash, verify } from "@node-rs/argon2";

/**
 * Argon2id password hashing (OWASP-recommended parameters).
 * algorithm: 2 => Argon2id in @node-rs/argon2 (0=Argon2d, 1=Argon2i, 2=Argon2id).
 */
const ARGON2_OPTIONS = {
  algorithm: 2 as const,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export async function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, ARGON2_OPTIONS);
}

export async function verifyPassword(
  storedHash: string,
  candidatePassword: string
): Promise<boolean> {
  // Evaluation-only users carry a non-Argon2 sentinel hash and can never log in with a password.
  if (!storedHash.startsWith("$argon2id$")) {
    return false;
  }
  try {
    return await verify(storedHash, candidatePassword, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}
