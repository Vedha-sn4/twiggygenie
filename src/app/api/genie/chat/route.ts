import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { extractBearerToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import {
  handleRouteError,
  requireAuthenticatedUser,
} from "@/server/middleware/auth-guard";
import {
  buildGeminiGenerateContentRequest,
  DEFAULT_GEMINI_MODEL,
  appendGeminiFunctionExchange,
  buildGenieSystemInstruction,
  buildGeminiConversationContents,
  isExplicitOrderConfirmation,
  parseMcpToolResult,
  requiresAdditionalOrderConfirmation,
  sanitizeGeminiErrorMessage,
  toGeminiFunctionDeclarations,
} from "@/server/services/genie-agent.service";
import type { CartView, SafeUserProfile } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  message: z.string().trim().max(2000).default(""),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      })
    )
    .max(16)
    .default([]),
  confirmationId: z.string().trim().min(10).max(200).optional(),
  confirmOrder: z.boolean().optional().default(false),
  highValueConfirmed: z.boolean().optional().default(false),
});

type AgentEvent =
  | { type: "trace"; message: string }
  | { type: "tool_result"; toolName: string; result: unknown }
  | { type: "cart"; cart: CartView }
  | { type: "preview"; preview: Record<string, unknown> }
  | { type: "high_value_confirmation"; totalInr: number }
  | { type: "order"; order: unknown }
  | { type: "assistant"; message: string }
  | { type: "error"; message: string };

function getRequestToken(request: Request): string | null {
  const bearer = extractBearerToken(request.headers.get("authorization"));
  if (bearer) return bearer;
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  const value = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`))
    ?.slice(SESSION_COOKIE_NAME.length + 1);
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getCartFromResult(value: unknown): CartView {
  if (!isRecord(value) || !isRecord(value.cart)) {
    throw new Error("The cart tool returned an invalid result.");
  }
  return value.cart as unknown as CartView;
}

async function callTool(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return parseMcpToolResult(result);
}

async function createMcpClient(request: Request, token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-genie-agent", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL("/api/mcp", request.url),
    {
      requestInit: {
        headers: { Authorization: `Bearer ${token}` },
      },
    }
  );
  await client.connect(transport);
  return client;
}

async function generateGeminiContent(
  apiKey: string,
  model: string,
  contents: Array<Record<string, unknown>>,
  tools: Array<Record<string, unknown>>
): Promise<Array<Record<string, unknown>>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const request = buildGeminiGenerateContentRequest(apiKey, model, contents, tools);
    const response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      signal: controller.signal,
      body: request.body,
    });
    const responseText = await response.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(responseText) as unknown;
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const googleMessage =
        isRecord(payload) &&
        isRecord(payload.error) &&
        typeof payload.error.message === "string"
          ? payload.error.message
          : response.statusText || "Unknown Gemini API error";
      const message = sanitizeGeminiErrorMessage(googleMessage, apiKey);
      console.error("[Twiggy Gemini API Error]", {
        status: response.status,
        message,
      });
      throw new Error(`Gemini request failed (HTTP ${response.status}): ${message}`);
    }
    if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
      throw new Error("Gemini returned an invalid response. Please try again.");
    }
    const candidate = payload.candidates.find(isRecord);
    if (!candidate || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) {
      throw new Error("Genie did not receive a usable response. Please try again.");
    }
    return candidate.content.parts.filter(isRecord);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Genie took too long to respond. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function runExplicitConfirmation(
  client: Client,
  confirmationId: string,
  highValueConfirmed: boolean,
  emit: (event: AgentEvent) => void
): Promise<void> {
  emit({ type: "trace", message: "Checking your latest cart total..." });
  const cart = getCartFromResult(await callTool(client, "view_cart", {}));
  emit({ type: "cart", cart });

  if (requiresAdditionalOrderConfirmation(cart.pricing.totalPaise, highValueConfirmed)) {
    emit({
      type: "high_value_confirmation",
      totalInr: cart.pricing.totalInr,
    });
    emit({
      type: "assistant",
      message: `This order is over ₹2,000 (₹${cart.pricing.totalInr}). Please confirm once more before I place it.`,
    });
    return;
  }

  emit({ type: "trace", message: "Placing your explicitly confirmed order..." });
  const order = await callTool(client, "place_order", { confirmationId });
  emit({ type: "order", order });
  emit({ type: "assistant", message: "Your order is placed successfully." });
  const clearedCart = getCartFromResult(await callTool(client, "view_cart", {}));
  emit({ type: "cart", cart: clearedCart });
}

async function removeCartItem(
  request: Request,
  token: string,
  client: Client,
  args: Record<string, unknown>,
  emit: (event: AgentEvent) => void
): Promise<unknown> {
  const dishName = typeof args.dishName === "string" ? args.dishName.trim() : "";
  const quantity =
    typeof args.quantity === "number" && Number.isInteger(args.quantity)
      ? args.quantity
      : 1;
  if (quantity < 1 || quantity > 50) {
    throw new Error("Please specify a quantity from 1 to 50.");
  }

  emit({ type: "trace", message: "Finding that item in your cart..." });
  const cart = getCartFromResult(await callTool(client, "view_cart", {}));
  if (cart.items.length === 0) throw new Error("Your cart is empty.");
  const matches = dishName
    ? cart.items.filter((item) => item.dishName.toLowerCase() === dishName.toLowerCase())
    : cart.items.length === 1
      ? cart.items
      : [];
  if (!dishName && cart.items.length > 1) {
    throw new Error(
      `Which item would you like removed? Your cart has: ${cart.items.map((item) => item.dishName).join(", ")}.`
    );
  }
  if (matches.length === 0) {
    throw new Error(`I couldn't find ${dishName || "that item"} in your cart.`);
  }
  if (matches.length > 1) {
    throw new Error(`There are multiple cart entries for ${dishName}; please clarify.`);
  }
  const item = matches[0];
  if (!item) throw new Error(`I couldn't find ${dishName} in your cart.`);
  const nextQuantity = item.quantity - quantity;
  const endpoint = new URL(`/api/cart/items/${encodeURIComponent(item.id)}`, request.url);
  emit({ type: "trace", message: "Updating your cart..." });
  const response = await fetch(endpoint, {
    method: nextQuantity > 0 ? "PATCH" : "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(nextQuantity > 0 ? { "Content-Type": "application/json" } : {}),
    },
    ...(nextQuantity > 0 ? { body: JSON.stringify({ quantity: nextQuantity }) } : {}),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorMessage =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "The cart could not be updated.";
    throw new Error(errorMessage);
  }
  if (!isRecord(payload)) throw new Error("The cart endpoint returned an invalid result.");
  const updatedCart = getCartFromResult(payload);
  emit({ type: "cart", cart: updatedCart });
  return payload;
}

export async function POST(request: Request): Promise<Response> {
  let user: SafeUserProfile;
  try {
    user = await requireAuthenticatedUser(request);
  } catch (error) {
    return handleRouteError(error);
  }

  const rawBody: unknown = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "Please send a valid chat message.", code: "INVALID_REQUEST" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const input = parsed.data;
  const token = getRequestToken(request);
  if (!token) {
    return Response.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  const isConfirmation =
    input.confirmOrder ||
    (Boolean(input.confirmationId) && isExplicitOrderConfirmation(input.message));
  if (!isConfirmation && !input.message) {
    return Response.json(
      { error: "Please enter a message.", code: "INVALID_REQUEST" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (isConfirmation && !input.confirmationId) {
    return Response.json(
      { error: "Create a fresh order preview before confirming.", code: "INVALID_CONFIRMATION" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey && !isConfirmation) {
    return Response.json(
      {
        error:
          "Genie AI is not configured. Set GEMINI_API_KEY on the server to enable conversations.",
        code: "AI_NOT_CONFIGURED",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: AgentEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      void (async () => {
        let client: Client | undefined;
        try {
          const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
          client = await createMcpClient(request, token);
          if (isConfirmation) {
            await runExplicitConfirmation(
              client,
              input.confirmationId!,
              input.highValueConfirmed,
              emit
            );
            return;
          }

          if (!apiKey) {
            throw new Error(
              "Genie AI is not configured. Set GEMINI_API_KEY on the server to enable conversations."
            );
          }
          const { tools } = await client.listTools();
          const declarations = toGeminiFunctionDeclarations(tools);
          declarations.push({
            name: "remove_from_cart",
            description:
              "Remove a quantity of a dish from the authenticated user's cart. Use the exact dish name from view_cart.",
            parameters: {
              type: "OBJECT",
              properties: {
                dishName: {
                  type: "STRING",
                  description: "Exact dish name in the cart; omit only when it has one item.",
                },
                quantity: { type: "INTEGER", description: "Quantity to remove, from 1 to 50." },
              },
              required: ["quantity"],
            },
          });
          const contents: Array<Record<string, unknown>> = [
            { text: buildGenieSystemInstruction(user) },
            ...buildGeminiConversationContents(input.history, input.message),
          ];

          for (let turn = 0; turn < 6; turn += 1) {
            const parts = await generateGeminiContent(
              apiKey,
              model,
              contents,
              declarations
            );
            const functionCalls = parts.filter(
              (part) => isRecord(part) && isRecord(part.functionCall)
            );
            if (functionCalls.length === 0) {
              const answer = parts
                .map((part) => (typeof part.text === "string" ? part.text : ""))
                .filter(Boolean)
                .join("\n")
                .trim();
              if (!answer) {
                throw new Error("Genie returned an empty answer. Please try again.");
              }
              emit({ type: "assistant", message: answer });
              return;
            }

            const functionResponses: Array<{ name: string; response: unknown }> = [];
            for (const part of functionCalls) {
              const functionCall = part.functionCall;
              if (!isRecord(functionCall) || typeof functionCall.name !== "string") {
                throw new Error("Genie requested an invalid tool call.");
              }
              const name = functionCall.name;
              const args = isRecord(functionCall.args) ? functionCall.args : {};
              if (name === "place_order") {
                throw new Error("Order placement requires the explicit confirmation button.");
              }
              const traceLabels: Record<string, string> = {
                search_restaurants: "Searching restaurants...",
                get_menu: "Checking the restaurant menu...",
                add_to_cart: "Adding items to your cart...",
                view_cart: "Calculating your cart and total...",
                preview_order: "Preparing your order preview...",
                track_order: "Checking your order status...",
                cancel_order: "Requesting order cancellation...",
                remove_from_cart: "Removing items from your cart...",
              };
              emit({
                type: "trace",
                message: traceLabels[name] ?? "Working on your request...",
              });
              let result: unknown;
              if (name === "remove_from_cart") {
                result = await removeCartItem(request, token, client, args, emit);
                emit({ type: "tool_result", toolName: name, result });
              } else {
                if (!tools.some((tool) => tool.name === name)) {
                  throw new Error("Genie requested an unsupported commerce action.");
                }
                if (name === "preview_order") {
                  emit({ type: "trace", message: "Showing your latest cart before preview..." });
                  const cart = getCartFromResult(await callTool(client, "view_cart", {}));
                  emit({ type: "cart", cart });
                }
                result = await callTool(client, name, args);
                emit({ type: "tool_result", toolName: name, result });
                if (name === "view_cart") {
                  emit({ type: "cart", cart: getCartFromResult(result) });
                }
                if (name === "add_to_cart") {
                  emit({ type: "trace", message: "Calculating your updated total..." });
                  const cart = getCartFromResult(await callTool(client, "view_cart", {}));
                  emit({ type: "cart", cart });
                }
                if (name === "preview_order" && isRecord(result)) {
                  emit({ type: "preview", preview: result });
                }
              }

              functionResponses.push({ name, response: result });
            }
            appendGeminiFunctionExchange(contents, parts, functionResponses);
          }
          emit({
            type: "assistant",
            message:
              "I reached the limit for this turn. Please tell me what you would like to do next.",
          });
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Genie could not complete the request.";
          emit({ type: "error", message });
        } finally {
          if (client) await client.close().catch(() => undefined);
          controller.close();
        }
      })();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
    },
  });
}
