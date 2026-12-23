import { NextResponse } from "next/server";
import { getOptionalAuth } from "@/lib/auth/session";
import { parseSearchParams, handleRouteError } from "@/lib/http/route-helper";
import { RestaurantQuerySchema } from "@/lib/validation/schemas";
import { RestaurantService } from "@/modules/restaurants/restaurant.service";

export async function GET(request: Request) {
  try {
    const user = await getOptionalAuth(request);
    const params = parseSearchParams(request, RestaurantQuerySchema);
    const result = await RestaurantService.searchRestaurants({
      ...params,
      city: params.city ?? user?.preference.city,
      userCoords: {
        lat: user?.defaultAddress?.lat ?? null,
        lng: user?.defaultAddress?.lng ?? null,
        city: params.city ?? user?.defaultAddress?.city ?? user?.preference.city,
      },
      userSafety: user?.preference,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err, "GET /api/restaurants");
  }
}
