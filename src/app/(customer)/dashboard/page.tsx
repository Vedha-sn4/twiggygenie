import Link from "next/link";
import {
  ArrowRight,
  Compass,
  Leaf,
  MapPin,
  Package,
  ShieldAlert,
  Sparkles,
  UserCog,
  Wallet,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { RestaurantPreviewCard } from "@/components/shared/restaurant-preview-card";
import { formatInrFromPaise } from "@/lib/utils/money";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";
import { getDiscoveryPreview } from "@/server/services/restaurant.service";
import { listUserOrders } from "@/server/services/order.service";
import type { RestaurantSummary } from "@/types/domain";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const DIET_LABELS: Record<string, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export default async function DashboardPage() {
  const user = await getCurrentUserFromSession();
  if (!user) redirect("/login");

  const recentOrders = (await listUserOrders(user, { page: 1, limit: 2 })).orders;
  const firstName = user.name.split(" ")[0] ?? user.name;
  let cityRestaurants: RestaurantSummary[] = [];

  try {
    const preview = await getDiscoveryPreview({ city: user.city, limit: 3 });
    cityRestaurants = preview.restaurants;
  } catch {
    cityRestaurants = [];
  }

  return (
    <div className="space-y-8">
      {/* Greeting Header */}
      <section className="overflow-hidden rounded-3xl border border-brand-border bg-brand-surface p-6 shadow-soft sm:p-8 bg-organic-grid">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <p className="mb-3 text-sm font-semibold text-brand-primary">
              Your Food Dashboard
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-brand-text sm:text-4xl">
              Hello, {firstName}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-brand-muted sm:text-base">
              Good food. Smart choices. Your dietary preferences and delivery details are ready for {user.city}.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/profile">
                <UserCog className="h-4 w-4" />
                Edit profile
              </Link>
            </Button>
            <Button asChild>
              <Link href="/discover">
                <Compass className="h-4 w-4" />
                Browse restaurants
              </Link>
            </Button>
          </div>
        </div>

        <form action="/discover" className="mt-7 flex flex-col gap-3 sm:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search restaurants, cuisines or dishes</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
            <input
              type="search"
              name="search"
              placeholder="Search restaurants, cuisines or dishes..."
              className="h-12 w-full rounded-xl border border-brand-border bg-white pl-11 pr-4 text-sm outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
            />
          </label>
          <input type="hidden" name="city" value={user.city} />
          <Button type="submit" className="h-12 shrink-0">
            <Search className="h-4 w-4" />
            Search Restaurants
          </Button>
          <Button asChild variant="soft" className="h-12 shrink-0">
            <Link href="/genie">
              <Sparkles className="h-4 w-4" />
              Chat with Genie
            </Link>
          </Button>
        </form>

        {/* Profile Metrics */}
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-brand-border bg-brand-surface/90 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-muted">
              <Leaf className="h-3.5 w-3.5 text-brand-primary" />
              Diet Rule
            </p>
            <p className="mt-2 text-lg font-bold text-brand-text">
              {DIET_LABELS[user.diet] ?? user.diet}
            </p>
          </div>

          <div className="rounded-2xl border border-brand-border bg-brand-surface/90 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-muted">
              <MapPin className="h-3.5 w-3.5 text-brand-primary" />
              City
            </p>
            <p className="mt-2 text-lg font-bold text-brand-text">{user.city}</p>
          </div>

          <div className="rounded-2xl border border-brand-border bg-brand-surface/90 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-muted">
              <Wallet className="h-3.5 w-3.5 text-brand-accent" />
              Default Budget
            </p>
            <p className="mt-2 text-lg font-bold text-brand-text">
              {formatInrFromPaise(user.defaultBudgetPaise)}
            </p>
          </div>

          <div className="rounded-2xl border border-brand-border bg-brand-surface/90 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-muted">
              <ShieldAlert className="h-3.5 w-3.5 text-brand-accent" />
              Allergen Preferences
            </p>
            <p className="mt-2 text-sm font-semibold text-brand-text capitalize">
              {user.allergens.length > 0
                ? user.allergens.map((a) => a.replace("_", " ")).join(", ")
                : "None configured"}
            </p>
          </div>
        </div>
      </section>

      {/* Genie Entry + Recent Orders */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 border-brand-primary/25 bg-gradient-to-br from-brand-surface to-brand-soft/60">
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-primary text-white">
                <Sparkles className="h-5 w-5" />
              </div>
            </div>
            <CardTitle className="mt-3 font-display text-2xl">
              Genie AI Ordering Agent
            </CardTitle>
            <CardDescription>
              Tell Genie what you&apos;re craving, explore real menus, and review your cart before confirming.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button asChild variant="soft">
              <Link href="/genie">
                Chat with Genie
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-primary">
                <Package className="h-5 w-5" />
              </div>
            </div>
            <CardTitle className="mt-2 text-lg">Recent Orders</CardTitle>
            <CardDescription>
              {recentOrders.length
                ? "Your latest confirmed orders and current delivery status."
                : "Your confirmed orders will appear here after checkout."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentOrders.length ? (
              <div className="space-y-2">
                {recentOrders.map((order) => (
                  <Link key={order.id} href="/orders" className="flex items-center justify-between gap-3 rounded-xl bg-brand-bg p-3 text-sm hover:bg-brand-soft/60">
                    <span><span className="block font-semibold text-brand-text">{order.restaurantName}</span><span className="text-xs text-brand-muted">{order.orderNumber} · {order.status.replaceAll("_", " ")}</span></span>
                    <span className="shrink-0 font-semibold text-brand-text">{order.totalFormatted}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-brand-border bg-brand-bg p-4 text-xs text-brand-muted">
                Delivery address on file: <span className="font-medium text-brand-text">{user.address}</span>
              </div>
            )}
            <Button asChild variant="outline" className="mt-4">
              <Link href="/orders">View my orders<ArrowRight className="h-4 w-4" /></Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Restaurant Discovery Preview */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-brand-text">
              Restaurants in {user.city}
            </h2>
            <p className="text-sm text-brand-muted">
              Find a new favourite near you.
            </p>
          </div>
          <Link
            href="/discover"
            className="text-sm font-semibold text-brand-primary hover:underline"
          >
            Browse restaurants →
          </Link>
        </div>

        {cityRestaurants.length > 0 ? (
          <div className="grid gap-5 md:grid-cols-3">
            {cityRestaurants.map((restaurant) => (
              <RestaurantPreviewCard key={restaurant.id} restaurant={restaurant} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-brand-border bg-brand-surface p-8 text-center text-sm text-brand-muted">
            No restaurants to display right now. Please check back soon.
          </div>
        )}
      </section>
    </div>
  );
}
