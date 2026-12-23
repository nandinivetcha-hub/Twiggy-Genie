import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { ChatRequestSchema } from "@/lib/validation/schemas";
import { GenieAgentService } from "@/modules/agent/genie.service";

export const dynamic = "force-dynamic";

/**
 * Streaming SSE endpoint for Genie AI Agent chat.
 * Emits real tool_call events, streamed text token chunks, structured cards
 * (restaurants, dishes, cart, preview, order), and final completion event.
 */
export async function POST(request: Request) {
  let user;
  let body;
  try {
    user = await requireAuth(request);
    body = await parseJsonBody(request, ChatRequestSchema);
  } catch (err) {
    return handleRouteError(err, "POST /api/agent/chat");
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      try {
        send("status", { state: "thinking", message: "Checking your profile & live catalog..." });

        const turn = await GenieAgentService.handleTurn({
          user,
          message: body.message,
          conversationId: body.conversationId,
          highValueApproved: body.highValueApproved,
        });

        // Emit real executed tool calls trace
        for (const trace of turn.toolTrace) {
          send("tool_trace", trace);
        }

        // Stream assistant message smoothly in chunks
        const words = turn.message.split(/(\s+)/);
        const chunkSize = 4;
        for (let i = 0; i < words.length; i += chunkSize) {
          const delta = words.slice(i, i + chunkSize).join("");
          send("token", { delta });
          if (words.length > 16) {
            await new Promise((r) => setTimeout(r, 12));
          }
        }

        send("done", turn);
      } catch (err) {
        send("error", {
          message: err instanceof Error ? err.message : "Agent execution error.",
        });
      } finally {
        controller.close();
      }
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
