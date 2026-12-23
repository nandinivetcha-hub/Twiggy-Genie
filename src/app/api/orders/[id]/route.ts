import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { OrderService } from "@/modules/orders/order.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const order = await OrderService.getOrderById(user, id);
    return NextResponse.json({ order });
  } catch (err) {
    return handleRouteError(err, "GET /api/orders/[id]");
  }
}
