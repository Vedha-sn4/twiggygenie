import { NextResponse } from "next/server";
import { uuidParamSchema } from "@/lib/validation/commerce";
import { ForbiddenError } from "@/server/errors";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { advanceOrderStatus } from "@/server/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Development order lifecycle simulator.
 * Advances an eligible order by EXACTLY ONE valid forward state transition.
 * Disabled in production unless ENABLE_ORDER_SIMULATOR=true.
 */
export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.ENABLE_ORDER_SIMULATOR !== "true"
    ) {
      throw new ForbiddenError(
        "Order lifecycle simulator is disabled in production."
      );
    }

    const user = await requireAuthenticatedUser(request);
    const orderId = uuidParamSchema.parse(context.params.id);
    const order = await advanceOrderStatus(user, orderId);
    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
