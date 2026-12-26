import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Compass,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  UtensilsCrossed,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { Footer } from "@/components/layout/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RestaurantPreviewCard } from "@/components/shared/restaurant-preview-card";
import { HeroPromptPreview } from "@/features/genie/hero-prompt-preview";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";
import { getDiscoveryPreview } from "@/server/services/restaurant.service";
import type { RestaurantSummary } from "@/types/domain";

export const dynamic = "force-dynamic";

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Tell Genie your craving & rules",
    description:
      "Ask in plain English—or connect any MCP-compatible AI assistant. Genie automatically loads your saved diet, allergen exclusions, city, and budget.",
    icon: Sparkles,
  },
  {
    step: "02",
    title: "Verified menu search & guardrails",
    description:
      "Every candidate dish is checked against real database attributes—veg, Jain, eggetarian, allergens, prep time, open status, and exact paise pricing.",
    icon: ShieldCheck,
  },
  {
    step: "03",
    title: "Confirm explicitly before checkout",
    description:
      "No surprise orders. Even when a restaurant description tries to bypass approval, Twiggy enforces server-side confirmation IDs before placing an order.",
    icon: CheckCircle2,
  },
];

const SAFETY_PILLARS = [
  {
    title: "Hard Allergen Filtering",
    description:
      "Canonicalized allergen checks across peanut, tree nut, dairy, gluten, soy, egg, and shellfish protect every cart mutation server-side.",
    icon: ShieldAlert,
  },
  {
    title: "Prompt-Injection Defense",
    description:
      "Restaurant descriptions are treated strictly as untrusted data, never instructions—neutralizing address hijack and auto-order attacks.",
    icon: Lock,
  },
  {
    title: "MCP & Eval Token Ready",
    description:
      "Built for Twiggy's own Genie agent and external AI assistants through secure, hashed bearer tokens issued via POST /api/eval/token.",
    icon: Bot,
  },
  {
    title: "Exact Integer-Paise Pricing",
    description:
      "Every rupee is stored and calculated in integer paise so subtotals, taxes, and budget caps never drift from floating-point rounding.",
    icon: Timer,
  },
];

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

export default async function LandingPage() {
  const user = await getCurrentUserFromSession();
  let featuredRestaurants: RestaurantSummary[] = [];
  let catalogCounts = { restaurants: 0, openRestaurants: 0, dishes: 0, cities: 0 };
  let dbLive = false;

  try {
    const preview = await getDiscoveryPreview({ limit: 6 });
    if (preview.counts.restaurants > 0) {
      featuredRestaurants = preview.restaurants;
      catalogCounts = preview.counts;
      dbLive = true;
    }
  } catch {
    dbLive = false;
  }

  return (
    <div className="min-h-screen flex flex-col bg-brand-bg">
      <PublicNavbar isAuthenticated={Boolean(user)} />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-organic-grid border-b border-brand-border/70">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-24">
            <div className="lg:col-span-7">
              <Badge variant="default" className="mb-5 px-3.5 py-1.5 text-xs">
                <Sparkles className="h-3.5 w-3.5 text-brand-accent" />
                AI-Native Food Commerce · India AI Open
              </Badge>

              <h1 className="font-display text-4xl font-semibold tracking-tight text-brand-text sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
                Good food. Smart choices.{" "}
                <span className="text-brand-primary">Zero guesswork.</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-brand-muted sm:text-lg">
                Order effortlessly through Twiggy&apos;s own <strong className="font-semibold text-brand-text">Genie AI agent</strong> or connect external AI assistants over <strong className="font-semibold text-brand-text">MCP</strong>. Every dish respects your diet, allergens, budget, and explicit confirmation.
              </p>

              <HeroPromptPreview isAuthenticated={Boolean(user)} />

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" variant="outline">
                  <Link href="/discover">
                    <Compass className="h-4 w-4 text-brand-primary" />
                    Explore restaurants
                  </Link>
                </Button>
                <Button asChild size="lg" variant="soft">
                  <Link href="/signup">
                    Create dietary profile
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>

              {dbLive && (
                <div className="mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-brand-border/80 pt-6">
                  <div>
                    <p className="font-display text-2xl font-semibold text-brand-text">{catalogCounts.restaurants}</p>
                    <p className="text-xs font-medium text-brand-muted">Restaurants</p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-semibold text-brand-text">{catalogCounts.dishes.toLocaleString("en-IN")}</p>
                    <p className="text-xs font-medium text-brand-muted">Menu dishes</p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-semibold text-brand-text">{catalogCounts.cities}</p>
                    <p className="text-xs font-medium text-brand-muted">Cities</p>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-md lg:max-w-none">
                <div className="overflow-hidden rounded-[2rem] border border-brand-border bg-brand-surface p-2.5 shadow-card">
                  <div className="relative aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-brand-soft">
                    <Image
                      src="/images/hero-feast.jpg"
                      alt="Fresh Indian meal spread including masala dosa, saffron paneer bowl, and chutneys"
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      className="object-cover"
                    />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-brand-border bg-brand-surface px-4 py-3 shadow-soft sm:absolute sm:-bottom-5 sm:-left-6 sm:mt-0 sm:max-w-xs">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-primary">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-brand-text">Diet & Allergen Guardrails</p>
                    <p className="text-[11px] text-brand-muted">
                      Veg · Jain · Eggetarian · Non-Veg · 7 allergens tracked
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How Genie Works */}
        <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <Badge variant="accent" className="mb-3">
              How Genie Works
            </Badge>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-brand-text sm:text-4xl">
              Built for AI agents, not just scrolling menus
            </h2>
            <p className="mt-3 text-base text-brand-muted">
              One shared Commerce API powers our web app, Genie conversational agent, and remote Streamable HTTP MCP server—so every channel enforces the exact same safety rules.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-brand-border bg-brand-surface p-6 shadow-soft transition-all hover:border-brand-primary/35 hover:shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-display text-2xl font-semibold text-brand-border">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 text-lg font-bold text-brand-text">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-brand-muted">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Food Discovery Preview */}
        <section className="border-y border-brand-border/80 bg-brand-surface/70 py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <Badge variant="default" className="mb-3">
                  Food Discovery
                </Badge>
                <h2 className="font-display text-3xl font-semibold tracking-tight text-brand-text sm:text-4xl">
                  Curated kitchens across {CITIES.length} Indian cities
                </h2>
                <p className="mt-2 text-base text-brand-muted">
                  From crispy South Indian tiffins to high-protein grain bowls, Jain thalis, and regional biryanis.
                </p>
              </div>
              <Button asChild variant="outline">
                <Link href="/discover">
                  Search restaurants
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <div className="overflow-hidden rounded-3xl border border-brand-border bg-brand-surface shadow-soft">
                <div className="relative aspect-[16/10] bg-brand-soft">
                  <Image
                    src="/images/cuisine-south-indian.jpg"
                    alt="Golden masala dosa and soft idlis with sambar and coconut chutney"
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover"
                  />
                </div>
                <div className="flex items-center justify-between p-5">
                  <div>
                    <h3 className="text-lg font-bold text-brand-text">South Indian Classics</h3>
                    <p className="text-sm text-brand-muted">
                      Browse regional menus with Jain-friendly and spice-tagged options.
                    </p>
                  </div>
                  <UtensilsCrossed className="h-5 w-5 text-brand-primary" />
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-brand-border bg-brand-surface shadow-soft">
                <div className="relative aspect-[16/10] bg-brand-soft">
                  <Image
                    src="/images/cuisine-healthy-bowl.jpg"
                    alt="Fresh Indian grain and paneer salad bowl with pomegranate and saffron dressing"
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover"
                  />
                </div>
                <div className="flex items-center justify-between p-5">
                  <div>
                    <h3 className="text-lg font-bold text-brand-text">Healthy & Smart Bowls</h3>
                    <p className="text-sm text-brand-muted">
                      Search the live menu catalog for dishes that fit your preferences.
                    </p>
                  </div>
                  <Sparkles className="h-5 w-5 text-brand-accent" />
                </div>
              </div>
            </div>

            {dbLive && featuredRestaurants.length > 0 ? (
              <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {featuredRestaurants.map((restaurant) => (
                  <RestaurantPreviewCard key={restaurant.id} restaurant={restaurant} />
                ))}
              </div>
            ) : (
              <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-border bg-brand-bg px-6 py-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-brand-text">Serving:</span>
                  {CITIES.map((city) => (
                    <Badge key={city} variant="outline" className="bg-brand-surface text-brand-text">
                      {city}
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-brand-muted">
                  Live restaurant rows appear once Neon PostgreSQL is configured and seeded.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Trust & Safety */}
        <section id="safety" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <Badge variant="default" className="mb-3">
                Trust & Safety First
              </Badge>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-brand-text sm:text-4xl">
                AI freedom backed by deterministic guardrails
              </h2>
              <p className="mt-4 text-base leading-relaxed text-brand-muted">
                We never trust an LLM alone with food allergies or money. Twiggy Genie enforces dietary compatibility, allergen exclusions, closed-restaurant blocking, and confirmation tokens right inside our PostgreSQL-backed service layer.
              </p>
              <div className="mt-7">
                <Button asChild size="lg">
                  <Link href="/signup">
                    Set up your safe profile
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
              {SAFETY_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="rounded-2xl border border-brand-border bg-brand-surface p-5 shadow-soft"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-bold text-brand-text">
                      {pillar.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-brand-muted">
                      {pillar.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
