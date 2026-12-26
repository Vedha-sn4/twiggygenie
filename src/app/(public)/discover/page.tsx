import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { CustomerNavbar } from "@/components/layout/customer-navbar";
import { Footer } from "@/components/layout/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DiscoverSearchPanel } from "./search-panel";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";

export const dynamic = "force-dynamic";

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: { city?: string; search?: string };
}) {
  const user = await getCurrentUserFromSession();

  return (
    <div className="min-h-screen flex flex-col bg-brand-bg">
      {user ? (
        <CustomerNavbar userName={user.name} />
      ) : (
        <PublicNavbar isAuthenticated={false} />
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 border-b border-brand-border pb-7 sm:flex-row sm:items-end">
          <div>
            <Badge variant="default" className="mb-3">
              <Compass className="h-3.5 w-3.5" />
              Restaurant discovery
            </Badge>
            <h1 className="font-display text-3xl font-semibold text-brand-text sm:text-4xl">
              Find your next favourite
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-brand-muted sm:text-base">
              Search real restaurant and menu data. Filter by city, dietary preference and dish budget.
            </p>
          </div>
          {!user && (
            <Button asChild>
              <Link href="/signup">
                Create an account <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>

        <DiscoverSearchPanel
          initialCity={
            (typeof searchParams.city === "string" ? searchParams.city : "") ||
            user?.city ||
            ""
          }
          initialSearch={typeof searchParams.search === "string" ? searchParams.search : ""}
        />
      </main>

      <Footer />
    </div>
  );
}
