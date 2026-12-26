import { NextResponse } from "next/server";
import { handleRouteError } from "@/server/middleware/auth-guard";
import { getRestaurantDetail } from "@/server/services/restaurant.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const url = new URL(request.url);
    const latParam = url.searchParams.get("lat");
    const lngParam = url.searchParams.get("lng");
    const lat = latParam !== null && Number.isFinite(Number(latParam)) ? Number(latParam) : undefined;
    const lng = lngParam !== null && Number.isFinite(Number(lngParam)) ? Number(lngParam) : undefined;

    const restaurant = await getRestaurantDetail(context.params.id, { lat, lng });
    return NextResponse.json({ restaurant }, { status: 200 });
  } catch (error) {
    return handleRouteError(error);
  }
}
