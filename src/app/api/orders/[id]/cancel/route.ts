import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { CancelOrderSchema } from "@/lib/validation/schemas";
import { OrderService } from "@/modules/orders/order.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const body = await parseJsonBody(request, CancelOrderSchema).catch(() => ({
      reason: undefined,
    }));
    const order = await OrderService.cancelOrder(user, id, body.reason);
    return NextResponse.json({ order });
  } catch (err) {
    return handleRouteError(err, "POST /api/orders/[id]/cancel");
  }
}
