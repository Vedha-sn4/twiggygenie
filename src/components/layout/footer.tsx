import Link from "next/link";
import { TwiggyLogo } from "@/components/shared/twiggy-logo";
import { ShieldCheck, Sparkles, Utensils } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-brand-border bg-brand-surface">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <TwiggyLogo href="/" />
            <p className="mt-4 max-w-md text-sm leading-relaxed text-brand-muted">
              Good food. Smart choices. Zero guesswork. Twiggy Genie is an AI-native food commerce platform designed for safe, verified ordering through our Genie assistant and remote MCP tools.
            </p>
            <div className="mt-5 flex flex-wrap gap-4 text-xs font-medium text-brand-muted">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-brand-primary" />
                Allergen-checked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Utensils className="h-4 w-4 text-brand-primary" />
                6 Indian cities
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-brand-accent" />
                MCP-ready architecture
              </span>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-text">
              Platform
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-brand-muted">
              <li>
                <Link href="/discover" className="hover:text-brand-primary transition-colors">
                  Discover Restaurants
                </Link>
              </li>
              <li>
                <Link href="/genie" className="hover:text-brand-primary transition-colors">
                  Genie AI Assistant
                </Link>
              </li>
              <li>
                <Link href="/orders" className="hover:text-brand-primary transition-colors">
                  Order Tracking
                </Link>
              </li>
              <li>
                <Link href="/#safety" className="hover:text-brand-primary transition-colors">
                  Safety Guardrails
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-text">
              Account
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-brand-muted">
              <li>
                <Link href="/signup" className="hover:text-brand-primary transition-colors">
                  Create account
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-brand-primary transition-colors">
                  Log in
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-brand-primary transition-colors">
                  Customer Dashboard
                </Link>
              </li>
              <li>
                <Link href="/profile" className="hover:text-brand-primary transition-colors">
                  Diet & Allergen Profile
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-brand-border pt-6 text-xs text-brand-muted sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Twiggy Genie · Built for India AI Open</p>
          <p>Exact paise pricing · Argon2id auth · Zero guesswork</p>
        </div>
      </div>
    </footer>
  );
}
