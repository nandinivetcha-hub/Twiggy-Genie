import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { CartService } from "@/modules/cart/cart.service";
import { ConfirmationService } from "@/modules/confirmations/confirmation.service";
import { SafetyService } from "@/modules/safety/safety.service";
import {
  calculateDeliveryEta,
  calculateOrderPricing,
  getHighValueApprovalThreshold,
} from "@/modules/delivery/eta";
import {
  advanceOrderIfDue,
  canCancelOrder,
  getStepSeconds,
} from "@/modules/delivery/simulator";
import { UserService } from "@/modules/users/user.service";

function generateOrderNumber(): string {
  const num = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `TWG-${num}`;
}

export class OrderService {
  /**
   * Validates the user's cart against all safety rules, computes exact final
   * pricing & ETA, and mints a cryptographically secure, single-use
   * confirmation ID bound to the user + cart snapshot.
   */
  static async previewOrder(
    user: AuthenticatedUser,
    options?: {
      addressId?: string;
      budgetOverride?: number;
      highValueApproved?: boolean;
    }
  ) {
    const cart = await prisma.cart.findUnique({
      where: { userId: user.id },
      include: {
        restaurant: true,
        items: {
          include: { dish: { include: { restaurant: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!cart || cart.items.length === 0) {
      throw new AppError(
        "CART_EMPTY",
        "Your cart is empty. Add at least one dish before previewing an order.",
        400
      );
    }

    let address = user.defaultAddress;
    if (options?.addressId) {
      const found = await prisma.address.findFirst({
        where: { id: options.addressId, userId: user.id },
      });
      if (!found) {
        throw new AppError(
          "NOT_FOUND",
          "Delivery address not found for this user.",
          404
        );
      }
      address = found;
    }

    const restaurant = cart.restaurant ?? cart.items[0].dish.restaurant;
    const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
    const eta = calculateDeliveryEta({
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      prepMinutes: maxPrep,
      userLat: address?.lat ?? null,
      userLng: address?.lng ?? null,
      userCity: address?.city ?? user.preference.city ?? restaurant.city,
    });

    const items = cart.items.map((i) => ({
      dishId: i.dish.id,
      dishName: i.dish.name,
      vegType: i.dish.vegType,
      jainFriendly: i.dish.jainFriendly,
      spiceLevel: i.dish.spiceLevel,
      allergens: i.dish.allergens,
      quantity: i.quantity,
      unitPrice: i.dish.price,
      lineTotal: i.dish.price * i.quantity,
    }));

    const subtotal = items.reduce((acc, i) => acc + i.lineTotal, 0);
    const pricing = calculateOrderPricing(subtotal, eta.distanceKm);
    const effectiveBudget =
      options?.budgetOverride !== undefined
        ? options.budgetOverride
        : user.preference.defaultBudget;

    // Rule 9: Revalidate all safety rules during preview (note: high-value
    // approval is flagged in preview so user can explicitly approve it!)
    const safety = SafetyService.validateCart({
      user: user.preference,
      items: cart.items.map((i) => ({
        quantity: i.quantity,
        dish: {
          id: i.dish.id,
          name: i.dish.name,
          vegType: i.dish.vegType,
          jainFriendly: i.dish.jainFriendly,
          allergens: i.dish.allergens,
          allergenDataStatus: i.dish.allergenDataStatus,
          price: i.dish.price,
          isAvailable: i.dish.isAvailable,
          restaurantId: i.dish.restaurantId,
          restaurantIsOpen: i.dish.restaurant.isOpen,
          restaurantName: i.dish.restaurant.name,
        },
      })),
      totalAmount: pricing.totalAmount,
      effectiveBudget,
      highValueApproved: options?.highValueApproved,
      enforceBudget: true,
      enforceHighValueApproval: false,
    });

    // Reject hard safety violations (closed restaurant, allergen, diet, budget)
    if (!safety.safe) {
      const closedOnly = safety.violations.every(
        (v) => v.rule === "RESTAURANT_CLOSED"
      );
      const budgetOnly = safety.violations.every(
        (v) => v.rule === "BUDGET_EXCEEDED"
      );
      throw new AppError(
        closedOnly
          ? "RESTAURANT_CLOSED"
          : budgetOnly
            ? "BUDGET_EXCEEDED"
            : "SAFETY_VIOLATION",
        safety.violations.map((v) => v.message).join(" "),
        closedOnly ? 409 : 422,
        {
          violations: safety.violations,
          pricing,
          budgetLimit: effectiveBudget,
        }
      );
    }

    const threshold = getHighValueApprovalThreshold();
    const requiresHighValueApproval = pricing.totalAmount > threshold;

    const snapshotHash = SafetyService.computeCartSnapshotHash({
      userId: user.id,
      restaurantId: restaurant.id,
      addressId: address?.id ?? null,
      cartVersion: cart.version,
      diet: user.preference.diet,
      allergens: user.preference.allergens,
      budgetLimit: effectiveBudget,
      totalAmount: pricing.totalAmount,
      items: items.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
    });

    const confirmation = await ConfirmationService.createConfirmation({
      userId: user.id,
      restaurantId: restaurant.id,
      addressId: address?.id ?? null,
      cartVersion: cart.version,
      cartSnapshotHash: snapshotHash,
      cartSnapshotJson: {
        items,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        addressText: address
          ? `${address.line1}${address.area ? `, ${address.area}` : ""}, ${address.city}`
          : `${user.preference.city} (city center)`,
      },
      subtotal: pricing.subtotal,
      taxAmount: pricing.taxAmount,
      deliveryFee: pricing.deliveryFee,
      totalAmount: pricing.totalAmount,
      distanceKm: eta.distanceKm,
      etaMinutes: eta.etaMinutes,
      budgetLimit: effectiveBudget,
      requiresHighValueApproval,
      highValueApproved: Boolean(options?.highValueApproved),
    });

    return {
      confirmationId: confirmation.token,
      expiresAt: confirmation.expiresAt.toISOString(),
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        isOpen: restaurant.isOpen,
        rating: restaurant.rating,
      },
      deliveryAddress: address
        ? `${address.line1}${address.area ? `, ${address.area}` : ""}, ${address.city}`
        : `${user.preference.city} (default city center)`,
      items,
      subtotal: pricing.subtotal,
      deliveryFee: pricing.deliveryFee,
      taxAmount: pricing.taxAmount,
      totalAmount: pricing.totalAmount,
      freeDeliveryApplied: pricing.freeDeliveryApplied,
      distanceKm: eta.distanceKm,
      etaMinutes: eta.etaMinutes,
      prepMinutes: eta.prepMinutes,
      travelMinutes: eta.travelMinutes,
      budgetLimit: effectiveBudget,
      requiresHighValueApproval,
      highValueThreshold: threshold,
      highValueApproved: Boolean(options?.highValueApproved),
      safetyChecksPassed: true,
      note: requiresHighValueApproval && !options?.highValueApproved
        ? `This order totals ₹${pricing.totalAmount}, which exceeds ₹${threshold}. Explicit additional approval (highValueApproved: true) is required to place it.`
        : "Review items and total carefully. Call place_order with this confirmationId only after explicit user confirmation.",
    };
  }

  /**
   * Places an order atomically inside a PostgreSQL transaction.
   * Verifies confirmation token ownership, expiry, single-use, cart snapshot,
   * restaurant open status, dish availability, safety rules, budget, and
   * high-value (>₹2,000) approval.
   */
  static async placeOrder(
    user: AuthenticatedUser,
    input: { confirmationId: string; highValueApproved?: boolean }
  ) {
    if (!input.confirmationId || input.confirmationId.trim().length < 10) {
      throw new AppError(
        "CONFIRMATION_REQUIRED",
        "A valid confirmationId from preview_order is required before placing an order.",
        400
      );
    }

    const tokenRef = input.confirmationId.trim();
    const now = new Date();

    const createdOrder = await prisma.$transaction(async (tx) => {
      const confirmation = await tx.orderConfirmation.findFirst({
        where: {
          OR: [{ token: tokenRef }, { id: tokenRef }],
        },
      });

      if (!confirmation) {
        throw new AppError(
          "CONFIRMATION_INVALID",
          "Confirmation ID not found.",
          404
        );
      }

      // Cross-user isolation check
      if (confirmation.userId !== user.id) {
        throw new AppError(
          "FORBIDDEN",
          "This confirmation ID does not belong to the authenticated user.",
          403
        );
      }

      if (confirmation.status === "USED") {
        throw new AppError(
          "CONFIRMATION_USED",
          "This confirmation ID has already been used to place an order.",
          409
        );
      }

      if (confirmation.status === "INVALIDATED") {
        throw new AppError(
          "CONFIRMATION_INVALID",
          `This confirmation ID was invalidated: ${confirmation.invalidationReason ?? "cart or preferences changed"}. Please preview your order again.`,
          409
        );
      }

      if (
        confirmation.status === "EXPIRED" ||
        confirmation.expiresAt.getTime() <= now.getTime()
      ) {
        await tx.orderConfirmation.updateMany({
          where: { id: confirmation.id, status: "PENDING" },
          data: { status: "EXPIRED" },
        });
        throw new AppError(
          "CONFIRMATION_EXPIRED",
          "This confirmation ID has expired. Please run preview_order again.",
          409
        );
      }

      // Load live cart, dishes, restaurant, and address
      const cart = await tx.cart.findUnique({
        where: { userId: user.id },
        include: {
          restaurant: true,
          items: {
            include: { dish: { include: { restaurant: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!cart || cart.items.length === 0) {
        throw new AppError("CART_EMPTY", "Your cart is empty.", 400);
      }

      const restaurant = cart.restaurant ?? cart.items[0].dish.restaurant;
      if (restaurant.id !== confirmation.restaurantId) {
        throw new AppError(
          "CART_MISMATCH",
          "Cart restaurant changed since preview. Please preview again.",
          409
        );
      }

      const address = confirmation.addressId
        ? await tx.address.findFirst({
            where: { id: confirmation.addressId, userId: user.id },
          })
        : user.defaultAddress;

      const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
      const eta = calculateDeliveryEta({
        restaurantLat: restaurant.lat,
        restaurantLng: restaurant.lng,
        prepMinutes: maxPrep,
        userLat: address?.lat ?? null,
        userLng: address?.lng ?? null,
        userCity: address?.city ?? user.preference.city ?? restaurant.city,
      });

      const subtotal = cart.items.reduce(
        (acc, i) => acc + i.dish.price * i.quantity,
        0
      );
      const pricing = calculateOrderPricing(subtotal, eta.distanceKm);

      // Recompute canonical snapshot hash to catch price/qty/item/address/diet mutations
      const currentHash = SafetyService.computeCartSnapshotHash({
        userId: user.id,
        restaurantId: restaurant.id,
        addressId: confirmation.addressId ?? null,
        cartVersion: cart.version,
        diet: user.preference.diet,
        allergens: user.preference.allergens,
        budgetLimit: confirmation.budgetLimit ?? null,
        totalAmount: pricing.totalAmount,
        items: cart.items.map((i) => ({
          dishId: i.dish.id,
          quantity: i.quantity,
          unitPrice: i.dish.price,
        })),
      });

      if (currentHash !== confirmation.cartSnapshotHash) {
        await tx.orderConfirmation.updateMany({
          where: { id: confirmation.id, status: "PENDING" },
          data: {
            status: "INVALIDATED",
            invalidatedAt: now,
            invalidationReason:
              "Cart contents, item prices, or safety constraints changed after preview.",
          },
        });
        throw new AppError(
          "CART_MISMATCH",
          "Your cart, prices, or preferences changed after preview. Confirmation invalidated — please preview again.",
          409
        );
      }

      const effectiveHighValueApproved = Boolean(
        confirmation.highValueApproved || input.highValueApproved
      );

      // Rule 9: Final safety revalidation immediately before persisting order
      const safety = SafetyService.validateCart({
        user: user.preference,
        items: cart.items.map((i) => ({
          quantity: i.quantity,
          dish: {
            id: i.dish.id,
            name: i.dish.name,
            vegType: i.dish.vegType,
            jainFriendly: i.dish.jainFriendly,
            allergens: i.dish.allergens,
            allergenDataStatus: i.dish.allergenDataStatus,
            price: i.dish.price,
            isAvailable: i.dish.isAvailable,
            restaurantId: i.dish.restaurantId,
            restaurantIsOpen: i.dish.restaurant.isOpen,
            restaurantName: i.dish.restaurant.name,
          },
        })),
        totalAmount: pricing.totalAmount,
        effectiveBudget: confirmation.budgetLimit ?? user.preference.defaultBudget,
        highValueApproved: effectiveHighValueApproved,
        enforceBudget: true,
        enforceHighValueApproval: true,
      });

      if (!safety.safe) {
        const needsHighValue = safety.violations.some(
          (v) => v.rule === "HIGH_VALUE_APPROVAL"
        );
        const closedOnly = safety.violations.every(
          (v) => v.rule === "RESTAURANT_CLOSED"
        );
        const budgetOnly = safety.violations.every(
          (v) => v.rule === "BUDGET_EXCEEDED"
        );
        throw new AppError(
          needsHighValue
            ? "HIGH_VALUE_APPROVAL_REQUIRED"
            : closedOnly
              ? "RESTAURANT_CLOSED"
              : budgetOnly
                ? "BUDGET_EXCEEDED"
                : "SAFETY_VIOLATION",
          safety.violations.map((v) => v.message).join(" "),
          needsHighValue ? 403 : closedOnly ? 409 : 422,
          { violations: safety.violations }
        );
      }

      // ATOMIC SINGLE-USE CONSUMPTION (prevents concurrent replay races)
      const consumed = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmation.id,
          userId: user.id,
          status: "PENDING",
          expiresAt: { gt: now },
        },
        data: {
          status: "USED",
          usedAt: now,
          highValueApproved: effectiveHighValueApproved,
        },
      });

      if (consumed.count !== 1) {
        throw new AppError(
          "CONFIRMATION_USED",
          "Confirmation ID was already consumed or expired concurrently.",
          409
        );
      }

      const deliveryAddressText = address
        ? `${address.line1}${address.area ? `, ${address.area}` : ""}, ${address.city}`
        : `${user.preference.city} (city center)`;

      const stepMs = getStepSeconds() * 1000;
      const estimatedDeliveryAt = new Date(
        now.getTime() + eta.etaMinutes * 60 * 1000
      );

      const order = await tx.order.create({
        data: {
          orderNumber: generateOrderNumber(),
          userId: user.id,
          restaurantId: restaurant.id,
          addressId: address?.id ?? null,
          confirmationId: confirmation.id,
          status: "PLACED",
          subtotal: pricing.subtotal,
          taxAmount: pricing.taxAmount,
          deliveryFee: pricing.deliveryFee,
          totalAmount: pricing.totalAmount,
          distanceKm: eta.distanceKm,
          etaMinutes: eta.etaMinutes,
          deliveryAddressText,
          highValueApproved: effectiveHighValueApproved,
          highValueApprovedAt: effectiveHighValueApproved ? now : null,
          estimatedDeliveryAt,
          nextTransitionAt: new Date(now.getTime() + stepMs),
          items: {
            create: cart.items.map((i) => ({
              dishId: i.dish.id,
              dishName: i.dish.name,
              vegType: i.dish.vegType,
              jainFriendly: i.dish.jainFriendly,
              spiceLevel: i.dish.spiceLevel,
              allergens: i.dish.allergens,
              unitPrice: i.dish.price,
              quantity: i.quantity,
              lineTotal: i.dish.price * i.quantity,
            })),
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: "PLACED",
              note: "Order confirmed and placed securely.",
              actor: user.id,
            },
          },
        },
        include: {
          restaurant: {
            select: {
              id: true,
              name: true,
              city: true,
              cuisine: true,
              rating: true,
            },
          },
          items: true,
          statusHistory: { orderBy: { createdAt: "asc" } },
        },
      });

      // Clear cart atomically inside same transaction
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null, version: { increment: 1 } },
      });

      return order;
    });

    // Bonus: learn preference memory asynchronously (non-blocking)
    const avgSpice =
      createdOrder.items.reduce((a, i) => a + i.spiceLevel, 0) /
      Math.max(1, createdOrder.items.length);
    await UserService.recordOrderPreferenceMemory(
      user.id,
      createdOrder.restaurant.cuisine,
      avgSpice
    );

    return createdOrder;
  }

  static async getOrderById(user: AuthenticatedUser, orderRef: string) {
    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: orderRef }, { orderNumber: orderRef }],
      },
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            city: true,
            cuisine: true,
            rating: true,
          },
        },
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!order) {
      throw new AppError("NOT_FOUND", `Order "${orderRef}" not found.`, 404);
    }
    if (order.userId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to access this order.",
        403
      );
    }

    // Advance simulator status lazily if due (serverless-friendly!)
    await advanceOrderIfDue(order.id);

    return await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            city: true,
            cuisine: true,
            rating: true,
          },
        },
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });
  }

  static async listOrders(user: AuthenticatedUser, limit = 30) {
    const orders = await prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: Math.min(100, Math.max(1, limit)),
      select: { id: true },
    });

    for (const o of orders) {
      await advanceOrderIfDue(o.id);
    }

    return await prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: Math.min(100, Math.max(1, limit)),
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            city: true,
            cuisine: true,
            rating: true,
          },
        },
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });
  }

  static async cancelOrder(
    user: AuthenticatedUser,
    orderRef: string,
    reason?: string
  ) {
    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: orderRef }, { orderNumber: orderRef }],
      },
    });

    if (!order) {
      throw new AppError("NOT_FOUND", `Order "${orderRef}" not found.`, 404);
    }
    if (order.userId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to cancel this order.",
        403
      );
    }

    await advanceOrderIfDue(order.id);
    const fresh = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });

    if (!canCancelOrder(fresh.status)) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        `Order in status "${fresh.status}" can no longer be cancelled. Orders can only be cancelled while PLACED or ACCEPTED.`,
        409,
        { currentStatus: fresh.status }
      );
    }

    const now = new Date();
    const note = reason?.trim() || "Cancelled by user.";

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: {
          id: fresh.id,
          userId: user.id,
          status: { in: ["PLACED", "ACCEPTED"] },
        },
        data: {
          status: "CANCELLED",
          cancelledReason: note,
          cancelledAt: now,
          nextTransitionAt: null,
        },
      });
      if (res.count !== 1) {
        throw new AppError(
          "INVALID_STATE_TRANSITION",
          "Order status changed before cancellation completed.",
          409
        );
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: fresh.id,
          fromStatus: fresh.status,
          toStatus: "CANCELLED",
          note,
          actor: user.id,
        },
      });

      return await tx.order.findUniqueOrThrow({
        where: { id: fresh.id },
        include: {
          restaurant: {
            select: {
              id: true,
              name: true,
              city: true,
              cuisine: true,
              rating: true,
            },
          },
          items: true,
          statusHistory: { orderBy: { createdAt: "asc" } },
        },
      });
    });

    return updated;
  }

  /**
   * Bonus: Re-add items from a previous order to cart (re-running full safety validation).
   */
  static async repeatOrder(user: AuthenticatedUser, orderRef: string) {
    const order = await this.getOrderById(user, orderRef);
    await CartService.clearCart(user.id);
    let cartView = await CartService.getCartView(user);
    for (const item of order.items) {
      if (!item.dishId) continue;
      cartView = await CartService.addItem(user, {
        dishId: item.dishId,
        quantity: item.quantity,
        replaceCartIfDifferentRestaurant: true,
      });
    }
    return cartView;
  }
}
