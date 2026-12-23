import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { GenieAgentService } from "@/modules/agent/genie.service";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const conversations = await GenieAgentService.listConversations(user.id);
    return NextResponse.json({ conversations });
  } catch (err) {
    return handleRouteError(err, "GET /api/agent/conversations");
  }
}
