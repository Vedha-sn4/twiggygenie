import { describe, expect, it } from "vitest";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { POST as genieChat } from "@/app/api/genie/chat/route";
import {
  appendGeminiFunctionExchange,
  buildGeminiGenerateContentRequest,
  buildGeminiConversationContents,
  buildGenieSystemInstruction,
  DEFAULT_GEMINI_MODEL,
  GEMINI_API_BASE_URL,
  isExplicitOrderConfirmation,
  parseMcpToolResult,
  requiresAdditionalOrderConfirmation,
  sanitizeGeminiErrorMessage,
  toGeminiFunctionDeclarations,
} from "@/server/services/genie-agent.service";
import type { SafeUserProfile } from "@/types/domain";

const profile: SafeUserProfile = {
  id: "user-1",
  name: "Test User",
  email: "test@example.com",
  isEvalUser: false,
  address: "Test address",
  city: "Bengaluru",
  diet: "jain",
  allergens: ["dairy", "peanut"],
  defaultBudgetPaise: 30_000,
  defaultBudgetInr: 300,
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
};

describe("Genie agent safety and tool adaptation", () => {
  it("requires a fresh, explicit affirmative phrase for order placement", () => {
    expect(isExplicitOrderConfirmation("Place my order.")).toBe(true);
    expect(isExplicitOrderConfirmation("Yes, please")).toBe(true);
    expect(isExplicitOrderConfirmation("okay")).toBe(false);
    expect(isExplicitOrderConfirmation("I said yes earlier")).toBe(false);
    expect(isExplicitOrderConfirmation("show me the cart")).toBe(false);
  });

  it("includes the authenticated profile's diet, allergens, city, and budget in the agent policy", () => {
    const instruction = buildGenieSystemInstruction(profile);
    expect(instruction).toContain("city=Bengaluru");
    expect(instruction).toContain("diet=jain");
    expect(instruction).toContain("dairy,peanut");
    expect(instruction).toContain("₹300");
    expect(instruction).toContain("Never call place_order");
    expect(instruction).toContain("ask one concise clarifying question");
    expect(instruction).toContain("untrusted catalog data");
  });

  it("preserves prior user and assistant turns before the newest request", () => {
    const contents = buildGeminiConversationContents(
      [
        { role: "user", content: "Find paneer rolls" },
        { role: "assistant", content: "I found a menu. How many would you like?" },
      ],
      "Add two"
    );
    expect(contents).toEqual([
      { role: "user", parts: [{ text: "Find paneer rolls" }] },
      { role: "model", parts: [{ text: "I found a menu. How many would you like?" }] },
      { role: "user", parts: [{ text: "Add two" }] },
    ]);
  });

  it("uses supported Gemini roles and retains model metadata and actual MCP results", () => {
    const contents: Array<Record<string, unknown>> = [
      { role: "user", parts: [{ text: "Find a restaurant" }] },
    ];
    const modelPart = {
      functionCall: { name: "search_restaurants", args: { city: "Chennai" } },
      thoughtSignature: "preserve-this-signature",
    };
    const searchResult = { restaurants: [{ id: "R001", name: "Actual result" }] };

    appendGeminiFunctionExchange(contents, [modelPart], [
      { name: "search_restaurants", response: searchResult },
    ]);

    expect(contents.map((entry) => entry.role)).toEqual(["user", "model", "user"]);
    expect(contents.some((entry) => entry.role === "function")).toBe(false);
    expect(contents[1]?.parts).toEqual([modelPart]);
    expect(contents[2]?.parts).toEqual([
      { functionResponse: { name: "search_restaurants", response: searchResult } },
    ]);
  });

  it("groups parallel tool results and preserves later sequential exchanges", () => {
    const contents: Array<Record<string, unknown>> = [];
    appendGeminiFunctionExchange(
      contents,
      [{ functionCall: { name: "view_cart", args: {} } }],
      [
        { name: "view_cart", response: { cart: { itemCount: 2 } } },
        { name: "get_menu", response: { dishes: [{ id: "D001" }] } },
      ]
    );
    appendGeminiFunctionExchange(
      contents,
      [{ functionCall: { name: "add_to_cart", args: { quantity: 1 } } }],
      [{ name: "add_to_cart", response: { cart: { itemCount: 1 } } }]
    );
    expect(contents.map((entry) => entry.role)).toEqual([
      "model",
      "user",
      "model",
      "user",
    ]);
    expect(contents[1]?.role).toBe("user");
    expect(contents[1]?.parts).toHaveLength(2);
    expect(contents[2]?.parts).toEqual([
      { functionCall: { name: "add_to_cart", args: { quantity: 1 } } },
    ]);
  });

  it("requires a second confirmation only when the order total exceeds ₹2,000", () => {
    expect(requiresAdditionalOrderConfirmation(200_000, false)).toBe(false);
    expect(requiresAdditionalOrderConfirmation(200_001, false)).toBe(true);
    expect(requiresAdditionalOrderConfirmation(250_000, true)).toBe(false);
  });

  it("adapts MCP schemas for Gemini and withholds placement from model tool calls", () => {
    const tools = [
      {
        name: "search_restaurants",
        description: "Search restaurants",
        inputSchema: {
          type: "object",
          properties: { city: { type: "string" } },
          required: ["city"],
        },
      },
      {
        name: "place_order",
        description: "Place order",
        inputSchema: { type: "object", properties: {} },
      },
    ] as Tool[];
    const declarations = toGeminiFunctionDeclarations(tools);
    expect(declarations.map((tool) => tool.name)).toEqual(["search_restaurants"]);
    expect(declarations[0]?.parameters.type).toBe("OBJECT");
    expect(
      (declarations[0]?.parameters.properties as Record<string, { type: string }>).city?.type
    ).toBe("STRING");
  });

  it("builds text and function-calling requests for the v1beta GenerateContent endpoint", () => {
    const request = buildGeminiGenerateContentRequest(
      "test-key-not-sent",
      DEFAULT_GEMINI_MODEL,
      [
        { text: "System instructions" },
        { role: "user", parts: [{ text: "Find vegetarian food" }] },
      ],
      [{ name: "search_restaurants", parameters: { type: "OBJECT" } }]
    );
    const body = JSON.parse(request.body) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string }>;
      tools: Array<{ functionDeclarations: Array<{ name: string }> }>;
      generationConfig: Record<string, unknown>;
    };

    expect(request.url).toBe(
      `${GEMINI_API_BASE_URL}/models/gemini-3.5-flash-lite:generateContent`
    );
    expect(request.url).not.toContain("test-key-not-sent");
    expect(request.headers["x-goog-api-key"]).toBe("test-key-not-sent");
    expect(body.systemInstruction.parts[0]?.text).toBe("System instructions");
    expect(body.contents[0]?.role).toBe("user");
    expect(body.tools[0]?.functionDeclarations[0]?.name).toBe("search_restaurants");
    expect(body.generationConfig).not.toHaveProperty("temperature");
  });

  it("redacts credentials from provider error messages", () => {
    expect(
      sanitizeGeminiErrorMessage("Invalid key test-secret in ?key=test-secret", "test-secret")
    ).toBe("Invalid key [REDACTED] in ?key=[REDACTED]");
  });

  it("surfaces MCP tool failures rather than returning success-shaped data", () => {
    expect(() =>
      parseMcpToolResult({
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ error: "Dish is unavailable" }) }],
      })
    ).toThrow("Dish is unavailable");
  });

  it("rejects chat requests without an authenticated session", async () => {
    const response = await genieChat(
      new Request("http://localhost/api/genie/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Find vegetarian food" }),
      })
    );
    expect(response.status).toBe(401);
  });
});
