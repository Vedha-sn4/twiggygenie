import crypto from "crypto";

/**
 * Generates a cryptographically secure random opaque bearer/session token.
 */
export function generateOpaqueToken(prefix: string = ""): string {
  const raw = crypto.randomBytes(32).toString("base64url");
  return prefix ? `${prefix}${raw}` : raw;
}

/**
 * Computes a deterministic SHA-256 hex digest for high-entropy random tokens.
 * Note: For low-entropy passwords, always use Argon2id in password.ts instead.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export function getTokenPrefix(rawToken: string, length: number = 10): string {
  return rawToken.slice(0, length);
}

export function generateEvalEmail(): string {
  const id = crypto.randomBytes(8).toString("hex");
  return `eval+${id}@eval.twiggy-genie.local`;
}

export function generateUnusablePasswordHash(): string {
  return `!eval-disabled:${crypto.randomBytes(24).toString("hex")}`;
}
