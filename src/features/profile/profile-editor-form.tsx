"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DIET_VALUES,
  KNOWN_ALLERGENS,
  KNOWN_CITIES,
  type Diet,
  type SafeUserProfile,
} from "@/types/domain";
import { cn } from "@/lib/utils/cn";

const DIET_NAMES: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export function ProfileEditorForm({ initialUser }: { initialUser: SafeUserProfile }) {
  const router = useRouter();
  const [name, setName] = useState(initialUser.name);
  const [city, setCity] = useState(initialUser.city);
  const [address, setAddress] = useState(initialUser.address);
  const [diet, setDiet] = useState<Diet>(initialUser.diet);
  const [allergens, setAllergens] = useState<string[]>(initialUser.allergens);
  const [defaultBudget, setDefaultBudget] = useState(String(initialUser.defaultBudgetInr));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
    setSaved(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Failed to update profile");
        return;
      }

      setSaved(true);
      router.refresh();
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {saved && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-brand-primary/30 bg-brand-soft px-4 py-3 text-sm font-medium text-brand-primary"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Your dietary & delivery preferences were saved.</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="profile-name">Full name</Label>
          <Input
            id="profile-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-email">Email (read-only)</Label>
          <Input id="profile-email" value={initialUser.email} disabled />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="profile-city">City</Label>
          <select
            id="profile-city"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setSaved(false);
            }}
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
          <Label htmlFor="profile-budget">Default budget (₹)</Label>
          <Input
            id="profile-budget"
            type="number"
            min={50}
            value={defaultBudget}
            onChange={(e) => {
              setDefaultBudget(e.target.value);
              setSaved(false);
            }}
            required
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="profile-address">Delivery address</Label>
        <Input
          id="profile-address"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setSaved(false);
          }}
          required
        />
      </div>

      <div className="space-y-2">
        <Label>Dietary preference</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DIET_VALUES.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDiet(d);
                setSaved(false);
              }}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all",
                diet === d
                  ? "border-brand-primary bg-brand-soft text-brand-primary"
                  : "border-brand-border bg-brand-surface text-brand-muted hover:text-brand-text"
              )}
            >
              {DIET_NAMES[d]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label>Allergens to avoid</Label>
        <div className="flex flex-wrap gap-2">
          {KNOWN_ALLERGENS.map((item) => {
            const active = allergens.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleAllergen(item)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition-all",
                  active
                    ? "border-brand-accent bg-brand-accentSoft text-[#8A5A00]"
                    : "border-brand-border bg-brand-surface text-brand-muted hover:text-brand-text"
                )}
              >
                {active ? "✓ " : ""}
                {item.replace("_", " ")}
              </button>
            );
          })}
        </div>
      </div>

      <Button type="submit" disabled={saving}>
        {saving ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Saving...
          </>
        ) : (
          <>
            <Save className="h-4 w-4" />
            Save changes
          </>
        )}
      </Button>
    </form>
  );
}
