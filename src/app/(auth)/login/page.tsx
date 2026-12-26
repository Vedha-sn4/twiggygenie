import Link from "next/link";
import { redirect } from "next/navigation";
import { TwiggyLogo } from "@/components/shared/twiggy-logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/features/auth/login-form";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUserFromSession();
  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-organic-grid flex flex-col">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-8 sm:px-6 lg:px-8">
        <TwiggyLogo href="/" />
        <Link
          href="/signup"
          className="text-sm font-semibold text-brand-primary hover:underline"
        >
          Create account
        </Link>
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 items-center px-4 pb-16 sm:px-6">
        <Card className="w-full shadow-card">
          <CardHeader className="text-center">
            <CardTitle className="font-display text-3xl">Welcome back</CardTitle>
            <CardDescription>
              Sign in to access your dietary profile, saved preferences, and Twiggy Genie workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
