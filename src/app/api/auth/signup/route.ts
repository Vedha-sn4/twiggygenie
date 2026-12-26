import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth/session";
import { signupSchema } from "@/lib/validation/auth";
import { handleRouteError } from "@/server/middleware/auth-guard";
import { signupUser } from "@/server/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON request body", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const input = signupSchema.parse(body);
    const result = await signupUser(input, {
      userAgent: request.headers.get("user-agent"),
      ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    setSessionCookie(result.sessionToken, result.expiresAt);

    return NextResponse.json(
      { user: result.user },
      { status: 201 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
