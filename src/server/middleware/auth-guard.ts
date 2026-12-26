import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { extractBearerToken, readSessionCookie } from "@/lib/auth/session";
import { AppError, UnauthorizedError } from "@/server/errors";
import { validateSessionToken } from "@/server/services/auth.service";
import { authenticateEvalToken } from "@/server/services/eval-token.service";
import type { SafeUserProfile } from "@/types/domain";

export async function getCurrentUserFromSession(): Promise<SafeUserProfile | null> {
  const token = readSessionCookie();
  if (!token) return null;
  try {
    return await validateSessionToken(token);
  } catch {
    return null;
  }
}

export async function getCurrentUserFromRequest(
  request: Request
): Promise<SafeUserProfile | null> {
  // 1. Check Authorization: Bearer <token> (supports MCP / eval bearer tokens)
  const bearer = extractBearerToken(request.headers.get("authorization"));
  if (bearer) {
    const evalUser = await authenticateEvalToken(bearer);
    if (evalUser) return evalUser;
    const sessionUser = await validateSessionToken(bearer);
    if (sessionUser) return sessionUser;
    return null;
  }

  // 2. Fallback to HTTP-only session cookie
  return getCurrentUserFromSession();
}

export async function requireAuthenticatedUser(
  request: Request
): Promise<SafeUserProfile> {
  const user = await getCurrentUserFromRequest(request);
  if (!user) {
    throw new UnauthorizedError("Authentication required");
  }
  return user;
}

export function handleRouteError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        code: "VALIDATION_ERROR",
        issues: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.statusCode }
    );
  }

  console.error("[Twiggy API Error]", error);
  return NextResponse.json(
    {
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    },
    { status: 500 }
  );
}
