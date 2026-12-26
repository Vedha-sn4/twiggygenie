import { NextResponse } from "next/server";
import { cancelOrderSchema, uuidParamSchema } from "@/lib/validation/commerce";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { cancelUserOrder } from "@/server/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const orderId = uuidParamSchema.parse(context.params.id);
    const rawBody = await request.json().catch(() => ({}));
    const { reason } = cancelOrderSchema.parse(rawBody ?? {});
    const order = await cancelUserOrder(user, orderId, reason);
    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
