import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { OrderService } from "@/modules/orders/order.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const cart = await OrderService.repeatOrder(user, id);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleRouteError(err, "POST /api/orders/[id]/repeat");
  }
}
