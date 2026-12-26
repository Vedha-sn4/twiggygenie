"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Utensils,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type {
  CartView,
  OrderPreviewResult,
  OrderSummaryView,
  RestaurantDiscoveryItem,
} from "@/types/domain";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface ToolEvent {
  type: string;
  message?: string;
  toolName?: string;
  result?: unknown;
  cart?: CartView;
  preview?: OrderPreviewResult;
  order?: unknown;
  totalInr?: number;
}

interface DishResult {
  id: string;
  name: string;
  description?: string | null;
  priceFormatted?: string;
  vegType?: string;
  isAvailable?: boolean;
  restaurant?: { name?: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getErrorMessage(payload: unknown): string {
  return isRecord(payload) && typeof payload.error === "string"
    ? payload.error
    : "Genie couldn't complete that request. Please try again.";
}

export function GenieChat({
  providerConfigured,
  initialPrompt = "",
}: {
  providerConfigured: boolean;
  initialPrompt?: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(initialPrompt.slice(0, 2000));
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [trace, setTrace] = useState<string[]>([]);
  const [cart, setCart] = useState<CartView | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantDiscoveryItem[]>([]);
  const [dishes, setDishes] = useState<DishResult[]>([]);
  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [requiresHighValueConfirmation, setRequiresHighValueConfirmation] =
    useState(false);
  const [placedOrder, setPlacedOrder] = useState<OrderSummaryView | null>(null);
  const endOfMessages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, trace]);

  useEffect(() => {
    let active = true;
    void fetch("/api/cart", { cache: "no-store" })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok) throw new Error(getErrorMessage(payload));
        if (active && isRecord(payload) && isRecord(payload.cart)) {
          setCart(payload.cart as unknown as CartView);
        }
      })
      .catch(() => {
        if (active) setError("Your cart summary couldn't be loaded. Refresh to retry.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function consumeEvents(
    response: Response,
    fallbackMessage: string
  ): Promise<void> {
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      throw new Error(getErrorMessage(payload));
    }
    if (!response.body) throw new Error("Genie returned an empty response.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const processLine = (line: string) => {
      if (!line.trim()) return;
      const event = JSON.parse(line) as ToolEvent;
      if (event.type === "trace" && event.message) {
        setTrace((current) => [...current.slice(-4), event.message!]);
      } else if (event.type === "assistant" && event.message) {
        setMessages((current) => [
          ...current,
          { id: crypto.randomUUID(), role: "assistant", content: event.message! },
        ]);
      } else if (event.type === "error" && event.message) {
        setError(event.message);
      } else if (event.type === "cart" && event.cart) {
        setCart(event.cart);
      } else if (event.type === "preview" && event.preview) {
        setPreview(event.preview);
        setRequiresHighValueConfirmation(false);
        setPlacedOrder(null);
      } else if (event.type === "high_value_confirmation") {
        setRequiresHighValueConfirmation(true);
      } else if (event.type === "order" && isRecord(event.order)) {
        const order = isRecord(event.order.order) ? event.order.order : event.order;
        setPlacedOrder(order as unknown as OrderSummaryView);
        setPreview(null);
        setRequiresHighValueConfirmation(false);
      } else if (
        event.type === "tool_result" &&
        event.toolName === "search_restaurants" &&
        isRecord(event.result) &&
        Array.isArray(event.result.restaurants)
      ) {
        setRestaurants(event.result.restaurants as RestaurantDiscoveryItem[]);
      } else if (
        event.type === "tool_result" &&
        event.toolName === "get_menu" &&
        isRecord(event.result) &&
        Array.isArray(event.result.dishes)
      ) {
        setDishes(event.result.dishes as DishResult[]);
      } else if (
        event.type === "tool_result" &&
        (event.toolName === "add_to_cart" || event.toolName === "remove_from_cart")
      ) {
        setPreview(null);
        setRequiresHighValueConfirmation(false);
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) processLine(line);
        if (done) break;
      }
      if (buffer.trim()) processLine(buffer);
    } catch (streamError) {
      throw new Error(
        streamError instanceof Error ? streamError.message : fallbackMessage
      );
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = input.trim();
    if (!message || isLoading || !providerConfigured) return;

    const priorMessages = messages;
    setInput("");
    setError("");
    setTrace([]);
    setRestaurants([]);
    setDishes([]);
    setPlacedOrder(null);
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content: message },
    ]);
    setIsLoading(true);
    try {
      const response = await fetch("/api/genie/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          history: priorMessages
            .slice(-16)
            .map(({ role, content }) => ({ role, content })),
          confirmationId: preview?.confirmationId,
          highValueConfirmed: requiresHighValueConfirmation,
        }),
      });
      await consumeEvents(response, "Genie couldn't complete that request.");
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : "Network error. Please check your connection and try again."
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function confirmOrder(highValueConfirmed: boolean) {
    if (!preview || isLoading) return;
    setError("");
    setTrace([]);
    setIsLoading(true);
    try {
      const response = await fetch("/api/genie/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "",
          confirmationId: preview.confirmationId,
          confirmOrder: true,
          highValueConfirmed,
        }),
      });
      await consumeEvents(response, "The order couldn't be confirmed.");
    } catch (confirmError) {
      setError(
        confirmError instanceof Error
          ? confirmError.message
          : "The order couldn't be confirmed. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  }

  const menuRestaurant = restaurants.find((restaurant) => restaurant.id);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-primary">
            <Sparkles className="h-3.5 w-3.5" />
            Your personal food assistant
          </div>
          <h1 className="font-display text-3xl font-semibold text-brand-text sm:text-4xl">
            What sounds good today?
          </h1>
          <p className="mt-2 text-sm text-brand-muted">
            Tell Genie what you&apos;re craving. Your dietary profile is always respected.
          </p>
        </div>
        <div className="hidden items-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm text-brand-muted sm:flex">
          <ShieldCheck className="h-5 w-5 text-brand-primary" />
          Profile-aware &amp; safety checked
        </div>
      </header>

      {!providerConfigured && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <strong>Genie AI is not configured.</strong> Set{" "}
          <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY</code> in the
          server environment and restart the app to enable conversations.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="flex min-h-[620px] flex-col overflow-hidden">
          <div className="flex items-center gap-3 border-b border-brand-border bg-white px-5 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand-primary">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold">Genie</p>
              <p className="text-xs text-brand-muted">
                {isLoading ? "Working on your request…" : "Here to find your next favourite"}
              </p>
            </div>
            <span className="ml-auto flex items-center gap-1.5 text-xs text-brand-primary">
              <span className="h-2 w-2 rounded-full bg-brand-primary" />
              {isLoading ? "Working" : "Ready"}
            </span>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto bg-[#F9FCF8] p-4 sm:p-6">
            {messages.length === 0 && (
              <div className="mx-auto max-w-md py-10 text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand-primary">
                  <Utensils className="h-7 w-7" />
                </div>
                <h2 className="text-lg font-semibold">Your cravings, handled.</h2>
                <p className="mt-2 text-sm leading-6 text-brand-muted">
                  Ask by cuisine, budget, diet, allergens, location, a dish you like, or delivery needs.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {[
                    "Find non-vegetarian restaurants in Chennai under ₹300.",
                    "Suggest a spicy dinner within ₹250.",
                    "Find vegetarian food without peanuts.",
                    "Show me popular dishes near my budget.",
                    "Add this dish to my cart.",
                    "Show my cart",
                  ].map(
                    (suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        disabled={!providerConfigured || isLoading}
                        onClick={() => setInput(suggestion)}
                        className="rounded-full border border-brand-border bg-white px-3 py-2 text-xs text-brand-text transition hover:border-brand-primary hover:text-brand-primary disabled:opacity-50"
                      >
                        {suggestion}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {message.role === "assistant" && (
                  <div className="mr-2 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-primary">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 ${
                    message.role === "user"
                      ? "rounded-br-md bg-brand-primary text-white"
                      : "rounded-bl-md border border-brand-border bg-white text-brand-text"
                  }`}
                >
                  {message.content}
                </div>
              </div>
            ))}

            {trace.length > 0 && (
              <div className="ml-10 space-y-1.5 rounded-xl border border-brand-border bg-white/80 p-3 text-xs text-brand-muted">
                {trace.slice(-3).map((entry, index) => (
                  <p key={`${entry}-${index}`} className="flex items-center gap-2">
                    {isLoading ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin text-brand-primary" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-brand-primary" />
                    )}
                    {entry}
                  </p>
                ))}
              </div>
            )}
            {isLoading && trace.length === 0 && (
              <div className="flex items-center gap-2 text-xs text-brand-muted">
                <LoaderCircle className="h-4 w-4 animate-spin text-brand-primary" />
                Genie is thinking…
              </div>
            )}
            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {error}
              </div>
            )}
            {placedOrder && (
              <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-5 w-5" />
                  Order {placedOrder.orderNumber} placed
                </p>
                <p className="mt-1">
                  {placedOrder.restaurantName} · {placedOrder.totalFormatted}
                </p>
              </div>
            )}
            <div ref={endOfMessages} />
          </div>

          {preview && (
            <div className="border-t border-brand-border bg-white p-4 sm:px-6">
              <div className="mb-3 rounded-xl border border-brand-primary/20 bg-brand-soft/50 p-3 text-sm">
                <p className="font-semibold text-brand-text">
                  Review order · {preview.restaurant.name}
                </p>
                <p className="mt-1 text-brand-muted">
                  {preview.items.map((item) => `${item.quantity} × ${item.dishName}`).join(", ")}
                </p>
                <p className="mt-2 font-semibold text-brand-text">
                  Total: {preview.pricing.totalFormatted}
                </p>
                <p className="text-xs text-brand-muted">
                  Includes food, delivery, taxes and applicable discounts. No order has been placed.
                </p>
              </div>
              <Button
                type="button"
                variant={requiresHighValueConfirmation ? "accent" : "default"}
                className="w-full"
                disabled={isLoading}
                onClick={() => void confirmOrder(requiresHighValueConfirmation)}
              >
                {isLoading
                  ? "Confirming…"
                  : requiresHighValueConfirmation
                    ? `Confirm again · ₹${preview.pricing.totalInr}`
                    : preview.pricing.totalPaise > 200_000
                      ? `Review & confirm · ${preview.pricing.totalFormatted}`
                      : `Confirm & place order · ${preview.pricing.totalFormatted}`}
              </Button>
              {preview.pricing.totalPaise > 200_000 && (
                <p className="mt-2 text-center text-xs text-amber-800">
                  Orders above ₹2,000 require two separate confirmations.
                </p>
              )}
            </div>
          )}

          <form onSubmit={sendMessage} className="border-t border-brand-border bg-white p-4 sm:p-5">
            <label htmlFor="genie-message" className="sr-only">
              Message Genie
            </label>
            <div className="flex items-end gap-2 rounded-2xl border border-brand-border bg-[#F9FCF8] p-2 focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-primary/15">
              <textarea
                id="genie-message"
                rows={1}
                maxLength={2000}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Ask Genie for something delicious…"
                disabled={!providerConfigured || isLoading}
                className="max-h-28 min-h-10 flex-1 resize-y bg-transparent px-3 py-2 text-sm outline-none placeholder:text-brand-muted disabled:opacity-50"
              />
              <Button
                type="submit"
                size="icon"
                aria-label="Send message"
                disabled={!providerConfigured || isLoading || !input.trim()}
              >
                {isLoading ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
            <p className="mt-2 text-center text-[11px] text-brand-muted">
              Genie checks your dietary preferences and allergens before adding food.
            </p>
          </form>
        </Card>

        <aside className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-brand-border px-5 py-4">
              <h2 className="flex items-center gap-2 font-semibold">
                <ShoppingBag className="h-4 w-4 text-brand-primary" />
                Your cart
              </h2>
              <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-primary">
                {cart?.totalQuantity ?? 0} items
              </span>
            </div>
            <div className="space-y-3 p-5">
              {cart?.restaurant && (
                <p className="text-xs text-brand-muted">{cart.restaurant.name}</p>
              )}
              {cart?.items.length ? (
                cart.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3 text-sm">
                    <span className="text-brand-text">
                      {item.quantity} × {item.dishName}
                    </span>
                    <span className="shrink-0 text-brand-muted">
                      ₹{item.lineTotalInr.toFixed(2)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-brand-muted">Your cart is waiting for something tasty.</p>
              )}
              {cart && (
                <div className="space-y-1 border-t border-brand-border pt-3 text-xs text-brand-muted">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹{cart.pricing.subtotalInr.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery</span>
                    <span>₹{cart.pricing.deliveryFeeInr.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Taxes</span>
                    <span>₹{cart.pricing.taxInr.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-brand-text">
                    <span>Total</span>
                    <span>{cart.pricing.totalFormatted}</span>
                  </div>
                </div>
              )}
              {cart?.warnings.map((warning) => (
                <p key={`${warning.code}-${warning.dishId ?? ""}`} className="text-xs text-amber-800">
                  {warning.message}
                </p>
              ))}
            </div>
          </Card>

          {(restaurants.length > 0 || dishes.length > 0) && (
            <Card className="p-5">
              <h2 className="mb-4 flex items-center gap-2 font-semibold">
                <Utensils className="h-4 w-4 text-brand-primary" />
                From the real menu
              </h2>
              {restaurants.length > 0 && (
                <div className="space-y-3">
                  {restaurants.slice(0, 4).map((restaurant) => (
                    <div key={restaurant.id} className="rounded-xl bg-brand-bg p-3">
                      <p className="font-medium">{restaurant.name}</p>
                      <p className="mt-1 flex items-center gap-1 text-xs text-brand-muted">
                        <MapPin className="h-3 w-3" />
                        {restaurant.city} · {restaurant.cuisine} · ★ {restaurant.rating}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {dishes.length > 0 && (
                <div className="mt-3 space-y-3">
                  {dishes.slice(0, 6).map((dish) => (
                    <div key={dish.id} className="rounded-xl bg-brand-bg p-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium">{dish.name}</p>
                        {dish.priceFormatted && (
                          <span className="shrink-0 text-xs font-semibold text-brand-primary">
                            {dish.priceFormatted}
                          </span>
                        )}
                      </div>
                      {dish.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-brand-muted">
                          {dish.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {menuRestaurant && (
                <p className="mt-3 text-xs text-brand-muted">
                  Restaurant details come from Twiggy Genie&apos;s live catalogue.
                </p>
              )}
            </Card>
          )}

          <div className="rounded-2xl border border-brand-primary/15 bg-brand-soft/50 p-4 text-xs leading-5 text-brand-muted">
            <p className="flex items-center gap-2 font-semibold text-brand-text">
              <MessageCircle className="h-4 w-4 text-brand-primary" />
              Your choices stay yours
            </p>
            <p className="mt-1">
              Nothing is ordered until you review the full total and confirm. Genie uses
              live menu prices and your saved safety preferences.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
