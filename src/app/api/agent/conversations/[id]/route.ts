import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { GenieAgentService } from "@/modules/agent/genie.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const conversation = await GenieAgentService.getConversation(user.id, id);
    return NextResponse.json({ conversation });
  } catch (err) {
    return handleRouteError(err, "GET /api/agent/conversations/[id]");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const res = await GenieAgentService.deleteConversation(user.id, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleRouteError(err, "DELETE /api/agent/conversations/[id]");
  }
}
