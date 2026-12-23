import { NextResponse } from "next/server";
import { getOptionalAuth } from "@/lib/auth/session";
import { parseSearchParams, handleRouteError } from "@/lib/http/route-helper";
import { DishQuerySchema } from "@/lib/validation/schemas";
import { DishService } from "@/modules/dishes/dish.service";

export async function GET(request: Request) {
  try {
    const user = await getOptionalAuth(request);
    const params = parseSearchParams(request, DishQuerySchema);
    const excludeAllergens = params.excludeAllergens
      ? params.excludeAllergens.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;

    const result = await DishService.searchDishes({
      restaurantId: params.restaurantId,
      city: params.city,
      query: params.query,
      diet: params.diet,
      vegType: params.vegType,
      jainFriendly: params.jainFriendly,
      excludeAllergens,
      minSpice: params.minSpice,
      maxSpice: params.maxSpice,
      minPrice: params.minPrice,
      maxPrice: params.maxPrice,
      openOnly: params.openOnly,
      page: params.page,
      limit: params.limit,
      userSafety: params.enforceProfileSafety && user ? user.preference : undefined,
      userCoords: {
        lat: user?.defaultAddress?.lat ?? null,
        lng: user?.defaultAddress?.lng ?? null,
        city: params.city ?? user?.defaultAddress?.city ?? user?.preference.city,
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err, "GET /api/dishes");
  }
}
