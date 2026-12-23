import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { AddCartItemSchema } from "@/lib/validation/schemas";
import { CartService } from "@/modules/cart/cart.service";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await parseJsonBody(request, AddCartItemSchema);
    const cart = await CartService.addItem(user, body);
    return NextResponse.json({ cart }, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "POST /api/cart/items");
  }
}
