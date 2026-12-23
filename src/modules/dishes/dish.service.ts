import { prisma } from "@/lib/db/prisma";
import { normalizeAllergen } from "@/modules/safety/allergens";
import { calculateDeliveryEta } from "@/modules/delivery/eta";
import { SafetyService, type SafetyUserProfile } from "@/modules/safety/safety.service";
import type { DietPreference, DishVegType, Prisma } from "@prisma/client";

export interface DishSearchParams {
  restaurantId?: string;
  city?: string;
  query?: string;
  diet?: DietPreference;
  vegType?: DishVegType;
  jainFriendly?: boolean;
  excludeAllergens?: string[];
  minSpice?: number;
  maxSpice?: number;
  minPrice?: number;
  maxPrice?: number;
  openOnly?: boolean;
  page?: number;
  limit?: number;
  userSafety?: SafetyUserProfile;
  userCoords?: { lat?: number | null; lng?: number | null; city?: string | null };
}

export class DishService {
  static async searchDishes(params: DishSearchParams) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 25));

    const where: Prisma.DishWhereInput = { isAvailable: true };

    if (params.restaurantId) where.restaurantId = params.restaurantId;
    if (params.city || params.openOnly) {
      where.restaurant = {
        ...(params.city
          ? { city: { equals: params.city.trim(), mode: "insensitive" } }
          : {}),
        ...(params.openOnly ? { isOpen: true } : {}),
      };
    }
    if (params.query && params.query.trim()) {
      where.name = { contains: params.query.trim(), mode: "insensitive" };
    }
    if (params.vegType) {
      where.vegType = params.vegType;
    } else if (params.diet === "veg") {
      where.vegType = "veg";
    } else if (params.diet === "jain") {
      where.vegType = "veg";
      where.jainFriendly = true;
    } else if (params.diet === "eggetarian") {
      where.vegType = { in: ["veg", "egg"] };
    }

    if (params.jainFriendly !== undefined) {
      where.jainFriendly = params.jainFriendly;
    }

    if (params.minSpice !== undefined || params.maxSpice !== undefined) {
      where.spiceLevel = {
        ...(params.minSpice !== undefined ? { gte: params.minSpice } : {}),
        ...(params.maxSpice !== undefined ? { lte: params.maxSpice } : {}),
      };
    }

    if (params.minPrice !== undefined || params.maxPrice !== undefined) {
      where.price = {
        ...(params.minPrice !== undefined ? { gte: params.minPrice } : {}),
        ...(params.maxPrice !== undefined ? { lte: params.maxPrice } : {}),
      };
    }

    const candidates = await prisma.dish.findMany({
      where,
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            city: true,
            cuisine: true,
            lat: true,
            lng: true,
            rating: true,
            isOpen: true,
            openHours: true,
            hasInjectionSignal: true,
          },
        },
      },
      orderBy: [{ rating: "desc" }, { price: "asc" }, { id: "asc" }],
    });

    const excludedAllergens = (params.excludeAllergens ?? [])
      .map(normalizeAllergen)
      .filter(Boolean);

    const filtered = candidates
      .filter((d) => {
        if (excludedAllergens.length > 0) {
          if (d.allergenDataStatus !== "COMPLETE") return false;
          const set = new Set(d.allergens.map(normalizeAllergen));
          if (d.vegType === "egg") set.add("egg");
          if (excludedAllergens.some((a) => set.has(a))) return false;
        }
        if (params.userSafety) {
          const check = SafetyService.checkAllergens(
            params.userSafety.allergens,
            d
          );
          if (check) return false;
          const dietCheck = SafetyService.checkDiet(params.userSafety.diet, d);
          if (dietCheck) return false;
        }
        return true;
      })
      .map((d) => {
        const eta = calculateDeliveryEta({
          restaurantLat: d.restaurant.lat,
          restaurantLng: d.restaurant.lng,
          prepMinutes: d.prepMinutes,
          userLat: params.userCoords?.lat,
          userLng: params.userCoords?.lng,
          userCity: params.userCoords?.city ?? d.restaurant.city,
        });
        return {
          id: d.id,
          restaurantId: d.restaurantId,
          restaurantName: d.restaurant.name,
          restaurantCity: d.restaurant.city,
          restaurantCuisine: d.restaurant.cuisine,
          restaurantRating: d.restaurant.rating,
          restaurantIsOpen: d.restaurant.isOpen,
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
        };
      });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const items = filtered.slice((page - 1) * limit, page * limit);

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
}
