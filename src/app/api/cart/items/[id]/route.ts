import { NextResponse } from "next/server";
import { updateCartItemSchema, uuidParamSchema } from "@/lib/validation/commerce";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import {
  removeCartItem,
  updateCartItemQuantity,
} from "@/server/services/cart.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const itemId = uuidParamSchema.parse(context.params.id);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON request body", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const { quantity } = updateCartItemSchema.parse(body);
    const cart = await updateCartItemQuantity(user, itemId, quantity);
    return NextResponse.json({ cart }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const itemId = uuidParamSchema.parse(context.params.id);
    const cart = await removeCartItem(user, itemId);
    return NextResponse.json({ cart }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
