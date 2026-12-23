import { NextResponse } from "next/server";
import { getOptionalAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { RestaurantService } from "@/modules/restaurants/restaurant.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getOptionalAuth(request);
    const { id } = await context.params;
    const restaurant = await RestaurantService.getRestaurantById(id, {
      lat: user?.defaultAddress?.lat ?? null,
      lng: user?.defaultAddress?.lng ?? null,
      city: user?.defaultAddress?.city ?? user?.preference.city,
    });
    return NextResponse.json({ restaurant });
  } catch (err) {
    return handleRouteError(err, "GET /api/restaurants/[id]");
  }
}
