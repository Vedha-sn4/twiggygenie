"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Check, Leaf, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DIET_VALUES,
  KNOWN_ALLERGENS,
  KNOWN_CITIES,
  type Diet,
} from "@/types/domain";
import { cn } from "@/lib/utils/cn";

const DIET_LABELS: Record<Diet, { label: string; hint: string }> = {
  veg: { label: "Vegetarian", hint: "No meat, seafood, or egg" },
  jain: { label: "Jain", hint: "Strict jain-friendly dishes" },
  eggetarian: { label: "Eggetarian", hint: "Vegetarian + egg dishes" },
  nonveg: { label: "Non-Veg", hint: "All cuisines allowed" },
};

const ALLERGEN_LABELS: Record<string, string> = {
  peanut: "Peanut",
  tree_nut: "Tree Nuts",
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  egg: "Egg",
  shellfish: "Shellfish",
};

export function SignupForm({ initialPrompt = "" }: { initialPrompt?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState("500");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          confirmPassword,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        issues?: Array<{ message: string }>;
      };

      if (!response.ok) {
        setError(
          payload.issues?.[0]?.message ??
            payload.error ??
            "Could not create account. Please check your details."
        );
        return;
      }

      router.push(
        initialPrompt.trim()
          ? `/genie?prompt=${encodeURIComponent(initialPrompt.trim().slice(0, 2000))}`
          : "/dashboard"
      );
      router.refresh();
    } catch {
      setError("Network error while creating account. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            placeholder="Ananya Rao"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="ananya@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            placeholder="Re-enter password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="city">City</Label>
          <select
            id="city"
            name="city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="flex h-11 w-full rounded-xl border border-brand-border bg-brand-surface px-4 py-2 text-sm text-brand-text shadow-sm focus-visible:outline-none focus-visible:border-brand-primary focus-visible:ring-2 focus-visible:ring-brand-primary/20"
          >
            {KNOWN_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="defaultBudget">Default meal budget (₹)</Label>
          <Input
            id="defaultBudget"
            name="defaultBudget"
            type="number"
            min={50}
            max={100000}
            step={1}
            required
            value={defaultBudget}
            onChange={(e) => setDefaultBudget(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="address">Delivery address</Label>
        <Input
          id="address"
          name="address"
          required
          placeholder="12th Main, Indiranagar, Bengaluru"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </div>

      <fieldset className="space-y-2.5">
        <legend className="text-sm font-medium text-brand-text flex items-center gap-1.5">
          <Leaf className="h-4 w-4 text-brand-primary" />
          Dietary preference
        </legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {DIET_VALUES.map((value) => {
            const selected = diet === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setDiet(value)}
                aria-pressed={selected}
                className={cn(
                  "flex items-start justify-between rounded-xl border px-4 py-3 text-left transition-all",
                  selected
                    ? "border-brand-primary bg-brand-soft ring-1 ring-brand-primary/30"
                    : "border-brand-border bg-brand-surface hover:border-brand-primary/40"
                )}
              >
                <span>
                  <span className="block text-sm font-semibold text-brand-text">
                    {DIET_LABELS[value].label}
                  </span>
                  <span className="block text-xs text-brand-muted">
                    {DIET_LABELS[value].hint}
                  </span>
                </span>
                {selected && (
                  <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary text-white">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-2.5">
        <legend className="text-sm font-medium text-brand-text">
          Allergens to strictly avoid{" "}
          <span className="font-normal text-brand-muted">(optional)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {KNOWN_ALLERGENS.map((allergen) => {
            const active = allergens.includes(allergen);
            return (
              <button
                key={allergen}
                type="button"
                onClick={() => toggleAllergen(allergen)}
                aria-pressed={active}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all",
                  active
                    ? "border-brand-accent bg-brand-accentSoft text-[#8A5A00]"
                    : "border-brand-border bg-brand-surface text-brand-muted hover:border-brand-primary/40 hover:text-brand-text"
                )}
              >
                {active ? "✓ " : ""}
                {ALLERGEN_LABELS[allergen] ?? allergen}
              </button>
            );
          })}
        </div>
      </fieldset>

      <Button type="submit" size="lg" className="w-full" disabled={loading}>
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Creating your Twiggy profile...
          </>
        ) : (
          <>
            Create account
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>

      <p className="text-center text-sm text-brand-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-brand-primary hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
