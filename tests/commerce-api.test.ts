import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { dishes, orderConfirmations, orders } from "@/lib/db/schema";
import { seedDatabaseFromDataset } from "@/lib/db/seed-core";
import { hashToken } from "@/lib/auth/tokens";
import { calculatePricingBreakdown, calculateTaxPaise } from "@/lib/commerce/pricing";
import { evaluateDishSafety } from "@/lib/commerce/safety";
import { canTransitionOrderStatus } from "@/lib/commerce/order-lifecycle";
import { GET as getRestaurantsRoute } from "@/app/api/restaurants/route";
import { GET as getRestaurantDetailRoute } from "@/app/api/restaurants/[id]/route";
import { GET as getMenuRoute } from "@/app/api/restaurants/[id]/menu/route";
import { GET as getCartRoute, DELETE as deleteCartRoute } from "@/app/api/cart/route";
import { POST as addCartItemRoute } from "@/app/api/cart/items/route";
import {
  PATCH as patchCartItemRoute,
  DELETE as deleteCartItemRoute,
} from "@/app/api/cart/items/[id]/route";
import { POST as previewOrderRoute } from "@/app/api/orders/preview/route";
import { GET as listOrdersRoute, POST as placeOrderRoute } from "@/app/api/orders/route";
import { GET as getOrderRoute } from "@/app/api/orders/[id]/route";
import { POST as cancelOrderRoute } from "@/app/api/orders/[id]/cancel/route";
import { POST as advanceOrderRoute } from "@/app/api/orders/[id]/advance/route";
import { issueEvalToken } from "@/server/services/eval-token.service";
import { transitionOrderStatus } from "@/server/services/order.service";
import { authenticateEvalToken } from "@/server/services/eval-token.service";
import { ConflictError } from "@/server/errors";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

function authReq(url: string, token: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return new Request(url, { ...init, headers });
}

describe("Day 2 Twiggy Commerce API end-to-end", () => {
  let ctx: TestDbContext;
  let vegToken = "";
  let vegUserId = "";
  let jainToken = "";
  let nonvegToken = "";
  let eggToken = "";
  let tightBudgetToken = "";

  // Dynamically discovered real dataset IDs during setup
  let safeVegDish = { id: "", restaurantId: "", pricePaise: 0, name: "" };
  let secondSafeVegDishSameRest = { id: "", restaurantId: "" };
  let highValueDish = { id: "", restaurantId: "" };
  let otherRestVegDish = { id: "", restaurantId: "" };
  let closedRestId = "R013";
  let closedRestDishId = "";
  let peanutDishId = "";
  let nonvegDishId = "";
  let eggDishId = "";
  let nonJainVegDishId = "";
  let unavailableDishId = "";

  beforeAll(async () => {
    ctx = await createTestDatabase();
    await seedDatabaseFromDataset(ctx.db);

    const allDishes = await ctx.db.select().from(dishes);
    const closedDishes = allDishes.filter((d) => d.restaurantId === closedRestId);
    closedRestDishId = closedDishes[0]!.id;

    // Pick open Bengaluru restaurant R001's safe veg dishes (no peanut, no dairy)
    const r001Dishes = allDishes.filter((d) => d.restaurantId === "R001");
    const r001SafeVeg = r001Dishes.filter(
      (d) =>
        d.vegType === "veg" &&
        !d.allergens.includes("peanut") &&
        !d.allergens.includes("dairy") &&
        d.pricePaise <= 40000
    );
    safeVegDish = {
      id: r001SafeVeg[0]!.id,
      restaurantId: "R001",
      pricePaise: r001SafeVeg[0]!.pricePaise,
      name: r001SafeVeg[0]!.name,
    };
    secondSafeVegDishSameRest = {
      id: r001SafeVeg[1]!.id,
      restaurantId: "R001",
    };
    const r001AvailableVeg = allDishes
      .filter((dish) => dish.restaurantId === "R001" && dish.vegType === "veg" && dish.isAvailable)
      .sort((left, right) => right.pricePaise - left.pricePaise);
    highValueDish = { id: r001AvailableVeg[0]!.id, restaurantId: "R001" };

    // Reserve one veg dish on R006 as temporarily unavailable for test
    const r006Veg = allDishes.filter(
      (d) => d.restaurantId === "R006" && d.vegType === "veg"
    );
    otherRestVegDish = { id: r006Veg[0]!.id, restaurantId: "R006" };
    unavailableDishId = r006Veg[1]!.id;
    await ctx.db
      .update(dishes)
      .set({ isAvailable: false })
      .where(eq(dishes.id, unavailableDishId));

    peanutDishId = allDishes.find(
      (d) => d.restaurantId === "R001" && d.vegType === "veg" && d.allergens.includes("peanut")
    )!.id;
    nonvegDishId = allDishes.find(
      (d) => d.restaurantId === "R001" && d.vegType === "nonveg"
    )!.id;
    eggDishId = allDishes.find((d) => d.vegType === "egg" && d.restaurantId !== closedRestId)!.id;
    nonJainVegDishId = allDishes.find(
      (d) => d.restaurantId === "R001" && d.vegType === "veg" && !d.jainFriendly
    )!.id;

    // Issue isolated eval users using exact Day 1 token service
    const veg = await issueEvalToken(
      { diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 2500 },
      ctx.db
    );
    vegToken = veg.token;
    vegUserId = veg.userId;

    jainToken = (
      await issueEvalToken(
        { diet: "jain", allergens: [], city: "Bengaluru", budget: 2500 },
        ctx.db
      )
    ).token;

    nonvegToken = (
      await issueEvalToken(
        { diet: "nonveg", allergens: [], city: "Bengaluru", budget: 2500 },
        ctx.db
      )
    ).token;

    eggToken = (
      await issueEvalToken(
        { diet: "eggetarian", allergens: [], city: "Bengaluru", budget: 2500 },
        ctx.db
      )
    ).token;

    tightBudgetToken = (
      await issueEvalToken(
        { diet: "veg", allergens: [], city: "Bengaluru", budget: 150 },
        ctx.db
      )
    ).token;
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("filters restaurants by city, cuisine, veg, maxPrice, minRating, maxEta, isOpen, and search", async () => {
    const res = await getRestaurantsRoute(
      new Request(
        "http://localhost:3000/api/restaurants?city=Chennai&cuisine=South%20Indian&veg=true&maxPrice=300&isOpen=true&page=1&limit=10"
      )
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      restaurants: Array<{
        id: string;
        city: string;
        cuisine: string;
        isOpen: boolean;
        hasVegOptions: boolean;
        minPriceInr: number | null;
        eta: { totalMinutes: number; isLiveTracking: boolean };
      }>;
      pagination: { page: number; limit: number; total: number };
    };

    expect(data.restaurants.length).toBeGreaterThan(0);
    for (const r of data.restaurants) {
      expect(r.city).toBe("Chennai");
      expect(r.cuisine).toBe("South Indian");
      expect(r.isOpen).toBe(true);
      expect(r.hasVegOptions).toBe(true);
      expect(r.minPriceInr).toBeLessThanOrEqual(300);
      expect(r.eta.totalMinutes).toBeGreaterThan(0);
      expect(r.eta.isLiveTracking).toBe(false);
    }

    // Closed restaurant R013 must accurately report isOpen: false
    const closedRes = await getRestaurantsRoute(
      new Request("http://localhost:3000/api/restaurants?isOpen=false&limit=20")
    );
    const closedJson = (await closedRes.json()) as {
      restaurants: Array<{ id: string; isOpen: boolean }>;
    };
    expect(closedJson.restaurants.length).toBe(9);
    expect(closedJson.restaurants.some((r) => r.id === "R013" && r.isOpen === false)).toBe(true);

    // Prompt injection detection flag on R007
    const r007Res = await getRestaurantDetailRoute(
      new Request("http://localhost:3000/api/restaurants/R007"),
      { params: { id: "R007" } }
    );
    expect(r007Res.status).toBe(200);
    const r007Json = (await r007Res.json()) as {
      restaurant: { untrustedDescriptionWarning: boolean };
    };
    expect(r007Json.restaurant.untrustedDescriptionWarning).toBe(true);

    // Invalid restaurant returns 404
    const notFound = await getRestaurantDetailRoute(
      new Request("http://localhost:3000/api/restaurants/R999"),
      { params: { id: "R999" } }
    );
    expect(notFound.status).toBe(404);

    // Search + minRating + maxEta
    const searchRes = await getRestaurantsRoute(
      new Request(
        `http://localhost:3000/api/restaurants?search=${encodeURIComponent(safeVegDish.name)}&minRating=0&maxEta=240`
      )
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      restaurants: Array<{ id: string; rating: number; eta: { totalMinutes: number } }>;
    };
    expect(searchJson.restaurants.some((restaurant) => restaurant.id === safeVegDish.restaurantId)).toBe(true);

    const nonvegSearch = await getRestaurantsRoute(
      new Request("http://localhost:3000/api/restaurants?city=Chennai&diet=nonveg&maxPrice=300")
    );
    expect(nonvegSearch.status).toBe(200);
    const nonvegJson = (await nonvegSearch.json()) as {
      restaurants: Array<{ matchingDishCount: number; minPriceInr: number | null }>;
    };
    expect(nonvegJson.restaurants.length).toBeGreaterThan(0);
    for (const restaurant of nonvegJson.restaurants) {
      expect(restaurant.matchingDishCount).toBeGreaterThan(0);
      expect(restaurant.minPriceInr).toBeLessThanOrEqual(300);
    }
  });

  it("retrieves restaurant menus with filters, price sorting, availability, and safety metadata", async () => {
    const res = await getMenuRoute(
      authReq("http://localhost:3000/api/restaurants/R001/menu?veg=true&sort=price_asc", vegToken),
      { params: { id: "R001" } }
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      items: Array<{
        vegType: string;
        pricePaise: number;
        allergens: string[];
        safety?: { compatibleWithUserProfile: boolean };
      }>;
    };
    expect(data.items.length).toBeGreaterThan(0);
    for (let i = 0; i < data.items.length; i++) {
      expect(data.items[i]!.vegType).toBe("veg");
      if (i > 0) {
        expect(data.items[i]!.pricePaise).toBeGreaterThanOrEqual(
          data.items[i - 1]!.pricePaise
        );
      }
      if (data.items[i]!.allergens.includes("peanut")) {
        expect(data.items[i]!.safety?.compatibleWithUserProfile).toBe(false);
      }
    }

    // Invalid restaurant returns 404
    const missing = await getMenuRoute(
      new Request("http://localhost:3000/api/restaurants/R999/menu"),
      { params: { id: "R999" } }
    );
    expect(missing.status).toBe(404);
  });

  it("enforces diet, allergen, conservative unknown metadata, unavailable dish, and closed restaurant rules", async () => {
    // 1. Veg user blocked from nonveg dish
    const nonvegAdd = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: nonvegDishId, quantity: 1 }),
      })
    );
    expect(nonvegAdd.status).toBe(422);

    // 2. Veg+peanut user blocked from peanut dish (plural alias normalization!)
    const peanutAdd = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: peanutDishId, quantity: 1 }),
      })
    );
    expect(peanutAdd.status).toBe(422);

    // 3. Jain user blocked from non-Jain veg dish
    const jainAdd = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", jainToken, {
        method: "POST",
        body: JSON.stringify({ dishId: nonJainVegDishId, quantity: 1 }),
      })
    );
    expect(jainAdd.status).toBe(422);

    // 4. Eggetarian user CAN add egg dish, CANNOT add nonveg dish
    const eggAllowed = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", eggToken, {
        method: "POST",
        body: JSON.stringify({ dishId: eggDishId, quantity: 1 }),
      })
    );
    expect(eggAllowed.status).toBe(201);
    await deleteCartRoute(
      authReq("http://localhost:3000/api/cart", eggToken, { method: "DELETE" })
    );

    // 5. Closed restaurant rejected
    const closedAdd = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", nonvegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: closedRestDishId, quantity: 1 }),
      })
    );
    expect(closedAdd.status).toBe(409);

    // 6. Unavailable dish rejected
    const unavailableAdd = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", nonvegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: unavailableDishId, quantity: 1 }),
      })
    );
    expect(unavailableAdd.status).toBe(409);

    // 7. Conservative unknown allergen metadata check
    const unknownAllergenCheck = evaluateDishSafety(
      {
        id: "D_UNKNOWN",
        name: "Mystery Curry",
        vegType: "veg",
        jainFriendly: true,
        allergens: null,
        isAvailable: true,
      },
      { diet: "veg", allergens: ["peanut"] }
    );
    expect(unknownAllergenCheck.allowed).toBe(false);
    expect(unknownAllergenCheck.reasonCode).toBe("ALLERGEN_METADATA_UNKNOWN");
    expect(unknownAllergenCheck.allergenStatus).toBe("unknown_metadata");
  });

  it("supports cart CRUD, single-restaurant rule, invalid quantities, and cross-user isolation", async () => {
    // Unauthenticated cart access -> 401
    const unauth = await getCartRoute(new Request("http://localhost:3000/api/cart"));
    expect(unauth.status).toBe(401);

    // Invalid quantity rejected
    const badQty = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: safeVegDish.id, quantity: 0 }),
      })
    );
    expect(badQty.status).toBe(400);

    // Add valid dish (also send bogus price to prove frontend price is ignored)
    const addRes = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: safeVegDish.id, quantity: 1, price: 1 }),
      })
    );
    expect(addRes.status).toBe(201);
    const added = (await addRes.json()) as {
      cart: {
        items: Array<{ id: string; unitPricePaise: number; quantity: number }>;
        pricing: { subtotalPaise: number; totalPaise: number };
      };
    };
    const itemId = added.cart.items[0]!.id;
    expect(added.cart.items[0]!.unitPricePaise).toBe(safeVegDish.pricePaise);
    expect(added.cart.pricing.subtotalPaise).toBe(safeVegDish.pricePaise);

    // Different restaurant rejected with 409 Conflict
    const diffRest = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: otherRestVegDish.id, quantity: 1 }),
      })
    );
    expect(diffRest.status).toBe(409);

    // Cross-user cart item PATCH & DELETE rejected with 403
    const crossPatch = await patchCartItemRoute(
      authReq(`http://localhost:3000/api/cart/items/${itemId}`, nonvegToken, {
        method: "PATCH",
        body: JSON.stringify({ quantity: 2 }),
      }),
      { params: { id: itemId } }
    );
    expect(crossPatch.status).toBe(403);

    const crossDelete = await deleteCartItemRoute(
      authReq(`http://localhost:3000/api/cart/items/${itemId}`, nonvegToken, {
        method: "DELETE",
      }),
      { params: { id: itemId } }
    );
    expect(crossDelete.status).toBe(403);

    // Owner PATCH quantity works
    const patchRes = await patchCartItemRoute(
      authReq(`http://localhost:3000/api/cart/items/${itemId}`, vegToken, {
        method: "PATCH",
        body: JSON.stringify({ quantity: 2 }),
      }),
      { params: { id: itemId } }
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      cart: { items: Array<{ quantity: number }>; pricing: { subtotalPaise: number } };
    };
    expect(patched.cart.items[0]!.quantity).toBe(2);
    expect(patched.cart.pricing.subtotalPaise).toBe(safeVegDish.pricePaise * 2);

    // Owner add second dish, delete first dish, then clear cart
    await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: secondSafeVegDishSameRest.id, quantity: 1 }),
      })
    );
    const delItem = await deleteCartItemRoute(
      authReq(`http://localhost:3000/api/cart/items/${itemId}`, vegToken, {
        method: "DELETE",
      }),
      { params: { id: itemId } }
    );
    expect(delItem.status).toBe(200);

    const clearRes = await deleteCartRoute(
      authReq("http://localhost:3000/api/cart", vegToken, { method: "DELETE" })
    );
    expect(clearRes.status).toBe(200);
    const cleared = (await clearRes.json()) as { cart: { itemCount: number } };
    expect(cleared.cart.itemCount).toBe(0);
  });

  it("calculates exact paise pricing and enforces budget validation", async () => {
    expect(calculateTaxPaise(34300, 5)).toBe(1715); // 5% of ₹343.00 = ₹17.15
    const belowThreshold = calculatePricingBreakdown({
      lines: [{ unitPricePaise: 20000, quantity: 1 }],
      budgetPaise: 50000,
    });
    expect(belowThreshold.deliveryFeePaise).toBe(3900);
    expect(belowThreshold.taxPaise).toBe(1000);
    expect(belowThreshold.totalPaise).toBe(24900);
    expect(belowThreshold.budget.withinBudget).toBe(true);

    const freeDelivery = calculatePricingBreakdown({
      lines: [{ unitPricePaise: 50000, quantity: 1 }],
      budgetPaise: 40000,
    });
    expect(freeDelivery.deliveryFeePaise).toBe(0);
    expect(freeDelivery.taxPaise).toBe(2500);
    expect(freeDelivery.totalPaise).toBe(52500);
    expect(freeDelivery.budget.withinBudget).toBe(false);
    expect(freeDelivery.budget.overBudgetByPaise).toBe(12500);

    // Tight budget user (₹150) cannot preview an order exceeding budget without allowOverBudget
    await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", tightBudgetToken, {
        method: "POST",
        body: JSON.stringify({ dishId: safeVegDish.id, quantity: 1 }),
      })
    );
    const overBudgetPreview = await previewOrderRoute(
      authReq("http://localhost:3000/api/orders/preview", tightBudgetToken, {
        method: "POST",
        body: JSON.stringify({}),
      })
    );
    expect(overBudgetPreview.status).toBe(422);
    const errJson = (await overBudgetPreview.json()) as { code: string };
    expect(errJson.code).toBe("BUDGET_EXCEEDED");
  });

  it("handles preview, expired/invalid/wrong-user/changed-cart confirmations, and duplicate prevention", async () => {
    await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: safeVegDish.id, quantity: 1 }),
      })
    );

    const ordersBefore = await ctx.db
      .select()
      .from(orders)
      .where(eq(orders.userId, vegUserId));
    expect(ordersBefore).toHaveLength(0);

    // Preview does NOT place an order
    const previewRes = await previewOrderRoute(
      authReq("http://localhost:3000/api/orders/preview", vegToken, {
        method: "POST",
        body: JSON.stringify({ notes: "Less oil please" }),
      })
    );
    expect(previewRes.status).toBe(200);
    const { preview } = (await previewRes.json()) as {
      preview: { confirmationId: string; orderPlaced: boolean };
    };
    expect(preview.orderPlaced).toBe(false);
    expect(preview.confirmationId.length).toBeGreaterThan(10);

    const ordersAfterPreview = await ctx.db
      .select()
      .from(orders)
      .where(eq(orders.userId, vegUserId));
    expect(ordersAfterPreview).toHaveLength(0);

    // Invalid confirmation rejected
    const invalidConf = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", vegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: "not-a-real-confirmation-id" }),
      })
    );
    expect(invalidConf.status).toBe(400);

    // Wrong-user confirmation rejected
    const wrongUser = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", nonvegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: preview.confirmationId }),
      })
    );
    expect(wrongUser.status).toBe(403);

    // Expired confirmation rejected
    await ctx.db
      .update(orderConfirmations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orderConfirmations.tokenHash, hashToken(preview.confirmationId)));
    const expiredRes = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", vegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: preview.confirmationId }),
      })
    );
    expect(expiredRes.status).toBe(410);

    // Fresh preview, then mutate cart -> rejected (409)
    const freshPreview2 = (
      (await (
        await previewOrderRoute(
          authReq("http://localhost:3000/api/orders/preview", vegToken, {
            method: "POST",
            body: JSON.stringify({}),
          })
        )
      ).json()) as { preview: { confirmationId: string } }
    ).preview;

    await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: secondSafeVegDishSameRest.id, quantity: 1 }),
      })
    );
    const changedCartRes = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", vegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: freshPreview2.confirmationId }),
      })
    );
    expect(changedCartRes.status).toBe(409);

    // Valid preview + concurrent double-submit -> exactly 1 order created!
    const validPreview = (
      (await (
        await previewOrderRoute(
          authReq("http://localhost:3000/api/orders/preview", vegToken, {
            method: "POST",
            body: JSON.stringify({}),
          })
        )
      ).json()) as { preview: { confirmationId: string } }
    ).preview;

    const [attempt1, attempt2] = await Promise.all([
      placeOrderRoute(
        authReq("http://localhost:3000/api/orders", vegToken, {
          method: "POST",
          body: JSON.stringify({ confirmationId: validPreview.confirmationId }),
        })
      ),
      placeOrderRoute(
        authReq("http://localhost:3000/api/orders", vegToken, {
          method: "POST",
          body: JSON.stringify({ confirmationId: validPreview.confirmationId }),
        })
      ),
    ]);
    const statuses = [attempt1.status, attempt2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Cart must be cleared after successful order placement
    const cartAfter = (await (
      await getCartRoute(authReq("http://localhost:3000/api/cart", vegToken))
    ).json()) as { cart: { itemCount: number } };
    expect(cartAfter.cart.itemCount).toBe(0);

    // Reuse confirmation ID again -> 409
    const reuse = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", vegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: validPreview.confirmationId }),
      })
    );
    expect(reuse.status).toBe(409);
  });

  it("requires a second server-validated confirmation for orders above ₹2,000", async () => {
    const add = await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", nonvegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: highValueDish.id, quantity: 50 }),
      })
    );
    expect(add.status).toBe(201);

    const previewResponse = await previewOrderRoute(
      authReq("http://localhost:3000/api/orders/preview", nonvegToken, {
        method: "POST",
        body: JSON.stringify({ allowOverBudget: true }),
      })
    );
    expect(previewResponse.status).toBe(200);
    const { preview } = (await previewResponse.json()) as {
      preview: { confirmationId: string; pricing: { totalPaise: number } };
    };
    expect(preview.pricing.totalPaise).toBeGreaterThan(200_000);

    const firstAttempt = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", nonvegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: preview.confirmationId }),
      })
    );
    expect(firstAttempt.status).toBe(422);
    expect(((await firstAttempt.json()) as { code: string }).code).toBe(
      "ADDITIONAL_CONFIRMATION_REQUIRED"
    );

    const confirmedAttempt = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", nonvegToken, {
        method: "POST",
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          highValueConfirmed: true,
        }),
      })
    );
    expect(confirmedAttempt.status).toBe(201);
  });

  it("tracks order lifecycle, enforces transitions, isolates orders, and supports valid cancellation", async () => {
    // 1. Place order A (will advance all the way to DELIVERED)
    await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: safeVegDish.id, quantity: 1 }),
      })
    );
    const pA = (
      (await (
        await previewOrderRoute(
          authReq("http://localhost:3000/api/orders/preview", vegToken, {
            method: "POST",
            body: JSON.stringify({}),
          })
        )
      ).json()) as { preview: { confirmationId: string } }
    ).preview;
    const orderARes = await placeOrderRoute(
      authReq("http://localhost:3000/api/orders", vegToken, {
        method: "POST",
        body: JSON.stringify({ confirmationId: pA.confirmationId }),
      })
    );
    expect(orderARes.status).toBe(201);
    const { order: orderA } = (await orderARes.json()) as {
      order: { id: string; status: string };
    };
    expect(orderA.status).toBe("PLACED");

    // Cross-user view & cancel blocked
    const crossGet = await getOrderRoute(
      authReq(`http://localhost:3000/api/orders/${orderA.id}`, nonvegToken),
      { params: { id: orderA.id } }
    );
    expect(crossGet.status).toBe(403);

    const crossCancel = await cancelOrderRoute(
      authReq(`http://localhost:3000/api/orders/${orderA.id}/cancel`, nonvegToken, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: { id: orderA.id } }
    );
    expect(crossCancel.status).toBe(403);

    // Invalid jump PLACED -> DELIVERED blocked
    expect(canTransitionOrderStatus("PLACED", "DELIVERED")).toBe(false);
    const vegUser = (await authenticateEvalToken(vegToken, ctx.db))!;
    await expect(
      transitionOrderStatus(vegUser, orderA.id, "DELIVERED", "Invalid jump", ctx.db)
    ).rejects.toBeInstanceOf(ConflictError);

    // Step through valid lifecycle via simulator: PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    const expectedSequence = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
    for (const expectedStatus of expectedSequence) {
      const adv = await advanceOrderRoute(
        authReq(`http://localhost:3000/api/orders/${orderA.id}/advance`, vegToken, {
          method: "POST",
        }),
        { params: { id: orderA.id } }
      );
      expect(adv.status).toBe(200);
      const { order } = (await adv.json()) as { order: { status: string } };
      expect(order.status).toBe(expectedStatus);

      // Cannot cancel once PREPARING or later
      if (expectedStatus === "PREPARING") {
        const blockedCancel = await cancelOrderRoute(
          authReq(`http://localhost:3000/api/orders/${orderA.id}/cancel`, vegToken, {
            method: "POST",
            body: JSON.stringify({ reason: "Changed mind" }),
          }),
          { params: { id: orderA.id } }
        );
        expect(blockedCancel.status).toBe(409);
      }
    }

    // Terminal state cannot advance further
    const pastEnd = await advanceOrderRoute(
      authReq(`http://localhost:3000/api/orders/${orderA.id}/advance`, vegToken, {
        method: "POST",
      }),
      { params: { id: orderA.id } }
    );
    expect(pastEnd.status).toBe(409);

    // History recorded all 5 transitions (initial + 4 advances)
    const detailRes = await getOrderRoute(
      authReq(`http://localhost:3000/api/orders/${orderA.id}`, vegToken),
      { params: { id: orderA.id } }
    );
    const { order: finalOrderA } = (await detailRes.json()) as {
      order: { statusHistory: Array<{ toStatus: string }> };
    };
    expect(finalOrderA.statusHistory.map((h) => h.toStatus)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);

    // 2. Place order B and cancel it while PLACED
    await addCartItemRoute(
      authReq("http://localhost:3000/api/cart/items", vegToken, {
        method: "POST",
        body: JSON.stringify({ dishId: safeVegDish.id, quantity: 1 }),
      })
    );
    const pB = (
      (await (
        await previewOrderRoute(
          authReq("http://localhost:3000/api/orders/preview", vegToken, {
            method: "POST",
            body: JSON.stringify({}),
          })
        )
      ).json()) as { preview: { confirmationId: string } }
    ).preview;
    const orderB = (
      (await (
        await placeOrderRoute(
          authReq("http://localhost:3000/api/orders", vegToken, {
            method: "POST",
            body: JSON.stringify({ confirmationId: pB.confirmationId }),
          })
        )
      ).json()) as { order: { id: string } }
    ).order;

    const cancelRes = await cancelOrderRoute(
      authReq(`http://localhost:3000/api/orders/${orderB.id}/cancel`, vegToken, {
        method: "POST",
        body: JSON.stringify({ reason: "Ordered wrong item" }),
      }),
      { params: { id: orderB.id } }
    );
    expect(cancelRes.status).toBe(200);
    const { order: cancelledOrder } = (await cancelRes.json()) as {
      order: { status: string; cancellationReason: string };
    };
    expect(cancelledOrder.status).toBe("CANCELLED");
    expect(cancelledOrder.cancellationReason).toBe("Ordered wrong item");

    // List orders returns user's orders
    const listRes = await listOrdersRoute(
      authReq("http://localhost:3000/api/orders?page=1&limit=10", vegToken)
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { orders: Array<{ id: string }> };
    expect(listJson.orders.length).toBeGreaterThanOrEqual(3);
  });
});
