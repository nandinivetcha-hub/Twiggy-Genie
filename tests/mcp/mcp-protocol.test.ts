import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { prisma } from "@/lib/db/prisma";
import { POST as evalTokenRoute } from "@/app/api/eval/token/route";
import { POST as mcpPost, GET as mcpGet } from "@/app/mcp/route";
import { requireAuthFromToken } from "@/lib/auth/session";

/**
 * Custom fetch shim routing http://twiggy.local/mcp directly into the real
 * Next.js /mcp route handler — exercises the exact official MCP Client +
 * StreamableHTTPClientTransport + WebStandardStreamableHTTPServerTransport wire protocol.
 */
function createRouteFetch(token?: string): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const req = new Request(url, {
      method: init?.method ?? (input instanceof Request ? input.method : "POST"),
      headers,
      body: init?.body,
    });
    if (req.method === "GET") return await mcpGet(req);
    return await mcpPost(req);
  };
}

describe("MCP Protocol: Authenticated Streamable HTTP (/mcp)", () => {
  let token = "";
  let createdUserId = "";
  let safeDishId = "";

  beforeAll(async () => {
    const res = await evalTokenRoute(
      new Request("http://twiggy.local/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "veg",
          allergens: ["peanuts"],
          city: "Bengaluru",
          budget: 1500,
        }),
      })
    );
    const data = await res.json();
    token = data.token;
    const user = await requireAuthFromToken(token);
    createdUserId = user.id;

    const dish = await prisma.dish.findFirstOrThrow({
      where: {
        vegType: "veg",
        NOT: { allergens: { has: "peanut" } },
        price: { lte: 350 },
        restaurant: { isOpen: true, city: "Bengaluru" },
      },
    });
    safeDishId = dish.id;
  });

  afterAll(async () => {
    if (createdUserId) {
      await prisma.user.deleteMany({ where: { id: createdUserId } });
    }
  });

  it("rejects unauthenticated requests to /mcp with 401", async () => {
    const res = await mcpPost(
      new Request("http://twiggy.local/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("lists all 8 required tools and executes full end-to-end order flow via MCP SDK Client", async () => {
    const client = new Client({
      name: "vitest-mcp-client",
      version: "1.0.0",
    });

    const transport = new StreamableHTTPClientTransport(
      new URL("http://twiggy.local/mcp"),
      {
        fetch: createRouteFetch(token),
      }
    );

    await client.connect(transport);

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);

    const parseToolPayload = (res: Record<string, unknown>) => {
      const arr = ((res.content ?? []) as Array<{ type: string; text?: string }>);
      return JSON.parse(arr[0]?.text ?? "{}");
    };

    // 1. search_restaurants
    const searchRes = await client.callTool({
      name: "search_restaurants",
      arguments: { city: "Bengaluru", openOnly: true, maxEta: 45, limit: 5 },
    });
    expect(searchRes.isError).toBe(false);
    const searchData = parseToolPayload(searchRes);
    expect(searchData.restaurants.length).toBeGreaterThan(0);

    // 2. get_menu on R001
    const menuRes = await client.callTool({
      name: "get_menu",
      arguments: { restaurantId: "R001" },
    });
    expect(menuRes.isError).toBe(false);
    const menuData = parseToolPayload(menuRes);
    expect(menuData.restaurant.id).toBe("R001");
    expect(menuData.dishes.length).toBe(25);

    // 3. add_to_cart rejects nonveg D0002 for veg user
    const blockedRes = await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: "D0002", quantity: 1 },
    });
    expect(blockedRes.isError).toBe(true);

    // 4. add_to_cart safe dish
    const addRes = await client.callTool({
      name: "add_to_cart",
      arguments: { dishId: safeDishId, quantity: 1 },
    });
    expect(addRes.isError).toBe(false);

    // 5. view_cart
    const cartRes = await client.callTool({
      name: "view_cart",
      arguments: {},
    });
    expect(cartRes.isError).toBe(false);
    const cartData = parseToolPayload(cartRes);
    expect(cartData.cart.itemCount).toBe(1);

    // 6. preview_order
    const prevRes = await client.callTool({
      name: "preview_order",
      arguments: {},
    });
    expect(prevRes.isError).toBe(false);
    const prevData = parseToolPayload(prevRes);
    const confirmationId = prevData.preview.confirmationId as string;
    expect(confirmationId).toMatch(/^conf_/);

    // 7. place_order
    const placeRes = await client.callTool({
      name: "place_order",
      arguments: { confirmationId },
    });
    expect(placeRes.isError).toBe(false);
    const placeData = parseToolPayload(placeRes);
    const orderId = placeData.order.id as string;
    expect(placeData.order.status).toBe("PLACED");

    // 8. track_order
    const trackRes = await client.callTool({
      name: "track_order",
      arguments: { orderId },
    });
    expect(trackRes.isError).toBe(false);
    const trackData = parseToolPayload(trackRes);
    expect(trackData.order.id).toBe(orderId);

    // 9. cancel_order
    const cancelRes = await client.callTool({
      name: "cancel_order",
      arguments: { orderId, reason: "MCP protocol test" },
    });
    expect(cancelRes.isError).toBe(false);
    const cancelData = parseToolPayload(cancelRes);
    expect(cancelData.order.status).toBe("CANCELLED");

    await client.close();
  });
});
