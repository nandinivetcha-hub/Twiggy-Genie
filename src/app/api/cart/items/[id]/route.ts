import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { UpdateCartItemSchema } from "@/lib/validation/schemas";
import { CartService } from "@/modules/cart/cart.service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const body = await parseJsonBody(request, UpdateCartItemSchema);
    const cart = await CartService.updateItemQuantity(
      user,
      id,
      body.quantity,
      body.budgetOverride
    );
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err, "PATCH /api/cart/items/[id]");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const cart = await CartService.removeItem(user, id);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err, "DELETE /api/cart/items/[id]");
  }
}
