import Link from "next/link";
import { MapPin, Star, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { RestaurantDiscoveryItem, RestaurantSummary } from "@/types/domain";

function formatPriceBand(band: number): string {
  return "₹".repeat(Math.min(Math.max(band, 1), 4));
}

export function RestaurantPreviewCard({
  restaurant,
}: {
  restaurant: RestaurantSummary | RestaurantDiscoveryItem;
}) {
  return (
    <Link
      href={`/restaurants/${encodeURIComponent(restaurant.id)}`}
      className="group flex flex-col justify-between rounded-2xl border border-brand-border bg-brand-surface p-5 shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-primary/35 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
      aria-label={`View ${restaurant.name} menu`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <Badge variant="default" className="mb-2.5">
              {restaurant.cuisine}
            </Badge>
            <h3 className="text-lg font-bold text-brand-text group-hover:text-brand-primary transition-colors">
              {restaurant.name}
            </h3>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-accentSoft px-2.5 py-1 text-xs font-bold text-[#8A5A00]">
            <Star className="h-3.5 w-3.5 fill-brand-accent text-brand-accent" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-brand-muted">
          {/* Restaurant descriptions are rendered strictly as plain text (never HTML or instructions). */}
          {restaurant.cuisine} kitchen in {restaurant.city}
          {restaurant.dishCount !== undefined ? ` · ${restaurant.dishCount} dishes` : ""}.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/80 pt-3.5 text-xs font-medium text-brand-muted">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5 text-brand-primary" />
          {restaurant.city}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5 text-brand-primary" />
          {restaurant.openHours}
        </span>
        <span className="font-semibold text-brand-text">
          {formatPriceBand(restaurant.priceBand)}
        </span>
        {"eta" in restaurant && (
          <span className="font-semibold text-brand-primary">
            {restaurant.eta.totalMinutes} min delivery
          </span>
        )}
      </div>
    </Link>
  );
}
