import { NextResponse } from "next/server";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
