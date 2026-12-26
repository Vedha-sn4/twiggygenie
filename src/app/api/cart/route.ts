import { NextResponse } from "next/server";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import { clearUserCart, getUserCart } from "@/server/services/cart.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const cart = await getUserCart(user);
    return NextResponse.json({ cart }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const cart = await clearUserCart(user);
    return NextResponse.json({ cart }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
