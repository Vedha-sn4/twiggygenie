import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, Sparkles, Leaf } from "lucide-react";
import { TwiggyLogo } from "@/components/shared/twiggy-logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignupForm } from "@/features/auth/signup-form";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: { prompt?: string };
}) {
  const user = await getCurrentUserFromSession();
  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-organic-grid">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          <TwiggyLogo href="/" />
          <Link
            href="/login"
            className="text-sm font-semibold text-brand-primary hover:underline"
          >
            Log in instead
          </Link>
        </div>

        <div className="mt-10 grid items-start gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5 lg:sticky lg:top-10">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-brand-text sm:text-4xl">
              Personalize your safe food profile
            </h1>
            <p className="mt-3 text-base leading-relaxed text-brand-muted">
              Twiggy Genie uses your city, dietary rule, allergen exclusions, and budget as hard constraints on every recommendation and MCP tool call.
            </p>

            <ul className="mt-8 space-y-4">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-primary">
                  <Leaf className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-text">
                    Full Indian diet support
                  </p>
                  <p className="text-xs text-brand-muted">
                    Vegetarian, Jain, Eggetarian, and Non-Veg preferences stored explicitly.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-accentSoft text-[#9A6500]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-text">
                    Argon2id + HTTP-only sessions
                  </p>
                  <p className="text-xs text-brand-muted">
                    Your password is never stored in plaintext or returned by any API.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-primary">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-text">
                    Ready for Genie & MCP
                  </p>
                  <p className="text-xs text-brand-muted">
                    One profile powers web checkout, Genie AI chat, and external AI assistants.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          <Card className="lg:col-span-7 shadow-card">
            <CardHeader>
              <CardTitle className="text-2xl font-display">Create your account</CardTitle>
              <CardDescription>
                Fill in your delivery and dietary details to unlock your Twiggy Genie dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <SignupForm initialPrompt={searchParams.prompt ?? ""} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
