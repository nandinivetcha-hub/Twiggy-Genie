import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { OrderService } from "@/modules/orders/order.service";

export const dynamic = "force-dynamic";

/**
 * Bonus SSE endpoint for real-time order delivery tracking.
 * Streams JSON status snapshots whenever order status advances, and closes
 * once DELIVERED or CANCELLED.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let user;
  let initialOrder;
  try {
    user = await requireAuth(request);
    const { id } = await context.params;
    initialOrder = await OrderService.getOrderById(user, id);
  } catch (err) {
    return handleRouteError(err, "GET /api/orders/[id]/stream");
  }

  const encoder = new TextEncoder();
  const orderId = initialOrder.id;
  const authUser = user;

  const stream = new ReadableStream({
    async start(controller) {
      let lastStatus = "";
      let closed = false;

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      sendEvent("order_update", initialOrder);
      lastStatus = `${initialOrder.status}:${initialOrder.statusHistory.length}`;

      if (
        initialOrder.status === "DELIVERED" ||
        initialOrder.status === "CANCELLED"
      ) {
        sendEvent("done", { status: initialOrder.status });
        closed = true;
        controller.close();
        return;
      }

      const interval = setInterval(async () => {
        if (closed || request.signal.aborted) {
          clearInterval(interval);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
          return;
        }
        try {
          const fresh = await OrderService.getOrderById(authUser, orderId);
          const key = `${fresh.status}:${fresh.statusHistory.length}`;
          if (key !== lastStatus) {
            lastStatus = key;
            sendEvent("order_update", fresh);
          }
          if (fresh.status === "DELIVERED" || fresh.status === "CANCELLED") {
            sendEvent("done", { status: fresh.status });
            clearInterval(interval);
            closed = true;
            controller.close();
          }
        } catch {
          clearInterval(interval);
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      }, 3000);

      request.signal.addEventListener("abort", () => {
        clearInterval(interval);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
