import { NextResponse } from "next/server";
import { clearSessionCookie, readSessionCookie } from "@/lib/auth/session";
import { handleRouteError } from "@/server/middleware/auth-guard";
import { logoutSession } from "@/server/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const token = readSessionCookie();
    await logoutSession(token);
    clearSessionCookie();
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
