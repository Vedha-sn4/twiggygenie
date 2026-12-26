import { NextResponse } from "next/server";
import { updateProfileSchema } from "@/lib/validation/auth";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { getUserProfile, updateUserProfile } from "@/server/services/profile.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: { userId: string } }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const profile = await getUserProfile(user.id, context.params.userId);
    return NextResponse.json({ user: profile }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: { userId: string } }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON request body", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const input = updateProfileSchema.parse(body);
    const updated = await updateUserProfile(user.id, context.params.userId, input);
    return NextResponse.json({ user: updated }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
