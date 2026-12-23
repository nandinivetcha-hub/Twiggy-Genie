import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { PlaceOrderSchema } from "@/lib/validation/schemas";
import { OrderService } from "@/modules/orders/order.service";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const orders = await OrderService.listOrders(user);
    return NextResponse.json({ orders });
  } catch (err) {
    return handleRouteError(err, "GET /api/orders");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await parseJsonBody(request, PlaceOrderSchema);
    const order = await OrderService.placeOrder(user, body);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "POST /api/orders");
  }
}
