import { NextResponse } from "next/server";
import { addCartItemSchema } from "@/lib/validation/commerce";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { addItemToCart } from "@/server/services/cart.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    const input = addCartItemSchema.parse(body);
    const cart = await addItemToCart(user, input);
    return NextResponse.json({ cart }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
