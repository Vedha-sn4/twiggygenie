import { NextResponse } from "next/server";
import { orderPreviewSchema } from "@/lib/validation/commerce";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { previewOrder } from "@/server/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const rawBody = await request.json().catch(() => ({}));
    const input = orderPreviewSchema.parse(rawBody ?? {});
    const preview = await previewOrder(user, input);
    return NextResponse.json({ preview }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
