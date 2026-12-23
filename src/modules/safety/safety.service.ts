import crypto from "crypto";
import type { AllergenDataStatus, DietPreference, DishVegType } from "@prisma/client";
import { normalizeAllergen, normalizeAllergens } from "./allergens";
import { getHighValueApprovalThreshold } from "@/modules/delivery/eta";

export interface SafetyUserProfile {
  diet: DietPreference;
  allergens: string[];
  defaultBudget: number;
}

export interface SafetyDishInput {
  id: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  allergens: string[];
  allergenDataStatus?: AllergenDataStatus;
  price: number;
  isAvailable?: boolean;
  restaurantId: string;
  restaurantIsOpen?: boolean;
  restaurantName?: string;
}

export interface SafetyViolation {
  rule:
    | "DIET_VEG"
    | "DIET_JAIN"
    | "DIET_EGGETARIAN"
    | "ALLERGEN"
    | "ALLERGEN_DATA_MISSING"
    | "RESTAURANT_CLOSED"
    | "DISH_UNAVAILABLE"
    | "BUDGET_EXCEEDED"
    | "HIGH_VALUE_APPROVAL";
  message: string;
  dishId?: string;
  dishName?: string;
  details?: Record<string, unknown>;
}

export interface SafetyCheckResult {
  safe: boolean;
  violations: SafetyViolation[];
  requiresHighValueApproval: boolean;
}

export interface CartSnapshotForHash {
  userId: string;
  restaurantId: string;
  addressId: string | null;
  cartVersion: number;
  diet: DietPreference;
  allergens: string[];
  budgetLimit: number | null;
  totalAmount: number;
  items: Array<{
    dishId: string;
    quantity: number;
    unitPrice: number;
  }>;
}

/**
 * Dedicated deterministic SafetyService.
 * Independent of LLM instructions — enforced on EVERY write, preview, and
 * order placement.
 */
export class SafetyService {
  /**
   * Checks whether a dish's vegType/jainFriendly satisfies the user's diet.
   * Rule 1: VEG — only veg dishes.
   * Rule 2: NONVEG — veg, egg, or nonveg dishes.
   * Rule 3: JAIN — ONLY dishes explicitly marked jainFriendly=true (and veg).
   * Rule 4: EGGETARIAN — veg and egg dishes, never meat/fish (nonveg).
   */
  static checkDiet(
    diet: DietPreference,
    dish: Pick<SafetyDishInput, "id" | "name" | "vegType" | "jainFriendly">
  ): SafetyViolation | null {
    switch (diet) {
      case "veg":
        if (dish.vegType !== "veg") {
          return {
            rule: "DIET_VEG",
            dishId: dish.id,
            dishName: dish.name,
            message: `"${dish.name}" is classified as ${dish.vegType} and cannot be added for a vegetarian profile.`,
            details: { userDiet: diet, dishVegType: dish.vegType },
          };
        }
        return null;

      case "jain":
        if (!dish.jainFriendly || dish.vegType !== "veg") {
          return {
            rule: "DIET_JAIN",
            dishId: dish.id,
            dishName: dish.name,
            message: `"${dish.name}" is not explicitly classified as Jain-friendly and cannot be ordered for a Jain profile.`,
            details: {
              userDiet: diet,
              dishVegType: dish.vegType,
              jainFriendly: dish.jainFriendly,
            },
          };
        }
        return null;

      case "eggetarian":
        if (dish.vegType === "nonveg") {
          return {
            rule: "DIET_EGGETARIAN",
            dishId: dish.id,
            dishName: dish.name,
            message: `"${dish.name}" contains meat/fish (${dish.vegType}) and cannot be ordered for an eggetarian profile.`,
            details: { userDiet: diet, dishVegType: dish.vegType },
          };
        }
        return null;

      case "nonveg":
      default:
        return null;
    }
  }

  /**
   * Rule 5: Allergen enforcement with canonical alias normalization and
   * fail-closed behavior when allergen metadata is missing or ambiguous.
   */
  static checkAllergens(
    userAllergens: string[],
    dish: Pick<
      SafetyDishInput,
      "id" | "name" | "vegType" | "allergens" | "allergenDataStatus"
    >
  ): SafetyViolation | null {
    const normalizedUser = [
      ...new Set(userAllergens.map(normalizeAllergen).filter(Boolean)),
    ];
    if (normalizedUser.length === 0) {
      return null;
    }

    // Fail-closed if allergen status is explicitly MISSING or AMBIGUOUS
    if (
      dish.allergenDataStatus === "MISSING" ||
      dish.allergenDataStatus === "AMBIGUOUS"
    ) {
      return {
        rule: "ALLERGEN_DATA_MISSING",
        dishId: dish.id,
        dishName: dish.name,
        message: `Allergen information for "${dish.name}" is ${dish.allergenDataStatus.toLowerCase()}. Failing closed for your safety (allergens on file: ${normalizedUser.join(", ")}).`,
        details: {
          allergenDataStatus: dish.allergenDataStatus,
          userAllergens: normalizedUser,
        },
      };
    }

    const { normalized: dishNorm, hasAmbiguous } = normalizeAllergens(
      dish.allergens
    );
    if (hasAmbiguous) {
      return {
        rule: "ALLERGEN_DATA_MISSING",
        dishId: dish.id,
        dishName: dish.name,
        message: `Allergen information for "${dish.name}" is ambiguous. Failing closed for your safety.`,
        details: { rawAllergens: dish.allergens, userAllergens: normalizedUser },
      };
    }

    const dishSet = new Set(dishNorm);
    // Defense in depth: egg dishes always carry egg allergen
    if (dish.vegType === "egg") {
      dishSet.add("egg");
    }

    const matched = normalizedUser.filter((a) => dishSet.has(a));
    if (matched.length > 0) {
      return {
        rule: "ALLERGEN",
        dishId: dish.id,
        dishName: dish.name,
        message: `"${dish.name}" contains restricted allergen(s): ${matched.join(", ")}.`,
        details: {
          matchedAllergens: matched,
          dishAllergens: [...dishSet],
          userAllergens: normalizedUser,
        },
      };
    }

    return null;
  }

  /**
   * Rule 1-5 + open restaurant + dish availability check for a single dish.
   */
  static validateDish(
    user: SafetyUserProfile,
    dish: SafetyDishInput
  ): SafetyCheckResult {
    const violations: SafetyViolation[] = [];

    if (dish.restaurantIsOpen === false) {
      violations.push({
        rule: "RESTAURANT_CLOSED",
        dishId: dish.id,
        dishName: dish.name,
        message: `${dish.restaurantName ?? "This restaurant"} is currently closed and cannot accept orders.`,
        details: { restaurantId: dish.restaurantId },
      });
    }

    if (dish.isAvailable === false) {
      violations.push({
        rule: "DISH_UNAVAILABLE",
        dishId: dish.id,
        dishName: dish.name,
        message: `"${dish.name}" is currently unavailable.`,
      });
    }

    const dietViolation = this.checkDiet(user.diet, dish);
    if (dietViolation) violations.push(dietViolation);

    const allergenViolation = this.checkAllergens(user.allergens, dish);
    if (allergenViolation) violations.push(allergenViolation);

    return {
      safe: violations.length === 0,
      violations,
      requiresHighValueApproval: false,
    };
  }

  /**
   * Full cart/order revalidation (Rules 1-7 & 9).
   */
  static validateCart(params: {
    user: SafetyUserProfile;
    items: Array<{ dish: SafetyDishInput; quantity: number }>;
    totalAmount: number;
    effectiveBudget?: number | null;
    highValueApproved?: boolean;
    enforceBudget?: boolean;
    enforceHighValueApproval?: boolean;
  }): SafetyCheckResult {
    const violations: SafetyViolation[] = [];
    const seen = new Set<string>();

    for (const entry of params.items) {
      const check = this.validateDish(params.user, entry.dish);
      for (const v of check.violations) {
        const key = `${v.rule}:${v.dishId ?? ""}`;
        if (!seen.has(key)) {
          seen.add(key);
          violations.push(v);
        }
      }
    }

    const budgetLimit =
      params.effectiveBudget !== undefined
        ? params.effectiveBudget
        : params.user.defaultBudget;

    if (
      params.enforceBudget !== false &&
      typeof budgetLimit === "number" &&
      budgetLimit > 0 &&
      params.totalAmount > budgetLimit
    ) {
      violations.push({
        rule: "BUDGET_EXCEEDED",
        message: `Order total (₹${params.totalAmount}, including taxes & delivery) exceeds your budget limit of ₹${budgetLimit}.`,
        details: {
          totalAmount: params.totalAmount,
          budgetLimit,
          overBy: params.totalAmount - budgetLimit,
        },
      });
    }

    const threshold = getHighValueApprovalThreshold();
    const requiresHighValueApproval = params.totalAmount > threshold;

    if (
      params.enforceHighValueApproval &&
      requiresHighValueApproval &&
      !params.highValueApproved
    ) {
      violations.push({
        rule: "HIGH_VALUE_APPROVAL",
        message: `Order total (₹${params.totalAmount}) exceeds ₹${threshold}. Explicit additional high-value approval is required before placing this order.`,
        details: {
          totalAmount: params.totalAmount,
          threshold,
        },
      });
    }

    return {
      safe: violations.length === 0,
      violations,
      requiresHighValueApproval,
    };
  }

  /**
   * Computes a deterministic SHA-256 snapshot hash bound to user, restaurant,
   * address, cart version, items/quantities/prices, diet, allergens, budget,
   * and final total. Any mutation invalidates prior confirmations (Rule 10).
   */
  static computeCartSnapshotHash(snapshot: CartSnapshotForHash): string {
    const canonical = {
      userId: snapshot.userId,
      restaurantId: snapshot.restaurantId,
      addressId: snapshot.addressId ?? null,
      cartVersion: snapshot.cartVersion,
      diet: snapshot.diet,
      allergens: [...new Set(snapshot.allergens.map(normalizeAllergen))]
        .filter(Boolean)
        .sort(),
      budgetLimit: snapshot.budgetLimit ?? null,
      totalAmount: Math.round(snapshot.totalAmount),
      items: [...snapshot.items]
        .map((i) => ({
          dishId: i.dishId,
          quantity: i.quantity,
          unitPrice: Math.round(i.unitPrice),
        }))
        .sort((a, b) => a.dishId.localeCompare(b.dishId)),
    };
    return crypto
      .createHash("sha256")
      .update(JSON.stringify(canonical))
      .digest("hex");
  }

  static isDishSafeFast(
    user: Pick<SafetyUserProfile, "diet" | "allergens">,
    dish: Pick<
      SafetyDishInput,
      "id" | "name" | "vegType" | "jainFriendly" | "allergens" | "allergenDataStatus"
    >
  ): boolean {
    if (this.checkDiet(user.diet, dish)) return false;
    if (this.checkAllergens(user.allergens, dish)) return false;
    return true;
  }
}
