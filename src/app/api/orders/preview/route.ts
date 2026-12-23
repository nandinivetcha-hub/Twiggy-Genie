import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { PreviewOrderSchema } from "@/lib/validation/schemas";
import { OrderService } from "@/modules/orders/order.service";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await parseJsonBody(request, PreviewOrderSchema).catch(() => ({}));
    const preview = await OrderService.previewOrder(user, body);
    return NextResponse.json(preview);
  } catch (err) {
    return handleRouteError(err, "POST /api/orders/preview");
  }
}
