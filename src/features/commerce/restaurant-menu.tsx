"use client";

import Link from "next/link";
import { useState } from "react";
import { LoaderCircle, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CartView, DishMenuItem } from "@/types/domain";

export function RestaurantMenu({
  items,
  authenticated,
}: {
  items: DishMenuItem[];
  authenticated: boolean;
}) {
  const [busyDish, setBusyDish] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function addItem(dish: DishMenuItem) {
    setBusyDish(dish.id);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const detail =
          typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "This dish couldn't be added.";
        throw new Error(detail);
      }
      if (typeof payload !== "object" || payload === null || !("cart" in payload)) {
        throw new Error("The cart response was invalid.");
      }
      const cart = payload.cart as CartView;
      setMessage(`${dish.name} added to cart · ${cart.totalQuantity} item${cart.totalQuantity === 1 ? "" : "s"}.`);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "This dish couldn't be added.");
    } finally {
      setBusyDish("");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div><h2 className="font-display text-2xl font-semibold">Available menu</h2><p className="text-sm text-brand-muted">Prices and availability come from the restaurant catalog.</p></div>
        {authenticated && <Button asChild variant="outline"><Link href="/cart"><ShoppingBag className="h-4 w-4" />View cart</Link></Button>}
      </div>
      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{message}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {items.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((dish) => {
            const safe = dish.safety?.compatibleWithUserProfile !== false;
            return (
              <Card key={dish.id} className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{dish.name}</h3><span className="shrink-0 font-semibold">{dish.priceFormatted}</span></div>
                  <p className="mt-2 text-xs text-brand-muted">{dish.category} · {dish.vegType === "veg" ? "Vegetarian" : dish.vegType === "egg" ? "Contains egg" : "Non-vegetarian"} · {dish.prepMinutes} min prep</p>
                  <p className="mt-2 text-xs text-brand-muted">Allergens: {dish.allergenMetadataStatus === "unknown" ? "information unavailable" : dish.allergens.length ? dish.allergens.join(", ") : "none declared"}</p>
                  {!safe && <p className="mt-2 text-xs text-amber-800">{dish.safety?.message ?? "This dish does not match your saved dietary preferences."}</p>}
                </div>
                {authenticated ? (
                  <Button onClick={() => void addItem(dish)} disabled={!safe || !dish.isAvailable || busyDish === dish.id}>
                    {busyDish === dish.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />}
                    {dish.isAvailable && safe ? "Add to cart" : "Unavailable for your profile"}
                  </Button>
                ) : (
                  <Button asChild variant="outline"><Link href="/login">Sign in to order</Link></Button>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="p-8 text-center text-sm text-brand-muted">No available dishes match the selected safety preferences.</Card>
      )}
    </section>
  );
}
