import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { webcrypto } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { orders } from "@/lib/db/schema";
import { seedDatabaseFromDataset } from "@/lib/db/seed-core";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { issueEvalToken } from "@/server/services/eval-token.service";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

const MCP_URL = "http://localhost:3000/api/mcp";

function createMcpClient(): Client {
  return new Client({ name: "twiggy-mcp-test", version: "1.0.0" });
}

function createMcpTransport(token: string): StreamableHTTPClientTransport {
  return new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
    fetch: async (input, init) => mcpPost(new Request(input, init)),
  });
}

function parseToolOutput<T>(result: unknown): T {
  if (
    typeof result !== "object" ||
    result === null ||
    !("content" in result) ||
    !Array.isArray(result.content)
  ) {
    throw new Error("MCP tool returned a task result instead of a content result");
  }
  const text = result.content.find(
    (item: unknown): item is { type: string; text?: string } =>
      typeof item === "object" &&
      item !== null &&
      "type" in item &&
      item.type === "text" &&
      "text" in item &&
      typeof item.text === "string"
  )?.text;
  if (!text) throw new Error("MCP tool returned no text result");
  return JSON.parse(text) as T;
}

describe("Remote MCP Streamable HTTP API", () => {
  let ctx: TestDbContext;
  let userToken = "";
  let otherUserToken = "";
  let chennaiUserToken = "";

  beforeAll(async () => {
    if (!("crypto" in globalThis)) {
      Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    ctx = await createTestDatabase();
    await seedDatabaseFromDataset(ctx.db);
    userToken = (
      await issueEvalToken(
        { diet: "nonveg", allergens: [], city: "Bengaluru", budget: 2500 },
        ctx.db
      )
    ).token;
    otherUserToken = (
      await issueEvalToken(
        { diet: "nonveg", allergens: [], city: "Bengaluru", budget: 2500 },
        ctx.db
      )
    ).token;
    chennaiUserToken = (
      await issueEvalToken(
        { diet: "nonveg", allergens: [], city: "Chennai", budget: 2500 },
        ctx.db
      )
    ).token;
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("rejects missing and invalid bearer authentication", async () => {
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "test-client", version: "1.0.0" },
      },
    });

    const missing = await mcpPost(
      new Request(MCP_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      })
    );
    expect(missing.status).toBe(401);

    const invalid = await mcpPost(
      new Request(MCP_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer not-a-valid-token",
        },
        body,
      })
    );
    expect(invalid.status).toBe(401);
  });

  it("initializes over Streamable HTTP and discovers exactly eight tools with an evaluation token", async () => {
    const client = createMcpClient();
    try {
      await client.connect(createMcpTransport(userToken));
      expect(client.getServerVersion()?.name).toBe("twiggy-genie-mcp");
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(
        [
          "search_restaurants",
          "get_menu",
          "add_to_cart",
          "view_cart",
          "preview_order",
          "place_order",
          "track_order",
          "cancel_order",
        ].sort()
      );
    } finally {
      await client.close();
    }
  });

  it("executes search, menu, cart, preview, placement, tracking and cancellation for the authenticated user", async () => {
    const client = createMcpClient();

    try {
      await client.connect(createMcpTransport(userToken));

      const searchResult = await client.callTool({
        name: "search_restaurants",
        arguments: { city: "Bengaluru", isOpen: true },
      });
      const search = parseToolOutput<{
        restaurants: Array<{ id: string }>;
      }>(searchResult);
      expect(search.restaurants.length).toBeGreaterThan(0);

      const restaurantId = "R001";
      const menuResult = await client.callTool({
        name: "get_menu",
        arguments: { restaurantId, veg: true },
      });
      const menu = parseToolOutput<{
        dishes: Array<{ id: string; isAvailable: boolean }>;
      }>(menuResult);
      const dish = menu.dishes.find((item) => item.isAvailable);
      expect(dish).toBeDefined();

      const addResult = await client.callTool({
        name: "add_to_cart",
        arguments: { restaurantId, dishId: dish!.id, quantity: 1 },
      });
      expect(parseToolOutput<{ cart: { itemCount: number } }>(addResult).cart.itemCount).toBe(1);

      const cartResult = await client.callTool({
        name: "view_cart",
        arguments: {},
      });
      expect(
        parseToolOutput<{ cart: { pricing: { totalPaise: number } } }>(cartResult).cart.pricing
          .totalPaise
      ).toBeGreaterThan(0);

      const countBeforePreview = (await ctx.db.select().from(orders)).length;
      const previewResult = await client.callTool({
        name: "preview_order",
        arguments: {},
      });
      const preview = parseToolOutput<{
        confirmationId: string;
        orderPlaced: boolean;
      }>(previewResult);
      expect(preview.confirmationId.length).toBeGreaterThan(10);
      expect(preview.orderPlaced).toBe(false);
      expect((await ctx.db.select().from(orders)).length).toBe(countBeforePreview);

      const placementResult = await client.callTool({
        name: "place_order",
        arguments: { confirmationId: preview.confirmationId },
      });
      const placed = parseToolOutput<{ orderId: string }>(placementResult);
      expect(placed.orderId).toBeDefined();

      const otherClient = createMcpClient();
      try {
        await otherClient.connect(createMcpTransport(otherUserToken));
        const unauthorizedOrder = await otherClient.callTool({
          name: "track_order",
          arguments: { orderId: placed.orderId },
        });
        expect("isError" in unauthorizedOrder && unauthorizedOrder.isError).toBe(true);
      } finally {
        await otherClient.close();
      }

      const trackedResult = await client.callTool({
        name: "track_order",
        arguments: { orderId: placed.orderId },
      });
      expect(
        parseToolOutput<{ order: { status: string } }>(trackedResult).order.status
      ).toBe("PLACED");

      const cancelResult = await client.callTool({
        name: "cancel_order",
        arguments: { orderId: placed.orderId, reason: "MCP integration test" },
      });
      expect(
        parseToolOutput<{ status: string }>(cancelResult).status
      ).toBe("CANCELLED");
    } finally {
      await client.close();
    }
  });

  it("uses live Chennai search and menu results through cart update and preview without placement", async () => {
    const client = createMcpClient();
    const countBefore = (await ctx.db.select().from(orders)).length;

    try {
      await client.connect(createMcpTransport(chennaiUserToken));
      const searchResult = await client.callTool({
        name: "search_restaurants",
        arguments: { city: "Chennai", veg: false, maxPrice: 300, isOpen: true },
      });
      const search = parseToolOutput<{
        restaurants: Array<{ id: string; city: string }>;
      }>(searchResult);
      expect(search.restaurants.length).toBeGreaterThan(0);
      expect(search.restaurants.every((restaurant) => restaurant.city === "Chennai")).toBe(true);

      let selected: { restaurantId: string; dishId: string } | undefined;
      for (const restaurant of search.restaurants) {
        const menuResult = await client.callTool({
          name: "get_menu",
          arguments: { restaurantId: restaurant.id, maxPrice: 300 },
        });
        const menu = parseToolOutput<{
          dishes: Array<{
            id: string;
            vegType: string;
            priceInr: number;
            isAvailable: boolean;
            safety?: { compatibleWithUserProfile: boolean };
          }>;
        }>(menuResult);
        const dish = menu.dishes.find(
          (item) =>
            item.vegType === "nonveg" &&
            item.priceInr <= 300 &&
            item.isAvailable &&
            item.safety?.compatibleWithUserProfile
        );
        if (dish) {
          selected = { restaurantId: restaurant.id, dishId: dish.id };
          break;
        }
      }
      expect(selected).toBeDefined();
      if (!selected) throw new Error("No matching Chennai dish was returned by MCP.");

      const addResult = await client.callTool({
        name: "add_to_cart",
        arguments: { ...selected, quantity: 1 },
      });
      expect(parseToolOutput<{ cart: { itemCount: number } }>(addResult).cart.itemCount).toBe(1);

      const cartResult = await client.callTool({
        name: "view_cart",
        arguments: {},
      });
      expect(
        parseToolOutput<{ cart: { pricing: { totalPaise: number } } }>(cartResult).cart.pricing
          .totalPaise
      ).toBeGreaterThan(0);

      const previewResult = await client.callTool({
        name: "preview_order",
        arguments: {},
      });
      const preview = parseToolOutput<{
        confirmationId: string;
        orderPlaced: boolean;
      }>(previewResult);
      expect(preview.confirmationId.length).toBeGreaterThan(10);
      expect(preview.orderPlaced).toBe(false);
      expect((await ctx.db.select().from(orders)).length).toBe(countBefore);
    } finally {
      await client.close();
    }
  });
});
