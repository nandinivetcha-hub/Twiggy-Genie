import { NextResponse } from "next/server";
import { getOptionalAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { RestaurantService } from "@/modules/restaurants/restaurant.service";
import type { DietPreference } from "@prisma/client";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getOptionalAuth(request);
    const { id } = await context.params;
    const url = new URL(request.url);
    const onlySafe = url.searchParams.get("onlySafe") === "true";
    const diet = (url.searchParams.get("diet") || undefined) as
      | DietPreference
      | undefined;
    const minSpiceRaw = url.searchParams.get("minSpice");
    const maxSpiceRaw = url.searchParams.get("maxSpice");
    const maxPriceRaw = url.searchParams.get("maxPrice");
    const query = url.searchParams.get("query") || undefined;

    const menu = await RestaurantService.getMenu({
      restaurantId: id,
      userSafety: user?.preference,
      userCoords: {
        lat: user?.defaultAddress?.lat ?? null,
        lng: user?.defaultAddress?.lng ?? null,
        city: user?.defaultAddress?.city ?? user?.preference.city,
      },
      onlySafe,
      diet,
      minSpice: minSpiceRaw !== null ? Number(minSpiceRaw) : undefined,
      maxSpice: maxSpiceRaw !== null ? Number(maxSpiceRaw) : undefined,
      maxPrice: maxPriceRaw !== null ? Number(maxPriceRaw) : undefined,
      query,
    });
    return NextResponse.json(menu);
  } catch (err) {
    return handleRouteError(err, "GET /api/restaurants/[id]/menu");
  }
}
