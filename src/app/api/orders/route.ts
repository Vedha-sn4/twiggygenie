import { NextResponse } from "next/server";
import { paginationQuerySchema, placeOrderSchema } from "@/lib/validation/commerce";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { listUserOrders, placeOrder } from "@/server/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const url = new URL(request.url);
    const params = paginationQuerySchema.parse(Object.fromEntries(url.searchParams.entries()));
    const result = await listUserOrders(user, params);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON request body", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const input = placeOrderSchema.parse(body);
    const order = await placeOrder(user, input);
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
