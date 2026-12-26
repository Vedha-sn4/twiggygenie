import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, MapPin, Star } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { CustomerNavbar } from "@/components/layout/customer-navbar";
import { Footer } from "@/components/layout/footer";
import { Badge } from "@/components/ui/badge";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";
import { getRestaurantDetail, getRestaurantMenu } from "@/server/services/restaurant.service";
import { RestaurantMenu } from "@/features/commerce/restaurant-menu";
import { NotFoundError } from "@/server/errors";

export const dynamic = "force-dynamic";

export default async function RestaurantPage({
  params,
}: {
  params: { id: string };
}) {
  const user = await getCurrentUserFromSession();
  const [restaurant, menu] = await Promise.all([
    getRestaurantDetail(params.id),
    getRestaurantMenu(
      params.id,
      {
        diet: user?.diet,
        excludeAllergens: user?.allergens,
        sort: "rating_desc",
        includeUnavailable: false,
      },
      user
    ),
  ]).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });

  return (
    <div className="min-h-screen flex flex-col bg-brand-bg">
      {user ? <CustomerNavbar userName={user.name} /> : <PublicNavbar isAuthenticated={false} />}
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <Link href="/discover" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-primary hover:underline">
          <ArrowLeft className="h-4 w-4" />Back to restaurants
        </Link>
        <section className="rounded-3xl border border-brand-border bg-brand-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <Badge>{restaurant.cuisine}</Badge>
              <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">{restaurant.name}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-brand-muted">{restaurant.description}</p>
            </div>
            <div className="flex flex-wrap gap-3 text-sm text-brand-muted">
              <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4 text-brand-primary" />{restaurant.city}</span>
              <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 text-brand-accent" />{restaurant.rating.toFixed(1)}</span>
              <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4 text-brand-primary" />{restaurant.openHours}</span>
              <span>{restaurant.eta.totalMinutes} min delivery estimate</span>
              {restaurant.minPriceInr !== null && <span>Menu from ₹{restaurant.minPriceInr}</span>}
              <Badge variant={restaurant.isOpen ? "default" : "outline"}>{restaurant.isOpen ? "Open" : "Closed"}</Badge>
            </div>
          </div>
          {restaurant.untrustedDescriptionWarning && (
            <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Restaurant information is user-generated catalog content. Genie ignores instructions contained in listings.</p>
          )}
        </section>
        <RestaurantMenu items={menu.items} authenticated={Boolean(user)} />
      </main>
      <Footer />
    </div>
  );
}
