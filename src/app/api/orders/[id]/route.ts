import { NextResponse } from "next/server";
import { uuidParamSchema } from "@/lib/validation/commerce";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { getUserOrderById } from "@/server/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const orderId = uuidParamSchema.parse(context.params.id);
    const order = await getUserOrderById(user, orderId);
    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
