import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireAuthFromToken } from "@/lib/auth/session";
import { extractBearerToken } from "@/lib/auth/jwt";
import { createTwiggyMcpServer } from "@/modules/mcp/server";
import { isAppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Accept, Mcp-Session-Id, Last-Event-ID, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonError(status: number, code: string, message: string): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32001, message, data: { code } },
      id: null,
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
      },
    }
  );
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const token = extractBearerToken(request.headers.get("authorization"));
  let user;
  try {
    user = await requireAuthFromToken(token);
  } catch (err) {
    const message = isAppError(err)
      ? err.message
      : "Authentication required. Provide Authorization: Bearer <token>.";
    return jsonError(401, "UNAUTHORIZED", message);
  }

  // Stateless Streamable HTTP transport works reliably across Next.js App
  // Router, serverless deployments, MCP Inspector, and automated HTTP clients.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  const server = createTwiggyMcpServer(user);
  await server.connect(transport);

  try {
    const response = await transport.handleRequest(request);
    return withCors(response);
  } catch (err) {
    logger.error("MCP request error", {
      userId: user.id,
      method: request.method,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonError(
      500,
      "MCP_INTERNAL_ERROR",
      err instanceof Error ? err.message : "MCP transport error"
    );
  } finally {
    await server.close().catch(() => {});
  }
}

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

export async function GET(request: Request) {
  const accept = request.headers.get("accept") ?? "";
  // Friendly authenticated metadata when hit directly from a browser/check without SSE
  if (!accept.includes("text/event-stream")) {
    const token = extractBearerToken(request.headers.get("authorization"));
    if (!token) {
      return jsonError(
        401,
        "UNAUTHORIZED",
        "Authentication required. Send Authorization: Bearer <token> to /mcp."
      );
    }
    try {
      const user = await requireAuthFromToken(token);
      return new Response(
        JSON.stringify({
          name: "twiggy-genie-mcp",
          version: "1.0.0",
          transport: "streamable-http",
          stateless: true,
          authenticatedUser: {
            id: user.id,
            diet: user.preference.diet,
            city: user.preference.city,
          },
          tools: [
            "search_restaurants",
            "get_menu",
            "add_to_cart",
            "view_cart",
            "preview_order",
            "place_order",
            "track_order",
            "cancel_order",
          ],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...CORS_HEADERS },
        }
      );
    } catch {
      return jsonError(401, "UNAUTHORIZED", "Invalid or expired bearer token.");
    }
  }
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
