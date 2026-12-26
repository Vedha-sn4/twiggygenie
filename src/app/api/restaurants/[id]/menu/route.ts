import { NextResponse } from "next/server";
import { menuQuerySchema } from "@/lib/validation/commerce";
import {
  getCurrentUserFromRequest,
  handleRouteError,
} from "@/server/middleware/auth-guard";
import { getRestaurantMenu } from "@/server/services/restaurant.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const url = new URL(request.url);
    const rawParams = Object.fromEntries(url.searchParams.entries());
    const params = menuQuerySchema.parse(rawParams);
    const user = await getCurrentUserFromRequest(request);

    const menu = await getRestaurantMenu(context.params.id, params, user);
    return NextResponse.json(menu, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
