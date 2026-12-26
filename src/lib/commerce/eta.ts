import type { EtaEstimate } from "@/types/domain";

/**
 * Reference city-center coordinates used only when a user does not provide exact lat/lng.
 * Explicitly NOT live GPS tracking.
 */
export const CITY_REFERENCE_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const EARTH_RADIUS_KM = 6371;
const AVERAGE_CITY_SPEED_KMH = 22; // conservative urban courier speed
const DISPATCH_HANDOFF_MINUTES = 4;
const DEFAULT_TRAVEL_MINUTES = 14;
const MIN_TRAVEL_MINUTES = 6;
const MAX_TRAVEL_MINUTES = 45;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function estimateDeliveryEta(params: {
  prepMinutes: number;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  restaurantCity?: string | null;
  userLat?: number | null;
  userLng?: number | null;
}): EtaEstimate {
  const prepMinutes = Math.max(1, Math.round(params.prepMinutes));
  const hasRestCoords =
    typeof params.restaurantLat === "number" &&
    Number.isFinite(params.restaurantLat) &&
    typeof params.restaurantLng === "number" &&
    Number.isFinite(params.restaurantLng);

  const cityCenter = params.restaurantCity
    ? CITY_REFERENCE_COORDS[params.restaurantCity]
    : undefined;

  const targetLat =
    typeof params.userLat === "number" && Number.isFinite(params.userLat)
      ? params.userLat
      : cityCenter?.lat;
  const targetLng =
    typeof params.userLng === "number" && Number.isFinite(params.userLng)
      ? params.userLng
      : cityCenter?.lng;

  if (hasRestCoords && typeof targetLat === "number" && typeof targetLng === "number") {
    const straightKm = haversineDistanceKm(
      params.restaurantLat!,
      params.restaurantLng!,
      targetLat,
      targetLng
    );
    // Urban road factor ~1.3x straight-line distance
    const roadMinutes = Math.ceil(((straightKm * 1.3) / AVERAGE_CITY_SPEED_KMH) * 60);
    const travelMinutes = Math.min(
      MAX_TRAVEL_MINUTES,
      Math.max(MIN_TRAVEL_MINUTES, roadMinutes + DISPATCH_HANDOFF_MINUTES)
    );
    return {
      prepMinutes,
      travelMinutes,
      totalMinutes: prepMinutes + travelMinutes,
      distanceKm: straightKm,
      basis: "coordinates_and_prep",
      isLiveTracking: false,
    };
  }

  return {
    prepMinutes,
    travelMinutes: DEFAULT_TRAVEL_MINUTES,
    totalMinutes: prepMinutes + DEFAULT_TRAVEL_MINUTES,
    distanceKm: null,
    basis: "prep_with_default_travel",
    isLiveTracking: false,
  };
}
