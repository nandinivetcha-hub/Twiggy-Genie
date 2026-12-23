import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { CartService } from "@/modules/cart/cart.service";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const cart = await CartService.getCartView(user);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err, "GET /api/cart");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth(request);
    await CartService.clearCart(user.id);
    const cart = await CartService.getCartView(user);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err, "DELETE /api/cart");
  }
}
