"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, LoaderCircle, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CartView, OrderPreviewResult, OrderSummaryView } from "@/types/domain";

function messageFrom(payload: unknown, fallback: string): string {
  return typeof payload === "object" && payload !== null && "error" in payload &&
    typeof payload.error === "string"
    ? payload.error
    : fallback;
}

export function CartCheckout() {
  const [cart, setCart] = useState<CartView | null>(null);
  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [order, setOrder] = useState<OrderSummaryView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [allowOverBudget, setAllowOverBudget] = useState(false);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);

  const loadCart = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/cart", { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(messageFrom(payload, "Your cart couldn't be loaded."));
      if (typeof payload !== "object" || payload === null || !("cart" in payload)) {
        throw new Error("The cart response was invalid.");
      }
      setCart(payload.cart as CartView);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Your cart couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  async function mutateCart(path: string, method: "PATCH" | "DELETE", body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path, {
        method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(messageFrom(payload, "The cart couldn't be updated."));
      if (typeof payload !== "object" || payload === null || !("cart" in payload)) {
        throw new Error("The cart response was invalid.");
      }
      setCart(payload.cart as CartView);
      setPreview(null);
      setHighValueConfirmed(false);
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : "The cart couldn't be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function createPreview() {
    setBusy(true);
    setError("");
    setPreview(null);
    setHighValueConfirmed(false);
    try {
      const response = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowOverBudget }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(messageFrom(payload, "Order preview failed. Check your cart and retry."));
      if (typeof payload !== "object" || payload === null || !("preview" in payload)) {
        throw new Error("The order preview response was invalid.");
      }
      setPreview(payload.preview as OrderPreviewResult);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Order preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmOrder() {
    if (!preview || busy) return;
    if (preview.pricing.totalPaise > 200_000 && !highValueConfirmed) {
      setHighValueConfirmed(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          highValueConfirmed,
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const code = typeof payload === "object" && payload !== null && "code" in payload &&
          typeof payload.code === "string" ? payload.code : "";
        if (["CART_CHANGED", "CONFIRMATION_EXPIRED", "INVALID_CONFIRMATION"].includes(code)) {
          setPreview(null);
          setHighValueConfirmed(false);
        }
        throw new Error(messageFrom(payload, "The order couldn't be placed. Create a fresh preview and retry."));
      }
      if (typeof payload !== "object" || payload === null || !("order" in payload)) {
        throw new Error("The order response was invalid.");
      }
      setOrder(payload.order as OrderSummaryView);
      setPreview(null);
      setHighValueConfirmed(false);
      await loadCart();
    } catch (placeError) {
      setError(placeError instanceof Error ? placeError.message : "The order couldn't be placed.");
    } finally {
      setBusy(false);
    }
  }

  async function clearCart() {
    if (!window.confirm("Remove every item from your cart?")) return;
    await mutateCart("/api/cart", "DELETE");
  }

  if (loading) {
    return <p className="flex items-center justify-center gap-2 py-16 text-sm text-brand-muted"><LoaderCircle className="h-4 w-4 animate-spin" />Loading your cart…</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-brand-primary">Your selection</p>
          <h1 className="font-display text-3xl font-semibold text-brand-text">Your cart</h1>
        </div>
        <Button asChild variant="outline"><Link href="/discover"><ArrowLeft className="h-4 w-4" />Browse restaurants</Link></Button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {order && (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          Order {order.orderNumber} confirmed. <Link className="font-semibold underline" href="/orders">Track order</Link>
        </div>
      )}

      {!cart?.items.length ? (
        <Card className="p-10 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-brand-primary" />
          <h2 className="mt-4 text-lg font-semibold">Your cart is empty</h2>
          <p className="mt-2 text-sm text-brand-muted">Choose a restaurant and add something tasty to get started.</p>
          <Button asChild className="mt-5"><Link href="/discover">Explore restaurants</Link></Button>
        </Card>
      ) : (
        <>
          <Card className="divide-y divide-brand-border p-5">
            <div className="flex items-start justify-between gap-3 pb-4">
              <div><h2 className="font-semibold">{cart.restaurant?.name}</h2><p className="text-sm text-brand-muted">{cart.restaurant?.city} · {cart.totalQuantity} items</p></div>
              <Button variant="outline" size="sm" onClick={() => void clearCart()} disabled={busy}><Trash2 className="h-4 w-4" />Clear cart</Button>
            </div>
            {cart.items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-[140px] flex-1">
                  <p className="font-medium">{item.dishName}</p>
                  <p className="text-sm text-brand-muted">₹{item.unitPriceInr.toFixed(2)} each</p>
                  {item.safety.message && <p className="mt-1 text-xs text-amber-800">{item.safety.message}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="icon" aria-label={`Decrease ${item.dishName} quantity`} disabled={busy} onClick={() => item.quantity === 1 ? void mutateCart(`/api/cart/items/${item.id}`, "DELETE") : void mutateCart(`/api/cart/items/${item.id}`, "PATCH", { quantity: item.quantity - 1 })}><Minus className="h-4 w-4" /></Button>
                  <span className="w-6 text-center">{item.quantity}</span>
                  <Button variant="outline" size="icon" aria-label={`Increase ${item.dishName} quantity`} disabled={busy || item.quantity >= 50} onClick={() => void mutateCart(`/api/cart/items/${item.id}`, "PATCH", { quantity: item.quantity + 1 })}><Plus className="h-4 w-4" /></Button>
                </div>
                <p className="min-w-20 text-right font-semibold">₹{item.lineTotalInr.toFixed(2)}</p>
                <Button variant="ghost" size="icon" aria-label={`Remove ${item.dishName}`} disabled={busy} onClick={() => void mutateCart(`/api/cart/items/${item.id}`, "DELETE")}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-2 p-5 text-sm">
            <h2 className="mb-3 font-semibold">Price details</h2>
            <div className="flex justify-between"><span>Subtotal</span><span>₹{(cart.pricing.subtotalPaise / 100).toFixed(2)}</span></div>
            <div className="flex justify-between"><span>Delivery fee</span><span>₹{(cart.pricing.deliveryFeePaise / 100).toFixed(2)}</span></div>
            <div className="flex justify-between"><span>GST ({cart.pricing.taxRatePercent}%)</span><span>₹{(cart.pricing.taxPaise / 100).toFixed(2)}</span></div>
            {cart.pricing.discountPaise > 0 && <div className="flex justify-between"><span>Discount</span><span>-₹{(cart.pricing.discountPaise / 100).toFixed(2)}</span></div>}
            <div className="flex justify-between border-t border-brand-border pt-3 text-base font-bold"><span>Total payable</span><span>{cart.pricing.totalFormatted}</span></div>
            <p className="text-xs text-brand-muted">Your budget: ₹{cart.pricing.budget.budgetInr} · {cart.pricing.budget.withinBudget ? "Within budget" : `Over by ₹${cart.pricing.budget.overBudgetByInr}`}</p>
            {!cart.pricing.budget.withinBudget && (
              <label className="flex items-center gap-2 pt-2 text-sm">
                <input type="checkbox" checked={allowOverBudget} onChange={(event) => { setAllowOverBudget(event.target.checked); setPreview(null); }} />
                I understand this order exceeds my profile budget
              </label>
            )}
          </Card>

          {preview ? (
            <Card className="space-y-3 border-brand-primary/30 p-5">
              <h2 className="font-semibold">Review order · {preview.restaurant.name}</h2>
              <p className="text-sm text-brand-muted">{preview.items.map((item) => `${item.quantity} × ${item.dishName}`).join(", ")}</p>
              <div className="space-y-1 border-t border-brand-border pt-3 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>₹{preview.pricing.subtotalInr.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Delivery fee</span><span>₹{preview.pricing.deliveryFeeInr.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>GST ({preview.pricing.taxRatePercent}%)</span><span>₹{preview.pricing.taxInr.toFixed(2)}</span></div>
                {preview.pricing.discountPaise > 0 && <div className="flex justify-between"><span>Discount</span><span>-₹{preview.pricing.discountInr.toFixed(2)}</span></div>}
                <div className="flex justify-between border-t border-brand-border pt-2 font-bold"><span>Total payable</span><span>{preview.pricing.totalFormatted}</span></div>
              </div>
              <p className="text-xs text-brand-muted">Preview only — no order has been placed. Confirmation expires at {new Date(preview.expiresAt).toLocaleTimeString()}.</p>
              {preview.pricing.totalPaise > 200_000 && <p className="text-sm text-amber-800">Above ₹2,000: select confirm once, review the additional prompt, then confirm again.</p>}
              <Button className="w-full" disabled={busy} onClick={() => void confirmOrder()}>
                {busy ? "Placing order…" : preview.pricing.totalPaise > 200_000 && !highValueConfirmed ? `Confirm ₹${preview.pricing.totalInr} — continue` : preview.pricing.totalPaise > 200_000 ? "Confirm again & place order" : "Confirm & place order"}
              </Button>
            </Card>
          ) : (
            <Button className="w-full" size="lg" disabled={busy || cart.items.some((item) => !item.safety.allowed) || (!cart.pricing.budget.withinBudget && !allowOverBudget)} onClick={() => void createPreview()}>
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              Review order
            </Button>
          )}
        </>
      )}
    </div>
  );
}
