import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { POST as evalTokenRoute } from "@/app/api/eval/token/route";
import { requireAuthFromToken } from "@/lib/auth/session";
import { CartService } from "@/modules/cart/cart.service";
import { OrderService } from "@/modules/orders/order.service";
import { RestaurantService } from "@/modules/restaurants/restaurant.service";
import { tickDeliverySimulator, getStepSeconds } from "@/modules/delivery/simulator";
import type { AuthenticatedUser } from "@/lib/auth/session";

describe("Integration: Auth, Eval Token, Commerce, Confirmations & Lifecycle", () => {
  let vegUser: AuthenticatedUser;
  let otherUser: AuthenticatedUser;
  let jainUser: AuthenticatedUser;
  const createdUserIds: string[] = [];
  let safeVegDishId = "";
  let peanutVegDishId = "";
  let nonVegDishId = "";
  let closedRestaurantDishId = "";

  beforeAll(async () => {
    const reqVeg = new Request("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 2500,
      }),
    });
    const resVeg = await evalTokenRoute(reqVeg);
    expect(resVeg.status).toBe(200);
    const jsonVeg = await resVeg.json();
    // Exact contract: { token: "..." }
    expect(Object.keys(jsonVeg)).toEqual(["token"]);
    vegUser = await requireAuthFromToken(jsonVeg.token);
    createdUserIds.push(vegUser.id);

    const reqOther = new Request("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "nonveg",
        allergens: [],
        city: "Hyderabad",
        budget: 1500,
      }),
    });
    const resOther = await evalTokenRoute(reqOther);
    const jsonOther = await resOther.json();
    otherUser = await requireAuthFromToken(jsonOther.token);
    createdUserIds.push(otherUser.id);

    const reqJain = new Request("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "jain",
        allergens: [],
        city: "Mumbai",
        budget: 1000,
      }),
    });
    const resJain = await evalTokenRoute(reqJain);
    const jsonJain = await resJain.json();
    jainUser = await requireAuthFromToken(jsonJain.token);
    createdUserIds.push(jainUser.id);

    // Find real dataset dishes for tests
    const safeVeg = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "veg",
        NOT: { allergens: { has: "peanut" } },
        price: { lte: 350 },
        restaurant: { isOpen: true, city: "Bengaluru" },
      },
      orderBy: { price: "asc" },
    });
    safeVegDishId = safeVeg.id;

    const peanutVeg = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "veg",
        allergens: { has: "peanut" },
        restaurant: { isOpen: true },
      },
    });
    peanutVegDishId = peanutVeg.id;

    const nonVeg = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "nonveg",
        restaurant: { isOpen: true },
      },
    });
    nonVegDishId = nonVeg.id;

    const closedDish = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "veg",
        NOT: { allergens: { has: "peanut" } },
        restaurant: { isOpen: false },
      },
    });
    closedRestaurantDishId = closedDish.id;
  });
    it("blocks dairy, tree-nut, gluten, and incomplete allergen metadata at cart level", async () => {
    const originalDish = await prisma.dish.findUniqueOrThrow({
      where: { id: safeVegDishId },
    });

    const restrictedAllergens = ["dairy", "tree_nut", "gluten"];
    const safetyTestUser: AuthenticatedUser = {
      ...vegUser,
      preference: {
        ...vegUser.preference,
        allergens: restrictedAllergens,
      },
    };

    await CartService.clearCart(vegUser.id);

    try {
      for (const allergen of restrictedAllergens) {
        await prisma.dish.update({
          where: { id: safeVegDishId },
          data: {
            allergens: [allergen],
            allergenDataStatus: "COMPLETE",
          },
        });

        await expect(
          CartService.addItem(safetyTestUser, {
            dishId: safeVegDishId,
            quantity: 1,
          })
        ).rejects.toThrow(/restricted allergen/i);
      }

      // Missing allergen metadata must also be rejected.
      await prisma.dish.update({
        where: { id: safeVegDishId },
        data: {
          allergens: [],
          allergenDataStatus: "MISSING",
        },
      });

      await expect(
        CartService.addItem(safetyTestUser, {
          dishId: safeVegDishId,
          quantity: 1,
        })
      ).rejects.toThrow(/allergen information/i);

      const cart = await prisma.cart.findUnique({
        where: { userId: vegUser.id },
        include: { items: true },
      });

      expect(cart?.items ?? []).toHaveLength(0);
    } finally {
      await prisma.dish.update({
        where: { id: safeVegDishId },
        data: {
          allergens: originalDish.allergens,
          allergenDataStatus: originalDish.allergenDataStatus,
        },
      });

      await CartService.clearCart(vegUser.id);
    }
  });

  afterAll(async () => {
    // Cleanup ephemeral eval users
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
  });

  it("seeds all 120 restaurants and 3,000 dishes", async () => {
    const [rCount, dCount] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
    ]);
    expect(rCount).toBe(120);
    expect(dCount).toBe(3000);
  });

  it("filters restaurants by city, ETA, and open status with pagination", async () => {
    const res = await RestaurantService.searchRestaurants({
      city: "Bengaluru",
      openOnly: true,
      maxEta: 45,
      page: 1,
      limit: 5,
    });
    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items.length).toBeLessThanOrEqual(5);
    for (const r of res.items) {
      expect(r.city).toBe("Bengaluru");
      expect(r.isOpen).toBe(true);
      expect(r.etaMinutes).toBeLessThanOrEqual(45);
    }
  });

  it("blocks non-veg, peanut-allergen, and closed-restaurant dishes", async () => {
    await expect(
      CartService.addItem(vegUser, { dishId: nonVegDishId, quantity: 1 })
    ).rejects.toThrow(/vegetarian/i);

    await expect(
      CartService.addItem(vegUser, { dishId: peanutVegDishId, quantity: 1 })
    ).rejects.toThrow(/peanut/i);

    await expect(
      CartService.addItem(vegUser, { dishId: closedRestaurantDishId, quantity: 1 })
    ).rejects.toThrow(/closed/i);

    const nonJainVeg = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "veg",
        jainFriendly: false,
        restaurant: { isOpen: true },
      },
    });
    await expect(
      CartService.addItem(jainUser, { dishId: nonJainVeg.id, quantity: 1 })
    ).rejects.toThrow(/Jain-friendly/i);
  });

  it("enforces missing, cross-user, modified-cart, expired, and reused confirmation rules", async () => {
    // Missing confirmation rejected
    await expect(
      OrderService.placeOrder(vegUser, { confirmationId: "" })
    ).rejects.toThrow(/confirmationId/i);

    // Add valid dish & preview
    await CartService.clearCart(vegUser.id);
    const cart1 = await CartService.addItem(vegUser, {
      dishId: safeVegDishId,
      quantity: 1,
    });
    const preview1 = await OrderService.previewOrder(vegUser);
    expect(preview1.confirmationId).toMatch(/^conf_/);

    // Cross-user access denied
    await expect(
      OrderService.placeOrder(otherUser, {
        confirmationId: preview1.confirmationId,
      })
    ).rejects.toThrow(/does not belong/i);

    // Cart modification invalidates previous confirmation
    await CartService.updateItemQuantity(vegUser, cart1.items[0].id, 2);
    await expect(
      OrderService.placeOrder(vegUser, {
        confirmationId: preview1.confirmationId,
      })
    ).rejects.toThrow(/invalidated/i);

    // Expired confirmation rejected
    const preview2 = await OrderService.previewOrder(vegUser);
    await prisma.orderConfirmation.update({
      where: { token: preview2.confirmationId },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    await expect(
      OrderService.placeOrder(vegUser, {
        confirmationId: preview2.confirmationId,
      })
    ).rejects.toThrow(/expired/i);

    // Valid placement + atomic double-submit prevention
    const preview3 = await OrderService.previewOrder(vegUser);
    const [r1, r2] = await Promise.allSettled([
      OrderService.placeOrder(vegUser, { confirmationId: preview3.confirmationId }),
      OrderService.placeOrder(vegUser, { confirmationId: preview3.confirmationId }),
    ]);
    const succeeded = [r1, r2].filter((r) => r.status === "fulfilled");
    const failed = [r1, r2].filter((r) => r.status === "rejected");
    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    const placedOrder = (succeeded[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof OrderService.placeOrder>>>).value;
    expect(placedOrder.status).toBe("PLACED");

    // Replayed confirmation rejected
    await expect(
      OrderService.placeOrder(vegUser, { confirmationId: preview3.confirmationId })
    ).rejects.toThrow(/already been used/i);

    // Cross-user order tracking & cancel rejected
    await expect(
      OrderService.getOrderById(otherUser, placedOrder.id)
    ).rejects.toThrow(/permission/i);
    await expect(
      OrderService.cancelOrder(otherUser, placedOrder.id)
    ).rejects.toThrow(/permission/i);

    // Delivery simulator advances order through valid lifecycle
    const past = new Date(Date.now() - 1000);
    await prisma.order.update({
      where: { id: placedOrder.id },
      data: { nextTransitionAt: past },
    });
    await tickDeliverySimulator();
    const afterTick = await OrderService.getOrderById(vegUser, placedOrder.id);
    expect(afterTick.status).toBe("ACCEPTED");
    expect(afterTick.statusHistory.length).toBeGreaterThanOrEqual(2);

    // Cancel eligible order
    const cancelled = await OrderService.cancelOrder(
      vegUser,
      placedOrder.id,
      "Test cancel"
    );
    expect(cancelled.status).toBe("CANCELLED");

    // Re-cancelling fails
    await expect(
      OrderService.cancelOrder(vegUser, placedOrder.id)
    ).rejects.toThrow(/can no longer be cancelled/i);
  });

  it("enforces price-change invalidation and ₹2,000 high-value approval", async () => {
    const expensiveDish = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "veg",
        NOT: { allergens: { has: "peanut" } },
        price: { gte: 280 },
        restaurant: { isOpen: true },
      },
    });
    const originalPrice = expensiveDish.price;

    await CartService.clearCart(vegUser.id);
    await CartService.addItem(vegUser, {
      dishId: expensiveDish.id,
      quantity: 1,
    });
    const pPrice = await OrderService.previewOrder(vegUser, { budgetOverride: 5000 });

    // Mutate dish price directly in DB after preview
    await prisma.dish.update({
      where: { id: expensiveDish.id },
      data: { price: originalPrice + 25 },
    });
    try {
      await expect(
        OrderService.placeOrder(vegUser, { confirmationId: pPrice.confirmationId })
      ).rejects.toThrow(/changed after preview/i);
    } finally {
      await prisma.dish.update({
        where: { id: expensiveDish.id },
        data: { price: originalPrice },
      });
    }

    // ₹2,000+ approval requirement
    await CartService.clearCart(vegUser.id);
    await CartService.addItem(vegUser, {
      dishId: expensiveDish.id,
      quantity: 8, // 8 * >=280 = > ₹2,240
    });
    const highPrev = await OrderService.previewOrder(vegUser, {
      budgetOverride: 5000,
    });
    expect(highPrev.requiresHighValueApproval).toBe(true);
    expect(highPrev.totalAmount).toBeGreaterThan(2000);

    await expect(
      OrderService.placeOrder(vegUser, {
        confirmationId: highPrev.confirmationId,
        highValueApproved: false,
      })
    ).rejects.toThrow(/exceeds ₹2000/i);

    const okHighOrder = await OrderService.placeOrder(vegUser, {
      confirmationId: highPrev.confirmationId,
      highValueApproved: true,
    });
    expect(okHighOrder.highValueApproved).toBe(true);
    expect(getStepSeconds()).toBeGreaterThan(0);
  });
});
