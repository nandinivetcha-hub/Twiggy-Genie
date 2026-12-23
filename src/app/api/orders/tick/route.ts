import { NextResponse } from "next/server";
import { tickDeliverySimulator } from "@/modules/delivery/simulator";
import { handleRouteError } from "@/lib/http/route-helper";

/**
 * Serverless-compatible cron hook (Vercel Cron / external scheduler) that
 * advances all due orders through the delivery lifecycle independently of any
 * open browser tab.
 */
async function handleTick(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && cronSecret.length > 0) {
      const auth = request.headers.get("authorization");
      if (auth !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }
    const result = await tickDeliverySimulator();
    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      ...result,
    });
  } catch (err) {
    return handleRouteError(err, "/api/orders/tick");
  }
}

export const GET = handleTick;
export const POST = handleTick;
