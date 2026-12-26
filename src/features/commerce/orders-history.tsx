"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Package, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { OrderDetailView, OrderSummaryView } from "@/types/domain";

function responseError(payload: unknown): string {
  return typeof payload === "object" && payload !== null && "error" in payload &&
    typeof payload.error === "string"
    ? payload.error
    : "The request couldn't be completed. Please retry.";
}

function readableStatus(status: string) {
  return status.replaceAll("_", " ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}

export function OrdersHistory() {
  const [orders, setOrders] = useState<OrderSummaryView[]>([]);
  const [selected, setSelected] = useState<OrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyOrder, setBusyOrder] = useState("");
  const [error, setError] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/orders?page=1&limit=50", { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(responseError(payload));
      if (typeof payload !== "object" || payload === null || !("orders" in payload) || !Array.isArray(payload.orders)) {
        throw new Error("Order history returned an unexpected response.");
      }
      setOrders(payload.orders as OrderSummaryView[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Order history couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function trackOrder(id: string) {
    setBusyOrder(id);
    setError("");
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(id)}`, { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(responseError(payload));
      if (typeof payload !== "object" || payload === null || !("order" in payload)) {
        throw new Error("Order tracking returned an unexpected response.");
      }
      setSelected(payload.order as OrderDetailView);
    } catch (trackError) {
      setError(trackError instanceof Error ? trackError.message : "Order details couldn't be loaded.");
    } finally {
      setBusyOrder("");
    }
  }

  async function cancelOrder(id: string) {
    if (!window.confirm("Cancel this order? This action cannot be undone.")) return;
    setBusyOrder(id);
    setError("");
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by customer" }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) throw new Error(responseError(payload));
      setSelected(null);
      await loadOrders();
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "The order couldn't be cancelled.");
    } finally {
      setBusyOrder("");
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div><p className="text-sm font-semibold text-brand-primary">Your orders</p><h1 className="font-display text-3xl font-semibold">Order history & tracking</h1></div>
        <Button variant="outline" onClick={() => void loadOrders()} disabled={loading}><RefreshCw className="h-4 w-4" />Refresh</Button>
      </header>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {selected && (
        <Card className="space-y-4 border-brand-primary/30 p-5">
          <div className="flex items-start justify-between gap-4">
            <div><p className="font-semibold">{selected.orderNumber} · {selected.restaurantName}</p><p className="mt-1 text-sm text-brand-muted">{readableStatus(selected.status)} · {selected.totalFormatted}</p></div>
            <Button variant="outline" size="sm" onClick={() => setSelected(null)}>Close</Button>
          </div>
          <p className="text-sm text-brand-muted">{selected.trackingNote}</p>
          <ol className="grid gap-2 sm:grid-cols-3">
            {selected.statusHistory.map((entry) => (
              <li key={entry.id} className="rounded-lg bg-brand-soft/60 p-3 text-sm">
                <p className="font-semibold">{readableStatus(entry.toStatus)}</p>
                <p className="text-xs text-brand-muted">{new Date(entry.createdAt).toLocaleString()}</p>
              </li>
            ))}
          </ol>
          {selected.cancellable && <Button variant="outline" onClick={() => void cancelOrder(selected.id)} disabled={busyOrder === selected.id}>Cancel order</Button>}
        </Card>
      )}
      {loading ? (
        <p className="flex justify-center gap-2 py-12 text-sm text-brand-muted"><LoaderCircle className="h-4 w-4 animate-spin" />Loading your orders…</p>
      ) : orders.length ? (
        <div className="space-y-3">
          {orders.map((order) => (
            <Card key={order.id} className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div><p className="font-semibold">{order.restaurantName}</p><p className="mt-1 text-sm text-brand-muted">{order.orderNumber} · {readableStatus(order.status)} · {order.itemCount} dishes</p><p className="mt-1 text-xs text-brand-muted">{new Date(order.createdAt).toLocaleString()}</p></div>
              <div className="flex items-center gap-3"><p className="font-semibold">{order.totalFormatted}</p><Button variant="outline" size="sm" onClick={() => void trackOrder(order.id)} disabled={busyOrder === order.id}>{busyOrder === order.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Package className="h-4 w-4" />}Track</Button></div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-brand-primary" />
          <h2 className="mt-4 text-lg font-semibold">No orders yet</h2>
          <p className="mt-2 text-sm text-brand-muted">Your confirmed orders will appear here with status updates and cancellation options.</p>
          <Button asChild className="mt-5"><Link href="/discover">Find a restaurant</Link></Button>
        </Card>
      )}
    </div>
  );
}
