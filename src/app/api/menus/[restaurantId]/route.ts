import { NextResponse } from "next/server";
import { getOptionalAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { RestaurantService } from "@/modules/restaurants/restaurant.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ restaurantId: string }> }
) {
  try {
    const user = await getOptionalAuth(request);
    const { restaurantId } = await context.params;
    const menu = await RestaurantService.getMenu({
      restaurantId,
      userSafety: user?.preference,
      userCoords: {
        lat: user?.defaultAddress?.lat ?? null,
        lng: user?.defaultAddress?.lng ?? null,
        city: user?.defaultAddress?.city ?? user?.preference.city,
      },
    });
    return NextResponse.json(menu);
  } catch (err) {
    return handleRouteError(err, "GET /api/menus/[restaurantId]");
  }
}
