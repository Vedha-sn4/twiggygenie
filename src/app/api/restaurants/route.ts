import { NextResponse } from "next/server";
import { restaurantQuerySchema } from "@/lib/validation/commerce";
import { handleRouteError } from "@/server/middleware/auth-guard";
import { searchRestaurants } from "@/server/services/restaurant.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawParams = Object.fromEntries(url.searchParams.entries());
    const params = restaurantQuerySchema.parse(rawParams);

    const result = await searchRestaurants(params);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
