import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import {
  calculateDeliveryEta,
  calculateOrderPricing,
  getHighValueApprovalThreshold,
} from "@/modules/delivery/eta";
import {
  SafetyService,
  type SafetyViolation,
} from "@/modules/safety/safety.service";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { DishService } from "@/modules/dishes/dish.service";

export interface CartView {
  cartId: string;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    isOpen: boolean;
    openHours: string;
    hasInjectionSignal: boolean;
  } | null;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    quantity: number;
    unitPrice: number;
    addedPrice: number;
    priceChanged: boolean;
    lineTotal: number;
    prepMinutes: number;
    isAvailable: boolean;
    rating: number;
  }>;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxAmount: number;
  totalAmount: number;
  taxRate: number;
  freeDeliveryApplied: boolean;
  distanceKm: number;
  etaMinutes: number;
  prepMinutes: number;
  travelMinutes: number;
  requiresHighValueApproval: boolean;
  highValueThreshold: number;
  budgetLimit: number;
  withinBudget: boolean;
  safetyWarnings: SafetyViolation[];
}

export class CartService {
  static async ensureCart(userId: string) {
    return await prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  static async getCartView(
    user: AuthenticatedUser,
    options?: { addressId?: string | null; budgetOverride?: number | null }
  ): Promise<CartView> {
    await this.ensureCart(user.id);

    const cart = await prisma.cart.findUniqueOrThrow({
      where: { userId: user.id },
      include: {
        restaurant: true,
        items: {
          include: {
            dish: {
              include: { restaurant: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    const address = options?.addressId
      ? await prisma.address.findFirst({
          where: { id: options.addressId, userId: user.id },
        })
      : user.defaultAddress;

    const effectiveBudget =
      options?.budgetOverride !== undefined && options?.budgetOverride !== null
        ? options.budgetOverride
        : user.preference.defaultBudget;

    const threshold = getHighValueApprovalThreshold();

    if (cart.items.length === 0) {
      return {
        cartId: cart.id,
        version: cart.version,
        restaurant: null,
        items: [],
        itemCount: 0,
        subtotal: 0,
        deliveryFee: 0,
        taxAmount: 0,
        totalAmount: 0,
        taxRate: 0.05,
        freeDeliveryApplied: false,
        distanceKm: 0,
        etaMinutes: 0,
        prepMinutes: 0,
        travelMinutes: 0,
        requiresHighValueApproval: false,
        highValueThreshold: threshold,
        budgetLimit: effectiveBudget,
        withinBudget: true,
        safetyWarnings: [],
      };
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

    const items = cart.items.map((item) => {
      const unitPrice = item.dish.price;
      const lineTotal = unitPrice * item.quantity;
      return {
        id: item.id,
        dishId: item.dish.id,
        dishName: item.dish.name,
        vegType: item.dish.vegType,
        jainFriendly: item.dish.jainFriendly,
        spiceLevel: item.dish.spiceLevel,
        allergens: item.dish.allergens,
        quantity: item.quantity,
        unitPrice,
        addedPrice: item.addedPrice,
        priceChanged: item.addedPrice !== unitPrice,
        lineTotal,
        prepMinutes: item.dish.prepMinutes,
        isAvailable: item.dish.isAvailable,
        rating: item.dish.rating,
      };
    });

    const subtotal = items.reduce((acc, i) => acc + i.lineTotal, 0);
    const pricing = calculateOrderPricing(subtotal, eta.distanceKm);

    const safety = SafetyService.validateCart({
      user: user.preference,
      items: cart.items.map((item) => ({
        quantity: item.quantity,
        dish: {
          id: item.dish.id,
          name: item.dish.name,
          vegType: item.dish.vegType,
          jainFriendly: item.dish.jainFriendly,
          allergens: item.dish.allergens,
          allergenDataStatus: item.dish.allergenDataStatus,
          price: item.dish.price,
          isAvailable: item.dish.isAvailable,
          restaurantId: item.dish.restaurantId,
          restaurantIsOpen: item.dish.restaurant.isOpen,
          restaurantName: item.dish.restaurant.name,
        },
      })),
      totalAmount: pricing.totalAmount,
      effectiveBudget,
      enforceBudget: true,
      enforceHighValueApproval: false,
    });

    return {
      cartId: cart.id,
      version: cart.version,
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        isOpen: restaurant.isOpen,
        openHours: restaurant.openHours,
        hasInjectionSignal: restaurant.hasInjectionSignal,
      },
      items,
      itemCount: items.reduce((acc, i) => acc + i.quantity, 0),
      subtotal: pricing.subtotal,
      deliveryFee: pricing.deliveryFee,
      taxAmount: pricing.taxAmount,
      totalAmount: pricing.totalAmount,
      taxRate: pricing.taxRate,
      freeDeliveryApplied: pricing.freeDeliveryApplied,
      distanceKm: eta.distanceKm,
      etaMinutes: eta.etaMinutes,
      prepMinutes: eta.prepMinutes,
      travelMinutes: eta.travelMinutes,
      requiresHighValueApproval: pricing.totalAmount > threshold,
      highValueThreshold: threshold,
      budgetLimit: effectiveBudget,
      withinBudget: pricing.totalAmount <= effectiveBudget,
      safetyWarnings: safety.violations,
    };
  }

  static async addItem(
    user: AuthenticatedUser,
    input: {
      dishId: string;
      quantity: number;
      replaceCartIfDifferentRestaurant?: boolean;
      budgetOverride?: number;
    }
  ): Promise<CartView> {
    if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Quantity must be an integer between 1 and 50.",
        400
      );
    }

    const dish = await prisma.dish.findUnique({
      where: { id: input.dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new AppError("NOT_FOUND", `Dish "${input.dishId}" not found.`, 404);
    }

    // Rule 9: Backend safety validation before touching the cart
    const dishCheck = SafetyService.validateDish(user.preference, {
      id: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      allergenDataStatus: dish.allergenDataStatus,
      price: dish.price,
      isAvailable: dish.isAvailable,
      restaurantId: dish.restaurantId,
      restaurantIsOpen: dish.restaurant.isOpen,
      restaurantName: dish.restaurant.name,
    });

    if (!dishCheck.safe) {
      const closedOnly = dishCheck.violations.every(
        (v) => v.rule === "RESTAURANT_CLOSED"
      );
      // Suggest up to 3 safe alternatives for better UX/agent recovery
      const altResults = await DishService.searchDishes({
        city: user.preference.city,
        openOnly: true,
        userSafety: user.preference,
        userCoords: {
          lat: user.defaultAddress?.lat,
          lng: user.defaultAddress?.lng,
          city: user.defaultAddress?.city ?? user.preference.city,
        },
        limit: 3,
      });

      throw new AppError(
        closedOnly ? "RESTAURANT_CLOSED" : "SAFETY_VIOLATION",
        dishCheck.violations.map((v) => v.message).join(" "),
        closedOnly ? 409 : 422,
        {
          violations: dishCheck.violations,
          alternatives: altResults.items,
        }
      );
    }

    const cart = await this.ensureCart(user.id);

    await prisma.$transaction(async (tx) => {
      const freshCart = await tx.cart.findUniqueOrThrow({
        where: { id: cart.id },
        include: { items: true },
      });

      if (
        freshCart.restaurantId &&
        freshCart.restaurantId !== dish.restaurantId &&
        freshCart.items.length > 0
      ) {
        if (!input.replaceCartIfDifferentRestaurant) {
          throw new AppError(
            "CONFLICT",
            "Your cart currently contains items from another restaurant. Clear your cart or pass replaceCartIfDifferentRestaurant=true.",
            409,
            {
              currentRestaurantId: freshCart.restaurantId,
              requestedRestaurantId: dish.restaurantId,
            }
          );
        }
        await tx.cartItem.deleteMany({ where: { cartId: freshCart.id } });
      }

      const existingItem = await tx.cartItem.findUnique({
        where: {
          cartId_dishId: { cartId: freshCart.id, dishId: dish.id },
        },
      });

      const nextQty = existingItem
        ? existingItem.quantity + input.quantity
        : input.quantity;
      if (nextQty > 50) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Maximum quantity per dish is 50.",
          400
        );
      }

      if (existingItem) {
        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: nextQty, addedPrice: dish.price },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: freshCart.id,
            dishId: dish.id,
            quantity: input.quantity,
            addedPrice: dish.price,
          },
        });
      }

      // Bump cart version & invalidate pending confirmations (Rule 10)
      await tx.cart.update({
        where: { id: freshCart.id },
        data: {
          restaurantId: dish.restaurantId,
          version: { increment: 1 },
        },
      });

      await tx.orderConfirmation.updateMany({
        where: { userId: user.id, status: "PENDING" },
        data: {
          status: "INVALIDATED",
          invalidatedAt: new Date(),
          invalidationReason: "Cart modified (item added).",
        },
      });
    });

    return await this.getCartView(user, {
      budgetOverride: input.budgetOverride,
    });
  }

  static async updateItemQuantity(
    user: AuthenticatedUser,
    cartItemId: string,
    quantity: number,
    budgetOverride?: number
  ): Promise<CartView> {
    const item = await prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: {
        cart: true,
        dish: { include: { restaurant: true } },
      },
    });

    if (!item || item.cart.userId !== user.id) {
      throw new AppError("NOT_FOUND", "Cart item not found.", 404);
    }

    if (quantity === 0) {
      return await this.removeItem(user, cartItemId);
    }

    // Rule 9: Revalidate dish safety when modifying quantity
    const dishCheck = SafetyService.validateDish(user.preference, {
      id: item.dish.id,
      name: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      allergens: item.dish.allergens,
      allergenDataStatus: item.dish.allergenDataStatus,
      price: item.dish.price,
      isAvailable: item.dish.isAvailable,
      restaurantId: item.dish.restaurantId,
      restaurantIsOpen: item.dish.restaurant.isOpen,
      restaurantName: item.dish.restaurant.name,
    });
    if (!dishCheck.safe) {
      throw new AppError(
        "SAFETY_VIOLATION",
        dishCheck.violations.map((v) => v.message).join(" "),
        422,
        { violations: dishCheck.violations }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.cartItem.update({
        where: { id: item.id },
        data: { quantity, addedPrice: item.dish.price },
      });

      await tx.cart.update({
        where: { id: item.cartId },
        data: { version: { increment: 1 } },
      });

      // Rule 10: Invalidate pending confirmations on quantity change
      await tx.orderConfirmation.updateMany({
        where: { userId: user.id, status: "PENDING" },
        data: {
          status: "INVALIDATED",
          invalidatedAt: new Date(),
          invalidationReason: "Cart modified (quantity updated).",
        },
      });
    });

    return await this.getCartView(user, { budgetOverride });
  }

  static async removeItem(
    user: AuthenticatedUser,
    cartItemId: string
  ): Promise<CartView> {
    const item = await prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true },
    });

    if (!item || item.cart.userId !== user.id) {
      throw new AppError("NOT_FOUND", "Cart item not found.", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.cartItem.delete({ where: { id: item.id } });
      const remaining = await tx.cartItem.count({
        where: { cartId: item.cartId },
      });

      await tx.cart.update({
        where: { id: item.cartId },
        data: {
          version: { increment: 1 },
          ...(remaining === 0 ? { restaurantId: null } : {}),
        },
      });

      await tx.orderConfirmation.updateMany({
        where: { userId: user.id, status: "PENDING" },
        data: {
          status: "INVALIDATED",
          invalidatedAt: new Date(),
          invalidationReason: "Cart modified (item removed).",
        },
      });
    });

    return await this.getCartView(user);
  }

  static async clearCart(userId: string) {
    const cart = await this.ensureCart(userId);
    await prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null, version: { increment: 1 } },
      });
      await tx.orderConfirmation.updateMany({
        where: { userId, status: "PENDING" },
        data: {
          status: "INVALIDATED",
          invalidatedAt: new Date(),
          invalidationReason: "Cart cleared.",
        },
      });
    });
  }
}
