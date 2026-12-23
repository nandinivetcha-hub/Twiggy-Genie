import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { normalizeCuisine } from "@/modules/safety/allergens";
import { calculateDeliveryEta } from "@/modules/delivery/eta";
import { SafetyService, type SafetyUserProfile } from "@/modules/safety/safety.service";
import type { DietPreference, Prisma } from "@prisma/client";

export interface RestaurantSearchParams {
  city?: string;
  cuisine?: string;
  query?: string;
  vegOnly?: boolean;
  diet?: DietPreference;
  minPriceBand?: number;
  maxPriceBand?: number;
  maxBudget?: number;
  minRating?: number;
  maxEta?: number;
  openOnly?: boolean;
  page?: number;
  limit?: number;
  userCoords?: { lat?: number | null; lng?: number | null; city?: string | null };
  userSafety?: SafetyUserProfile;
}

export class RestaurantService {
  static async searchRestaurants(params: RestaurantSearchParams) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));

    const where: Prisma.RestaurantWhereInput = {};

    if (params.city && params.city.trim()) {
      where.city = { equals: params.city.trim(), mode: "insensitive" };
    }
    if (params.cuisine && params.cuisine.trim()) {
      const norm = normalizeCuisine(params.cuisine);
      where.OR = [
        { normalizedCuisine: norm },
        { cuisine: { contains: params.cuisine.trim(), mode: "insensitive" } },
      ];
    }
    if (params.query && params.query.trim()) {
      const q = params.query.trim();
      const queryOr: Prisma.RestaurantWhereInput[] = [
        { name: { contains: q, mode: "insensitive" } },
        { cuisine: { contains: q, mode: "insensitive" } },
        {
          dishes: {
            some: {
              name: { contains: q, mode: "insensitive" },
              isAvailable: true,
            },
          },
        },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: queryOr }];
        delete where.OR;
      } else {
        where.OR = queryOr;
      }
    }
    if (params.minPriceBand !== undefined || params.maxPriceBand !== undefined) {
      where.priceBand = {
        ...(params.minPriceBand !== undefined ? { gte: params.minPriceBand } : {}),
        ...(params.maxPriceBand !== undefined ? { lte: params.maxPriceBand } : {}),
      };
    }
    if (params.minRating !== undefined) {
      where.rating = { gte: params.minRating };
    }
    if (params.openOnly) {
      where.isOpen = true;
    }

    const effectiveDiet = params.vegOnly ? "veg" : params.diet;
    if (effectiveDiet === "veg") {
      where.dishes = { some: { vegType: "veg", isAvailable: true } };
    } else if (effectiveDiet === "jain") {
      where.dishes = {
        some: { vegType: "veg", jainFriendly: true, isAvailable: true },
      };
    } else if (effectiveDiet === "eggetarian") {
      where.dishes = {
        some: { vegType: { in: ["veg", "egg"] }, isAvailable: true },
      };
    }

    const candidates = await prisma.restaurant.findMany({
      where,
      include: {
        dishes: {
          where: { isAvailable: true },
          select: {
            id: true,
            name: true,
            vegType: true,
            jainFriendly: true,
            allergens: true,
            allergenDataStatus: true,
            price: true,
            prepMinutes: true,
            spiceLevel: true,
          },
        },
      },
      orderBy: [{ isOpen: "desc" }, { rating: "desc" }, { id: "asc" }],
    });

    const refCity = params.userCoords?.city ?? params.city ?? "Bengaluru";

    const enriched = candidates
      .map((r) => {
        const minPrep =
          r.dishes.length > 0
            ? Math.min(...r.dishes.map((d) => d.prepMinutes))
            : 15;
        const avgPrep =
          r.dishes.length > 0
            ? Math.round(
                r.dishes.reduce((acc, d) => acc + d.prepMinutes, 0) /
                  r.dishes.length
              )
            : 15;
        const eta = calculateDeliveryEta({
          restaurantLat: r.lat,
          restaurantLng: r.lng,
          prepMinutes: minPrep,
          userLat: params.userCoords?.lat,
          userLng: params.userCoords?.lng,
          userCity: refCity,
        });
        const avgEta = calculateDeliveryEta({
          restaurantLat: r.lat,
          restaurantLng: r.lng,
          prepMinutes: avgPrep,
          userLat: params.userCoords?.lat,
          userLng: params.userCoords?.lng,
          userCity: refCity,
        });

        const safeDishes = params.userSafety
          ? r.dishes.filter((d) =>
              SafetyService.isDishSafeFast(params.userSafety!, d)
            )
          : r.dishes;

        const minDishPrice =
          safeDishes.length > 0
            ? Math.min(...safeDishes.map((d) => d.price))
            : r.dishes.length > 0
              ? Math.min(...r.dishes.map((d) => d.price))
              : 0;
        const maxDishPrice =
          safeDishes.length > 0
            ? Math.max(...safeDishes.map((d) => d.price))
            : r.dishes.length > 0
              ? Math.max(...r.dishes.map((d) => d.price))
              : 0;

        const matchingBudgetCount =
          params.maxBudget !== undefined
            ? safeDishes.filter((d) => d.price <= params.maxBudget!).length
            : safeDishes.length;

        return {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          normalizedCuisine: r.normalizedCuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.openHours,
          isOpen: r.isOpen,
          priceBand: r.priceBand,
          hasInjectionSignal: r.hasInjectionSignal,
          distanceKm: eta.distanceKm,
          etaMinutes: eta.etaMinutes,
          avgEtaMinutes: avgEta.etaMinutes,
          prepMinutes: eta.prepMinutes,
          travelMinutes: eta.travelMinutes,
          totalDishes: r.dishes.length,
          safeDishCount: safeDishes.length,
          matchingBudgetCount,
          minDishPrice,
          maxDishPrice,
        };
      })
      .filter((r) => {
        if (params.maxEta !== undefined && r.etaMinutes > params.maxEta) {
          return false;
        }
        if (params.maxBudget !== undefined && r.matchingBudgetCount === 0) {
          return false;
        }
        if (params.userSafety && r.safeDishCount === 0) {
          return false;
        }
        return true;
      });

    // Sort by open status, then closest ETA when maxEta is given, else rating
    enriched.sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
      if (params.maxEta !== undefined) {
        if (a.etaMinutes !== b.etaMinutes) return a.etaMinutes - b.etaMinutes;
      }
      return b.rating - a.rating || a.etaMinutes - b.etaMinutes;
    });

    const total = enriched.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const items = enriched.slice((page - 1) * limit, page * limit);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  static async getRestaurantById(
    restaurantId: string,
    userCoords?: { lat?: number | null; lng?: number | null; city?: string | null }
  ) {
    const r = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: {
        dishes: {
          orderBy: [{ rating: "desc" }, { id: "asc" }],
        },
      },
    });
    if (!r) {
      throw new AppError(
        "NOT_FOUND",
        `Restaurant "${restaurantId}" not found.`,
        404
      );
    }

    const minPrep =
      r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.prepMinutes)) : 15;
    const eta = calculateDeliveryEta({
      restaurantLat: r.lat,
      restaurantLng: r.lng,
      prepMinutes: minPrep,
      userLat: userCoords?.lat,
      userLng: userCoords?.lng,
      userCity: userCoords?.city ?? r.city,
    });

    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      normalizedCuisine: r.normalizedCuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      hasInjectionSignal: r.hasInjectionSignal,
      distanceKm: eta.distanceKm,
      etaMinutes: eta.etaMinutes,
      prepMinutes: eta.prepMinutes,
      travelMinutes: eta.travelMinutes,
      dishCount: r.dishes.length,
    };
  }

  static async getMenu(params: {
    restaurantId: string;
    userSafety?: SafetyUserProfile;
    userCoords?: { lat?: number | null; lng?: number | null; city?: string | null };
    onlySafe?: boolean;
    diet?: DietPreference;
    minSpice?: number;
    maxSpice?: number;
    maxPrice?: number;
    query?: string;
  }) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: params.restaurantId },
      include: {
        dishes: {
          orderBy: [{ rating: "desc" }, { price: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!restaurant) {
      throw new AppError(
        "NOT_FOUND",
        `Restaurant "${params.restaurantId}" not found.`,
        404
      );
    }

    const dishes = restaurant.dishes
      .map((d) => {
        const eta = calculateDeliveryEta({
          restaurantLat: restaurant.lat,
          restaurantLng: restaurant.lng,
          prepMinutes: d.prepMinutes,
          userLat: params.userCoords?.lat,
          userLng: params.userCoords?.lng,
          userCity: params.userCoords?.city ?? restaurant.city,
        });

        const safety = params.userSafety
          ? SafetyService.validateDish(params.userSafety, {
              id: d.id,
              name: d.name,
              vegType: d.vegType,
              jainFriendly: d.jainFriendly,
              allergens: d.allergens,
              allergenDataStatus: d.allergenDataStatus,
              price: d.price,
              isAvailable: d.isAvailable,
              restaurantId: restaurant.id,
              restaurantIsOpen: restaurant.isOpen,
              restaurantName: restaurant.name,
            })
          : null;

        return {
          id: d.id,
          restaurantId: d.restaurantId,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          allergenDataStatus: d.allergenDataStatus,
          price: d.price,
          prepMinutes: d.prepMinutes,
          etaMinutes: eta.etaMinutes,
          distanceKm: eta.distanceKm,
          rating: d.rating,
          isAvailable: d.isAvailable,
          description: d.description,
          safety: safety
            ? {
                safe: safety.safe,
                reasons: safety.violations.map((v) => v.message),
                rules: safety.violations.map((v) => v.rule),
              }
            : null,
        };
      })
      .filter((d) => {
        if (params.onlySafe && d.safety && !d.safety.safe) return false;
        if (params.diet === "veg" && d.vegType !== "veg") return false;
        if (params.diet === "jain" && (!d.jainFriendly || d.vegType !== "veg"))
          return false;
        if (params.diet === "eggetarian" && d.vegType === "nonveg") return false;
        if (params.minSpice !== undefined && d.spiceLevel < params.minSpice)
          return false;
        if (params.maxSpice !== undefined && d.spiceLevel > params.maxSpice)
          return false;
        if (params.maxPrice !== undefined && d.price > params.maxPrice)
          return false;
        if (
          params.query &&
          !d.name.toLowerCase().includes(params.query.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      });

    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
        rating: restaurant.rating,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
        priceBand: restaurant.priceBand,
        hasInjectionSignal: restaurant.hasInjectionSignal,
      },
      dishes,
      totalDishes: dishes.length,
    };
  }
}
