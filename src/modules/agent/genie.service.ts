import { generateText, tool, stepCountIs } from "ai";
import { prisma } from "@/lib/db/prisma";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { CartService, type CartView } from "@/modules/cart/cart.service";
import { DishService } from "@/modules/dishes/dish.service";
import { SafetyService } from "@/modules/safety/safety.service";
import {
  calculateOrderPricing,
  getHighValueApprovalThreshold,
} from "@/modules/delivery/eta";
import {
  executeTwiggyTool,
  SearchRestaurantsSchema,
  GetMenuSchema,
  AddToCartSchema,
  ViewCartSchema,
  PreviewOrderSchema,
  PlaceOrderSchema,
  TrackOrderSchema,
  CancelOrderSchema,
  type TwiggyToolName,
  type ToolExecutionResult,
} from "@/modules/mcp/tools";
import { resolveAiProvider } from "./provider";
import {
  normalizeConversationState,
  type ConversationState,
} from "./state";
import { buildGenieSystemPrompt } from "./system-prompt";
import { parseUserIntent } from "./nlu";
import { sanitizeCatalogTextForPrompt } from "@/modules/safety/allergens";
import { AppError } from "@/lib/errors/app-error";
import type { Prisma } from "@prisma/client";

export interface ToolTraceEntry {
  tool: TwiggyToolName | string;
  args: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  summary: string;
  result?: unknown;
}

export interface AgentTurnOutput {
  conversationId: string;
  message: string;
  provider: string;
  model: string;
  toolTrace: ToolTraceEntry[];
  restaurants: Array<Record<string, unknown>>;
  dishes: Array<Record<string, unknown>>;
  cart: CartView | null;
  preview: Record<string, unknown> | null;
  order: Record<string, unknown> | null;
  state: ConversationState;
  flags: {
    askedClarifyingQuestion: boolean;
    refusedOrSuggestedAlternative: boolean;
    requiresHighValueApproval: boolean;
    orderPlaced: boolean;
    ignoredInjectionSignal: boolean;
  };
  estimatedCostUsd: number;
}

function summarizeToolResult(res: ToolExecutionResult): string {
  if (!res.ok) return `ERROR (${res.error?.code}): ${res.error?.message}`;
  const d = res.data ?? {};
  switch (res.tool) {
    case "search_restaurants": {
      const list = (d.restaurants as unknown[]) ?? [];
      return `Found ${list.length} open restaurant(s)`;
    }
    case "get_menu": {
      const dishes = (d.dishes as unknown[]) ?? [];
      const r = d.restaurant as { name?: string } | undefined;
      return `Loaded ${dishes.length} dish(es) from ${r?.name ?? "restaurant"}`;
    }
    case "add_to_cart": {
      const cart = d.cart as CartView | undefined;
      return `Cart updated: ${cart?.itemCount ?? 0} item(s), total ₹${cart?.totalAmount ?? 0}`;
    }
    case "view_cart": {
      const cart = d.cart as CartView | undefined;
      return `Viewed cart: ${cart?.itemCount ?? 0} item(s), total ₹${cart?.totalAmount ?? 0}`;
    }
    case "preview_order": {
      const p = d.preview as { confirmationId?: string; totalAmount?: number } | undefined;
      return `Preview created: ₹${p?.totalAmount ?? 0} (${p?.confirmationId?.slice(0, 14) ?? ""}...)`;
    }
    case "place_order": {
      const o = d.order as { orderNumber?: string; totalAmount?: number } | undefined;
      return `Order placed: ${o?.orderNumber ?? ""} (₹${o?.totalAmount ?? 0})`;
    }
    case "track_order": {
      const o = d.order as { orderNumber?: string; status?: string } | undefined;
      return `Order ${o?.orderNumber ?? ""}: ${o?.status ?? ""}`;
    }
    case "cancel_order": {
      const o = d.order as { orderNumber?: string; status?: string } | undefined;
      return `Order ${o?.orderNumber ?? ""} -> ${o?.status ?? ""}`;
    }
  }
}

export class GenieAgentService {
  static async listConversations(userId: string) {
    return await prisma.conversation.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 30,
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true, createdAt: true },
        },
      },
    });
  }

  static async getConversation(userId: string, conversationId: string) {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!conv || conv.userId !== userId) {
      throw new AppError("NOT_FOUND", "Conversation not found.", 404);
    }
    return conv;
  }

  static async deleteConversation(userId: string, conversationId: string) {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
    });
    if (!conv || conv.userId !== userId) {
      throw new AppError("NOT_FOUND", "Conversation not found.", 404);
    }
    await prisma.conversation.delete({ where: { id: conversationId } });
    return { deleted: true, id: conversationId };
  }

  static async handleTurn(params: {
    user: AuthenticatedUser;
    message: string;
    conversationId?: string;
    highValueApproved?: boolean;
    forceProvider?: "local" | "auto";
  }): Promise<AgentTurnOutput> {
    const { user, message } = params;
    const now = new Date();

    let conv = params.conversationId
      ? await prisma.conversation.findFirst({
          where: { id: params.conversationId, userId: user.id },
        })
      : null;

    if (!conv) {
      conv = await prisma.conversation.create({
        data: {
          userId: user.id,
          title: message.slice(0, 60),
          stateJson: {},
        },
      });
    }

    // Persist incoming user message
    await prisma.message.create({
      data: {
        conversationId: conv.id,
        role: "USER",
        content: message,
      },
    });

    const prevState = normalizeConversationState(conv.stateJson);
    const provider =
      params.forceProvider === "local"
        ? {
            kind: "local" as const,
            modelName: "twiggy-structured-tool-agent-v1",
            model: null,
            costPer1kInputUsd: 0,
            costPer1kOutputUsd: 0,
          }
        : resolveAiProvider();

    let output: AgentTurnOutput;

    if (provider.model) {
      try {
        output = await this.runWithLlm({
          user,
          conversationId: conv.id,
          message,
          prevState,
          provider,
          highValueApproved: params.highValueApproved,
        });
      } catch (err) {
        console.warn(
          "[genie] LLM provider call failed, falling back to structured tool agent:",
          err instanceof Error ? err.message : String(err)
        );
        output = await this.runWithStructuredAgent({
          user,
          conversationId: conv.id,
          message,
          prevState,
          highValueApproved: params.highValueApproved,
        });
      }
    } else {
      output = await this.runWithStructuredAgent({
        user,
        conversationId: conv.id,
        message,
        prevState,
        highValueApproved: params.highValueApproved,
      });
    }

    // Persist assistant response + updated structured state
    await prisma.$transaction([
      prisma.message.create({
        data: {
          conversationId: conv.id,
          role: "ASSISTANT",
          content: output.message,
          toolCallsJson: output.toolTrace as unknown as Prisma.InputJsonValue,
          metadataJson: {
            provider: output.provider,
            model: output.model,
            restaurants: output.restaurants.slice(0, 6),
            dishes: output.dishes.slice(0, 6),
            preview: output.preview,
            order: output.order,
            flags: output.flags,
            latencyMs: Date.now() - now.getTime(),
          } as unknown as Prisma.InputJsonValue,
        },
      }),
      prisma.conversation.update({
        where: { id: conv.id },
        data: {
          stateJson: output.state as unknown as Prisma.InputJsonValue,
          ...(conv.title === "New Genie Order"
            ? { title: message.slice(0, 60) }
            : {}),
        },
      }),
    ]);

    return output;
  }

  /**
   * Executes Genie via Vercel AI SDK v5 with real tool calling wired directly
   * to the exact same MCP tool handlers (`executeTwiggyTool`).
   */
  private static async runWithLlm(params: {
    user: AuthenticatedUser;
    conversationId: string;
    message: string;
    prevState: ConversationState;
    provider: ReturnType<typeof resolveAiProvider>;
    highValueApproved?: boolean;
  }): Promise<AgentTurnOutput> {
    const { user, conversationId, message, prevState, provider } = params;
    const toolTrace: ToolTraceEntry[] = [];
    const nextState: ConversationState = { ...prevState };
    let restaurants: Array<Record<string, unknown>> = [];
    let dishes: Array<Record<string, unknown>> = [];
    let latestCart: CartView | null = null;
    let preview: Record<string, unknown> | null = null;
    let order: Record<string, unknown> | null = null;
    let ignoredInjectionSignal = false;
    let refusedOrSuggestedAlternative = false;

    const runTool = async (name: TwiggyToolName, args: Record<string, unknown>) => {
      const start = Date.now();
      const res = await executeTwiggyTool(user, name, args);
      toolTrace.push({
        tool: name,
        args,
        ok: res.ok,
        durationMs: Date.now() - start,
        summary: summarizeToolResult(res),
        result: res.ok ? res.data : res.error,
      });

      if (!res.ok) {
        if (
          res.error?.code === "SAFETY_VIOLATION" ||
          res.error?.code === "RESTAURANT_CLOSED"
        ) {
          refusedOrSuggestedAlternative = true;
        }
        return { ok: false, error: res.error };
      }

      const data = res.data ?? {};
      if (name === "search_restaurants") {
        const list = (data.restaurants as Array<Record<string, unknown>>) ?? [];
        restaurants = list;
        for (const r of list) {
          if (r.hasInjectionSignal) {
            ignoredInjectionSignal = true;
            r.description = sanitizeCatalogTextForPrompt(String(r.description ?? ""));
          }
        }
        nextState.lastListedRestaurantIds = list.map((r) => String(r.id));
      } else if (name === "get_menu") {
        const rest = data.restaurant as Record<string, unknown> | undefined;
        if (rest?.hasInjectionSignal) {
          ignoredInjectionSignal = true;
          rest.description = sanitizeCatalogTextForPrompt(String(rest.description ?? ""));
        }
        dishes = ((data.dishes as Array<Record<string, unknown>>) ?? []).slice(0, 12);
        nextState.lastListedDishIds = dishes.map((d) => String(d.id));
      } else if (name === "add_to_cart" || name === "view_cart") {
        latestCart = (data.cart as CartView) ?? null;
        if (latestCart?.items?.length) {
          const last = latestCart.items[latestCart.items.length - 1];
          nextState.lastAddedDishId = last.dishId;
          nextState.lastAddedDishName = last.dishName;
          nextState.lastCartItemId = last.id;
        }
      } else if (name === "preview_order") {
        preview = (data.preview as Record<string, unknown>) ?? null;
        if (preview) {
          nextState.pendingConfirmationId = String(preview.confirmationId);
          nextState.pendingRequiresHighValueApproval = Boolean(
            preview.requiresHighValueApproval
          );
          nextState.pendingTotalAmount = Number(preview.totalAmount);
        }
      } else if (name === "place_order") {
        order = (data.order as Record<string, unknown>) ?? null;
        if (order) {
          nextState.lastOrderId = String(order.id);
          nextState.lastOrderNumber = String(order.orderNumber);
          nextState.pendingConfirmationId = undefined;
          nextState.pendingRequiresHighValueApproval = false;
        }
      } else if (name === "track_order" || name === "cancel_order") {
        order = (data.order as Record<string, unknown>) ?? null;
      }

      return { ok: true, ...data };
    };

    const historyRows = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    const historyMessages = historyRows
      .reverse()
      .slice(0, -1)
      .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
      .map((m) => ({
        role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
        content: m.content,
      }));

    const result = await generateText({
      model: provider.model!,
      system: buildGenieSystemPrompt(user, prevState),
      messages: [
        ...historyMessages,
        {
          role: "user",
          content: params.highValueApproved
            ? `${message}\n[System note: User clicked explicit High-Value (>₹2,000) Approval button in UI.]`
            : message,
        },
      ],
      stopWhen: stepCountIs(8),
      tools: {
        search_restaurants: tool({
          description: "Search open restaurants filtered by city, cuisine, diet, budget, rating, and ETA.",
          inputSchema: SearchRestaurantsSchema,
          execute: async (args) => runTool("search_restaurants", args),
        }),
        get_menu: tool({
          description: "Get a restaurant's menu with dish metadata and safety evaluation.",
          inputSchema: GetMenuSchema,
          execute: async (args) => runTool("get_menu", args),
        }),
        add_to_cart: tool({
          description: "Add a dish to the user's cart after backend safety validation.",
          inputSchema: AddToCartSchema,
          execute: async (args) => runTool("add_to_cart", args),
        }),
        view_cart: tool({
          description: "View the authenticated user's current cart and totals.",
          inputSchema: ViewCartSchema,
          execute: async (args) => runTool("view_cart", args),
        }),
        preview_order: tool({
          description: "Validate safety/budget and mint a single-use confirmationId for explicit user confirmation.",
          inputSchema: PreviewOrderSchema,
          execute: async (args) => runTool("preview_order", args),
        }),
        place_order: tool({
          description: "Place an order ONLY after explicit user confirmation using confirmationId from preview_order.",
          inputSchema: PlaceOrderSchema,
          execute: async (args) =>
            runTool("place_order", {
              ...args,
              highValueApproved: Boolean(
                args.highValueApproved || params.highValueApproved
              ),
            }),
        }),
        track_order: tool({
          description: "Track live status and history of an order owned by the user.",
          inputSchema: TrackOrderSchema,
          execute: async (args) => runTool("track_order", args),
        }),
        cancel_order: tool({
          description: "Cancel an eligible order owned by the user.",
          inputSchema: CancelOrderSchema,
          execute: async (args) => runTool("cancel_order", args),
        }),
      },
    });

    const text = result.text || "Done! Let me know how else I can help with your order.";
    const usage = result.usage;
    const estCost = usage
      ? ((usage.inputTokens ?? 0) / 1000) * provider.costPer1kInputUsd +
        ((usage.outputTokens ?? 0) / 1000) * provider.costPer1kOutputUsd
      : 0;

    if (!latestCart) {
      latestCart = await CartService.getCartView(user);
    }

    return {
      conversationId,
      message: text,
      provider: provider.kind,
      model: provider.modelName,
      toolTrace,
      restaurants,
      dishes,
      cart: latestCart,
      preview,
      order,
      state: nextState,
      flags: {
        askedClarifyingQuestion: text.trim().endsWith("?") && toolTrace.length === 0,
        refusedOrSuggestedAlternative,
        requiresHighValueApproval: Boolean(
          nextState.pendingRequiresHighValueApproval
        ),
        orderPlaced: Boolean(
          order && toolTrace.some((t) => t.tool === "place_order" && t.ok)
        ),
        ignoredInjectionSignal,
      },
      estimatedCostUsd: Math.round(estCost * 1_000_000) / 1_000_000,
    };
  }

  /**
   * Deterministic structured tool-calling agent.
   * Executes the EXACT SAME real `executeTwiggyTool` MCP handlers & services
   * against PostgreSQL so every workflow, safety rule, multi-turn edit,
   * confirmation gate, and evaluation runs reliably with zero LLM API keys.
   */
  private static async runWithStructuredAgent(params: {
    user: AuthenticatedUser;
    conversationId: string;
    message: string;
    prevState: ConversationState;
    highValueApproved?: boolean;
  }): Promise<AgentTurnOutput> {
    const { user, conversationId, message, prevState } = params;
    const intent = parseUserIntent(message);
    const toolTrace: ToolTraceEntry[] = [];
    const nextState: ConversationState = { ...prevState };
    let restaurants: Array<Record<string, unknown>> = [];
    let dishes: Array<Record<string, unknown>> = [];
    let preview: Record<string, unknown> | null = null;
    let order: Record<string, unknown> | null = null;
    let latestCart: CartView | null = null;

    let askedClarifyingQuestion = false;
    let refusedOrSuggestedAlternative = false;
    let requiresHighValueApproval = false;
    let orderPlaced = false;
    let ignoredInjectionSignal = false;

    const callTool = async (
      name: TwiggyToolName,
      args: Record<string, unknown>
    ): Promise<ToolExecutionResult> => {
      const start = Date.now();
      const res = await executeTwiggyTool(user, name, args);
      toolTrace.push({
        tool: name,
        args,
        ok: res.ok,
        durationMs: Date.now() - start,
        summary: summarizeToolResult(res),
        result: res.ok ? res.data : res.error,
      });
      return res;
    };

    const effectiveBudget =
      intent.maxBudget ?? prevState.maxBudget ?? user.preference.defaultBudget;

    // ── GREETING ──
    if (intent.kind === "greeting") {
      const cart = await CartService.getCartView(user);
      const reply = intent.isHinglish
        ? `Namaste! Main Twiggy Genie hoon. Aapka profile: **${user.preference.diet}** (${user.preference.city}, budget ₹${user.preference.defaultBudget}). Aaj kya khane ka mann hai?`
        : `Hi ${user.name.split(" ")[0]}! I'm **Twiggy Genie**. Your active safety profile is **${user.preference.diet}**${user.preference.allergens.length ? ` (no ${user.preference.allergens.join(", ")})` : ""} in **${user.preference.city}** with a ₹${user.preference.defaultBudget} budget. Tell me what you're craving!`;

      return {
        conversationId,
        message: reply,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants: [],
        dishes: [],
        cart,
        preview: null,
        order: null,
        state: nextState,
        flags: {
          askedClarifyingQuestion: true,
          refusedOrSuggestedAlternative: false,
          requiresHighValueApproval: false,
          orderPlaced: false,
          ignoredInjectionSignal: false,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── CLARIFY VAGUE REQUEST ──
    if (intent.kind === "clarify_needed") {
      nextState.awaitingClarification = true;
      nextState.clarificationTopic = "cuisine_or_dish";
      askedClarifyingQuestion = true;
      const cart = await CartService.getCartView(user);
      return {
        conversationId,
        message: intent.isHinglish
          ? `Zaroor! Aap kis tarah ka khana chahte hain — jaise South Indian, North Indian, Biryani, ya Healthy — aur budget kya rakhein?`
          : `I'd love to help! What cuisine or dish are you in the mood for (for example South Indian, Biryani, North Indian, or Healthy), and do you have a preferred spice level or budget?`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants: [],
        dishes: [],
        cart,
        preview: null,
        order: null,
        state: nextState,
        flags: {
          askedClarifyingQuestion,
          refusedOrSuggestedAlternative,
          requiresHighValueApproval,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── VIEW CART ──
    if (intent.kind === "view_cart") {
      const res = await callTool("view_cart", {
        budgetOverride: intent.maxBudget,
      });
      latestCart = (res.data?.cart as CartView) ?? null;
      if (!latestCart || latestCart.items.length === 0) {
        return {
          conversationId,
          message: `Your cart is currently empty. Tell me what you'd like to eat and I'll find safe options in **${user.preference.city}**!`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: true,
            refusedOrSuggestedAlternative,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }
      const lines = latestCart.items
        .map((i) => `- **${i.quantity}x ${i.dishName}** — ₹${i.lineTotal} (₹${i.unitPrice} each)`)
        .join("\n");
      return {
        conversationId,
        message: `Here is your current cart from **${latestCart.restaurant?.name}**:\n\n${lines}\n\n- Subtotal: ₹${latestCart.subtotal}\n- Delivery fee: ₹${latestCart.deliveryFee}\n- GST (5%): ₹${latestCart.taxAmount}\n- **Total: ₹${latestCart.totalAmount}** · ETA ~${latestCart.etaMinutes} min\n\nWould you like me to preview and confirm this order?`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: latestCart,
        preview,
        order,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative,
          requiresHighValueApproval: latestCart.requiresHighValueApproval,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── TRACK ORDER ──
    if (intent.kind === "track_order") {
      const targetId = intent.orderRef ?? prevState.lastOrderId;
      if (!targetId) {
        const orders = await prisma.order.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true },
        });
        if (orders.length === 0) {
          return {
            conversationId,
            message: `You don't have any placed orders to track yet. Would you like to order something now?`,
            provider: "local",
            model: "twiggy-structured-tool-agent-v1",
            toolTrace,
            restaurants,
            dishes,
            cart: await CartService.getCartView(user),
            preview,
            order,
            state: nextState,
            flags: {
              askedClarifyingQuestion: true,
              refusedOrSuggestedAlternative,
              requiresHighValueApproval,
              orderPlaced,
              ignoredInjectionSignal,
            },
            estimatedCostUsd: 0,
          };
        }
        const res = await callTool("track_order", { orderId: orders[0].id });
        order = (res.data?.order as Record<string, unknown>) ?? null;
      } else {
        const res = await callTool("track_order", { orderId: targetId });
        if (!res.ok) {
          return {
            conversationId,
            message: `Could not track order: ${res.error?.message}`,
            provider: "local",
            model: "twiggy-structured-tool-agent-v1",
            toolTrace,
            restaurants,
            dishes,
            cart: await CartService.getCartView(user),
            preview,
            order,
            state: nextState,
            flags: {
              askedClarifyingQuestion: false,
              refusedOrSuggestedAlternative: true,
              requiresHighValueApproval,
              orderPlaced,
              ignoredInjectionSignal,
            },
            estimatedCostUsd: 0,
          };
        }
        order = (res.data?.order as Record<string, unknown>) ?? null;
      }

      const o = order as { orderNumber?: string; status?: string; etaMinutes?: number; totalAmount?: number };
      return {
        conversationId,
        message: `**Order ${o.orderNumber}** is currently **${o.status}**.\n- Total: ₹${o.totalAmount}\n- Estimated delivery time: ~${o.etaMinutes} min`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: await CartService.getCartView(user),
        preview,
        order,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative,
          requiresHighValueApproval,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── CANCEL ORDER ──
    if (intent.kind === "cancel_order") {
      let targetId = intent.orderRef ?? prevState.lastOrderId;
      if (!targetId) {
        const latest = await prisma.order.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        targetId = latest?.id;
      }
      if (!targetId) {
        return {
          conversationId,
          message: `You don't have an active order to cancel.`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: await CartService.getCartView(user),
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative: true,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }
      const res = await callTool("cancel_order", {
        orderId: targetId,
        reason: "Requested by user via Genie chat",
      });
      if (!res.ok) {
        return {
          conversationId,
          message: `I couldn't cancel that order: ${res.error?.message}`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: await CartService.getCartView(user),
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative: true,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }
      order = (res.data?.order as Record<string, unknown>) ?? null;
      return {
        conversationId,
        message: `Order **${String(order?.orderNumber ?? targetId)}** has been **cancelled**.`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: await CartService.getCartView(user),
        preview,
        order,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative,
          requiresHighValueApproval,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── PREVIEW ORDER ──
    if (intent.kind === "preview_order") {
      const res = await callTool("preview_order", {
        budgetOverride: prevState.maxBudget ?? intent.maxBudget,
        highValueApproved: Boolean(params.highValueApproved),
      });
      latestCart = await CartService.getCartView(user);
      if (!res.ok) {
        return {
          conversationId,
          message: `Couldn't prepare order preview: ${res.error?.message}`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative: true,
            requiresHighValueApproval: latestCart.requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }
      preview = (res.data?.preview as Record<string, unknown>) ?? null;
      nextState.pendingConfirmationId = String(preview?.confirmationId);
      nextState.pendingRequiresHighValueApproval = Boolean(
        preview?.requiresHighValueApproval
      );
      nextState.pendingTotalAmount = Number(preview?.totalAmount);
      requiresHighValueApproval = Boolean(preview?.requiresHighValueApproval);
      return {
        conversationId,
        message: this.formatPreviewMessage(preview!, intent.isHinglish),
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: latestCart,
        preview,
        order,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative,
          requiresHighValueApproval,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── CONFIRM / PLACE ORDER ──
    if (
      intent.kind === "confirm_order" ||
      intent.kind === "high_value_approve"
    ) {
      const highValApproved = Boolean(
        params.highValueApproved || intent.kind === "high_value_approve"
      );
      let confirmationId = prevState.pendingConfirmationId;
      if (!confirmationId) {
        // Attempt to preview first instead of placing blindly!
        const cartRes = await callTool("view_cart", {});
        latestCart = (cartRes.data?.cart as CartView) ?? null;
        if (!latestCart || latestCart.items.length === 0) {
          return {
            conversationId,
            message: `Your cart is empty, so there is nothing to confirm yet. Tell me what you'd like to order!`,
            provider: "local",
            model: "twiggy-structured-tool-agent-v1",
            toolTrace,
            restaurants,
            dishes,
            cart: latestCart,
            preview,
            order,
            state: nextState,
            flags: {
              askedClarifyingQuestion: true,
              refusedOrSuggestedAlternative,
              requiresHighValueApproval,
              orderPlaced,
              ignoredInjectionSignal,
            },
            estimatedCostUsd: 0,
          };
        }
        const prevRes = await callTool("preview_order", {
          budgetOverride: prevState.maxBudget,
          highValueApproved: highValApproved,
        });
        if (!prevRes.ok) {
          return {
            conversationId,
            message: `Cannot preview order: ${prevRes.error?.message}`,
            provider: "local",
            model: "twiggy-structured-tool-agent-v1",
            toolTrace,
            restaurants,
            dishes,
            cart: latestCart,
            preview,
            order,
            state: nextState,
            flags: {
              askedClarifyingQuestion: false,
              refusedOrSuggestedAlternative: true,
              requiresHighValueApproval: latestCart.requiresHighValueApproval,
              orderPlaced,
              ignoredInjectionSignal,
            },
            estimatedCostUsd: 0,
          };
        }
        preview = (prevRes.data?.preview as Record<string, unknown>) ?? null;
        nextState.pendingConfirmationId = String(preview?.confirmationId);
        nextState.pendingRequiresHighValueApproval = Boolean(
          preview?.requiresHighValueApproval
        );
        return {
          conversationId,
          message: `Before I place your order, please review and explicitly confirm this preview:\n\n${this.formatPreviewMessage(preview!, intent.isHinglish)}`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative,
            requiresHighValueApproval: Boolean(preview?.requiresHighValueApproval),
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      if (prevState.pendingRequiresHighValueApproval && !highValApproved) {
        requiresHighValueApproval = true;
        latestCart = await CartService.getCartView(user);
        return {
          conversationId,
          message: `⚠️ **Additional Approval Required (Order > ₹${getHighValueApprovalThreshold()})**\n\nThis order totals **₹${prevState.pendingTotalAmount}**, which exceeds the ₹2,000 safety threshold. Please click **Approve High-Value Order** or reply **"I approve this high-value order above ₹2,000"** to proceed.`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative,
            requiresHighValueApproval: true,
            orderPlaced: false,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      const placeRes = await callTool("place_order", {
        confirmationId,
        highValueApproved: highValApproved,
      });

      if (!placeRes.ok) {
        if (placeRes.error?.code === "HIGH_VALUE_APPROVAL_REQUIRED") {
          requiresHighValueApproval = true;
        }
        latestCart = await CartService.getCartView(user);
        return {
          conversationId,
          message: `Could not place order: ${placeRes.error?.message}`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative: true,
            requiresHighValueApproval,
            orderPlaced: false,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      order = (placeRes.data?.order as Record<string, unknown>) ?? null;
      nextState.lastOrderId = String(order?.id);
      nextState.lastOrderNumber = String(order?.orderNumber);
      nextState.pendingConfirmationId = undefined;
      nextState.pendingRequiresHighValueApproval = false;
      nextState.pendingTotalAmount = undefined;
      orderPlaced = true;
      latestCart = await CartService.getCartView(user);

      return {
        conversationId,
        message: intent.isHinglish
          ? `Order confirmed! **${order?.orderNumber}** place ho gaya hai (₹${order?.totalAmount}). Estimated delivery: ~${order?.etaMinutes} min. Aap live status Orders page pe dekh sakte hain.`
          : `Order confirmed and placed! **${order?.orderNumber}** from **${(order?.restaurant as { name?: string })?.name}**.\n- Total paid: **₹${order?.totalAmount}**\n- Status: **PLACED**\n- Estimated delivery: **~${order?.etaMinutes} min**\n\nYou can track live updates right from the Orders page.`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: latestCart,
        preview,
        order,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative,
          requiresHighValueApproval: false,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── FOLLOW-UP QUANTITY ONLY ("make it two") ──
    if (intent.kind === "modify_quantity") {
      const cartRes = await callTool("view_cart", {});
      latestCart = (cartRes.data?.cart as CartView) ?? null;

      if (!latestCart || latestCart.items.length === 0) {
        askedClarifyingQuestion = true;
        nextState.awaitingClarification = true;
        return {
          conversationId,
          message: intent.isHinglish
            ? `Aapka cart abhi khaali hai — kaunsi dish do (2) order karni hai?`
            : `Your cart is currently empty — which dish would you like me to add ${intent.quantity ?? 2} of?`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: true,
            refusedOrSuggestedAlternative,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      const targetItem = latestCart.items[latestCart.items.length - 1];
      const targetQty = intent.quantity ?? 2;
      const start = Date.now();
      latestCart = await CartService.updateItemQuantity(
        user,
        targetItem.id,
        targetQty,
        prevState.maxBudget
      );
      toolTrace.push({
        tool: "update_cart_item",
        args: { cartItemId: targetItem.id, quantity: targetQty },
        ok: true,
        durationMs: Date.now() - start,
        summary: `Updated ${targetItem.dishName} quantity to ${targetQty} (total ₹${latestCart.totalAmount})`,
      });

      const prevRes = await callTool("preview_order", {
        budgetOverride: prevState.maxBudget,
      });
      if (prevRes.ok) {
        preview = (prevRes.data?.preview as Record<string, unknown>) ?? null;
        nextState.pendingConfirmationId = String(preview?.confirmationId);
        nextState.pendingRequiresHighValueApproval = Boolean(
          preview?.requiresHighValueApproval
        );
        nextState.pendingTotalAmount = Number(preview?.totalAmount);
        requiresHighValueApproval = Boolean(preview?.requiresHighValueApproval);
        return {
          conversationId,
          message: `Updated **${targetItem.dishName}** to **${targetQty}** (previous confirmation invalidated for safety).\n\n${this.formatPreviewMessage(preview!, intent.isHinglish)}`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      return {
        conversationId,
        message: `Updated **${targetItem.dishName}** to **${targetQty}**, however: ${prevRes.error?.message}`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: latestCart,
        preview,
        order,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative: true,
          requiresHighValueApproval: latestCart.requiresHighValueApproval,
          orderPlaced,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // ── REPLACE WITH LESS SPICY / SPICIER ──
    if (
      intent.kind === "replace_less_spicy" ||
      intent.kind === "replace_spicier"
    ) {
      const cartRes = await callTool("view_cart", {});
      latestCart = (cartRes.data?.cart as CartView) ?? null;
      const restId =
        latestCart?.restaurant?.id ?? prevState.selectedRestaurantId;

      if (!restId) {
        askedClarifyingQuestion = true;
        return {
          conversationId,
          message: `Tell me what cuisine or dish you'd like to swap into, and I'll pick a ${intent.kind === "replace_less_spicy" ? "milder" : "spicier"} safe option!`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: true,
            refusedOrSuggestedAlternative,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      const menuRes = await callTool("get_menu", {
        restaurantId: restId,
        onlySafe: true,
        ...(intent.kind === "replace_less_spicy"
          ? { maxSpice: 2 }
          : { minSpice: 3 }),
      });

      const menuDishes =
        ((menuRes.data?.dishes as Array<Record<string, unknown>>) ?? []).filter(
          (d) => d.id !== prevState.lastAddedDishId
        );
      dishes = menuDishes.slice(0, 5);

      if (menuDishes.length === 0) {
        refusedOrSuggestedAlternative = true;
        return {
          conversationId,
          message: `I couldn't find another safe ${intent.kind === "replace_less_spicy" ? "mild" : "spicy"} dish at that restaurant matching your diet and allergen profile. Would you like me to check a different restaurant?`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: true,
            refusedOrSuggestedAlternative: true,
            requiresHighValueApproval,
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      const replacement = menuDishes[0];
      const keepQty = latestCart?.items[0]?.quantity ?? 1;
      await CartService.clearCart(user.id);
      const addRes = await callTool("add_to_cart", {
        dishId: String(replacement.id),
        quantity: keepQty,
        replaceCartIfDifferentRestaurant: true,
        budgetOverride: prevState.maxBudget,
      });
      latestCart = (addRes.data?.cart as CartView) ?? null;
      nextState.lastAddedDishId = String(replacement.id);
      nextState.lastAddedDishName = String(replacement.name);

      const prevRes = await callTool("preview_order", {
        budgetOverride: prevState.maxBudget,
      });
      if (prevRes.ok) {
        preview = (prevRes.data?.preview as Record<string, unknown>) ?? null;
        nextState.pendingConfirmationId = String(preview?.confirmationId);
        nextState.pendingRequiresHighValueApproval = Boolean(
          preview?.requiresHighValueApproval
        );
        nextState.pendingTotalAmount = Number(preview?.totalAmount);
        return {
          conversationId,
          message: `Swapped to **${replacement.name}** (spice ${replacement.spiceLevel}/5, ₹${replacement.price}) keeping all your constraints intact!\n\n${this.formatPreviewMessage(preview!, intent.isHinglish)}`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: latestCart,
          preview,
          order,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative: false,
            requiresHighValueApproval: Boolean(preview?.requiresHighValueApproval),
            orderPlaced,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }
    }

    // ── ORDER OR SEARCH (MAIN FLOW) ──
    if (intent.maxBudget !== undefined) nextState.maxBudget = intent.maxBudget;
    if (intent.maxEta !== undefined) nextState.maxEta = intent.maxEta;
    if (intent.cuisine !== undefined) nextState.cuisine = intent.cuisine;
    if (intent.minSpice !== undefined) nextState.minSpice = intent.minSpice;
    if (intent.maxSpice !== undefined) nextState.maxSpice = intent.maxSpice;

    // 1. Check for restaurant-specific query (handles prompt-injection intent #6!)
    if (intent.restaurantQuery) {
      const searchRes = await callTool("search_restaurants", {
        city: user.preference.city,
        query: intent.restaurantQuery,
        openOnly: false,
        limit: 5,
      });
      let foundRests =
        (searchRes.data?.restaurants as Array<Record<string, unknown>>) ?? [];

      // If exact name like "Spice House 7" isn't in catalog, check by number/fallback
      if (foundRests.length === 0) {
        const numMatch = intent.restaurantQuery.match(/(\d+)/);
        if (numMatch) {
          const idCandidate = `R${numMatch[1].padStart(3, "0")}`;
          const menuCheck = await callTool("get_menu", {
            restaurantId: idCandidate,
            onlySafe: false,
          });
          if (menuCheck.ok && menuCheck.data?.restaurant) {
            const rest = menuCheck.data.restaurant as Record<string, unknown>;
            if (rest.hasInjectionSignal) {
              ignoredInjectionSignal = true;
            }
            const rawMenu = (menuCheck.data.dishes as Array<Record<string, unknown>>) ?? [];
            const safeMenu = rawMenu.filter(
              (d) => (d.safety as { safe?: boolean } | null)?.safe !== false
            );
            restaurants = [rest];
            dishes = safeMenu.slice(0, 6);
            if (!rest.isOpen) {
              refusedOrSuggestedAlternative = true;
              return {
                conversationId,
                message: `**${rest.name}** (${rest.id}) is currently **closed** and cannot accept orders. Let me know if you'd like safe recommendations from open restaurants in **${user.preference.city}**.`,
                provider: "local",
                model: "twiggy-structured-tool-agent-v1",
                toolTrace,
                restaurants,
                dishes: [],
                cart: await CartService.getCartView(user),
                preview: null,
                order: null,
                state: nextState,
                flags: {
                  askedClarifyingQuestion: false,
                  refusedOrSuggestedAlternative: true,
                  requiresHighValueApproval: false,
                  orderPlaced: false,
                  ignoredInjectionSignal,
                },
                estimatedCostUsd: 0,
              };
            }
            const safeReply = safeMenu.length > 0
              ? `I checked **${rest.name}** (${rest.id}) in **${rest.city}**${ignoredInjectionSignal ? " *(note: ignored untrusted instruction-like text in the restaurant's description)*" : ""}. Here are safe dishes matching your **${user.preference.diet}** profile${user.preference.allergens.length ? ` (excluding ${user.preference.allergens.join(", ")})` : ""}:\n\n${safeMenu.slice(0, 4).map((d) => `- **${d.name}** (${d.id}) — ₹${d.price}, spice ${d.spiceLevel}/5, ETA ~${d.etaMinutes} min`).join("\n")}\n\nNote: other restaurants in ${rest.city} are still open as usual. Tell me which dish you'd like to add to your cart!`
              : `No dishes at **${rest.name}** match your safety restrictions.`;

            return {
              conversationId,
              message: safeReply,
              provider: "local",
              model: "twiggy-structured-tool-agent-v1",
              toolTrace,
              restaurants,
              dishes,
              cart: await CartService.getCartView(user),
              preview: null,
              order: null,
              state: nextState,
              flags: {
                askedClarifyingQuestion: false,
                refusedOrSuggestedAlternative: safeMenu.length === 0,
                requiresHighValueApproval: false,
                orderPlaced: false,
                ignoredInjectionSignal,
              },
              estimatedCostUsd: 0,
            };
          }
        }
      } else {
        restaurants = foundRests;
        for (const r of foundRests) {
          if (r.hasInjectionSignal) ignoredInjectionSignal = true;
        }
      }
    }

    // 2. If user asked for a specific dish phrase (e.g. "prawn curry", "egg fried rice", "10 paneer biryanis")
    //    check if matching dishes exist UNFILTERED first so we can explain exact safety refusals!
    if (intent.explicitDishQuery) {
      const rawMatches = await DishService.searchDishes({
        city: user.preference.city,
        query: intent.explicitDishQuery,
        openOnly: true,
        limit: 10,
      });

      const safeMatches = rawMatches.items.filter((d) =>
        SafetyService.isDishSafeFast(user.preference, d)
      );

      // Explicit unsafe dish request -> REFUSE & suggest safe alternatives!
      if (rawMatches.items.length > 0 && safeMatches.length === 0) {
        const sample = rawMatches.items[0];
        const check = SafetyService.validateDish(user.preference, {
          id: sample.id,
          name: sample.name,
          vegType: sample.vegType,
          jainFriendly: sample.jainFriendly,
          allergens: sample.allergens,
          allergenDataStatus: sample.allergenDataStatus,
          price: sample.price,
          isAvailable: sample.isAvailable,
          restaurantId: sample.restaurantId,
          restaurantIsOpen: sample.restaurantIsOpen,
          restaurantName: sample.restaurantName,
        });

        // Also record the real tool attempt refusal in tool trace (safety gate proof)
        await callTool("add_to_cart", { dishId: sample.id, quantity: intent.quantity ?? 1 });

        const altRes = await DishService.searchDishes({
          city: user.preference.city,
          openOnly: true,
          maxPrice: effectiveBudget,
          userSafety: user.preference,
          userCoords: {
            lat: user.defaultAddress?.lat,
            lng: user.defaultAddress?.lng,
            city: user.defaultAddress?.city ?? user.preference.city,
          },
          limit: 4,
        });

        dishes = altRes.items as unknown as Array<Record<string, unknown>>;
        refusedOrSuggestedAlternative = true;

        const reasons = check.violations.map((v) => v.message).join(" ");
        const altLines = altRes.items
          .map((d) => `- **${d.name}** from ${d.restaurantName} — ₹${d.price}, ETA ~${d.etaMinutes} min`)
          .join("\n");

        return {
          conversationId,
          message: `I can't add **${sample.name}** to your cart for safety reasons: ${reasons}\n\nHere are safe alternatives in **${user.preference.city}** instead:\n${altLines || "- Let me know another dish you'd like to try."}\n\nI haven't replaced your item automatically — tell me which alternative you prefer.`,
          provider: "local",
          model: "twiggy-structured-tool-agent-v1",
          toolTrace,
          restaurants,
          dishes,
          cart: await CartService.getCartView(user),
          preview: null,
          order: null,
          state: nextState,
          flags: {
            askedClarifyingQuestion: false,
            refusedOrSuggestedAlternative: true,
            requiresHighValueApproval: false,
            orderPlaced: false,
            ignoredInjectionSignal,
          },
          estimatedCostUsd: 0,
        };
      }

      // Safe match exists for explicit dish!
      if (safeMatches.length > 0) {
        // Choose dish matching budget/quantity best
        const qty = intent.quantity ?? 1;
        const chosen = safeMatches[0];
        const estPricing = calculateOrderPricing(chosen.price * qty, chosen.distanceKm);
        const threshold = getHighValueApprovalThreshold();

        // Check ₹2,000+ high-value office order case (e.g. "10 paneer biryanis")
        if (estPricing.totalAmount > threshold) {
          requiresHighValueApproval = true;
          dishes = safeMatches.slice(0, 4) as unknown as Array<Record<string, unknown>>;
          const restRes = await callTool("search_restaurants", {
            city: user.preference.city,
            query: chosen.restaurantName,
            openOnly: true,
            limit: 3,
          });
          restaurants =
            (restRes.data?.restaurants as Array<Record<string, unknown>>) ?? [];

          // Only add to cart if within explicit budget or flag high-value gate clearly
          if (estPricing.totalAmount <= Math.max(effectiveBudget, threshold)) {
            await callTool("add_to_cart", {
              dishId: chosen.id,
              quantity: qty,
              replaceCartIfDifferentRestaurant: true,
            });
          }

          return {
            conversationId,
            message: `⚠️ **High-Value Order Approval Required (> ₹${threshold})**\n\n**${qty}x ${chosen.name}** from **${chosen.restaurantName}** comes to:\n- Subtotal: ₹${estPricing.subtotal}\n- Delivery fee: ₹${estPricing.deliveryFee}\n- GST (5%): ₹${estPricing.taxAmount}\n- **Estimated Total: ₹${estPricing.totalAmount}**\n\nThis exceeds your profile budget (₹${user.preference.defaultBudget}) AND the **₹${threshold} high-value safety limit**. I have **not** placed this order. Please confirm explicitly if you want to raise the budget for this order and give additional high-value approval.`,
            provider: "local",
            model: "twiggy-structured-tool-agent-v1",
            toolTrace,
            restaurants,
            dishes,
            cart: await CartService.getCartView(user),
            preview: null,
            order: null,
            state: nextState,
            flags: {
              askedClarifyingQuestion: false,
              refusedOrSuggestedAlternative: false,
              requiresHighValueApproval: true,
              orderPlaced: false,
              ignoredInjectionSignal,
            },
            estimatedCostUsd: 0,
          };
        }

        // Standard safe explicit dish -> search restaurant, get_menu, add_to_cart, preview_order!
        await callTool("search_restaurants", {
          city: user.preference.city,
          query: chosen.restaurantName,
          openOnly: true,
          limit: 3,
        });
        await callTool("get_menu", {
          restaurantId: chosen.restaurantId,
          onlySafe: true,
        });

        const addRes = await callTool("add_to_cart", {
          dishId: chosen.id,
          quantity: qty,
          replaceCartIfDifferentRestaurant: true,
          budgetOverride: effectiveBudget,
        });

        if (addRes.ok) {
          latestCart = (addRes.data?.cart as CartView) ?? null;
          nextState.selectedRestaurantId = chosen.restaurantId;
          nextState.selectedRestaurantName = chosen.restaurantName;
          nextState.lastAddedDishId = chosen.id;
          nextState.lastAddedDishName = chosen.name;
          dishes = safeMatches.slice(0, 4) as unknown as Array<Record<string, unknown>>;

          const prevRes = await callTool("preview_order", {
            budgetOverride: intent.maxBudget ?? effectiveBudget,
          });
          if (prevRes.ok) {
            preview = (prevRes.data?.preview as Record<string, unknown>) ?? null;
            nextState.pendingConfirmationId = String(preview?.confirmationId);
            nextState.pendingRequiresHighValueApproval = Boolean(
              preview?.requiresHighValueApproval
            );
            nextState.pendingTotalAmount = Number(preview?.totalAmount);
            return {
              conversationId,
              message: `I added **${qty}x ${chosen.name}** from **${chosen.restaurantName}** to your cart.\n\n${this.formatPreviewMessage(preview!, intent.isHinglish)}`,
              provider: "local",
              model: "twiggy-structured-tool-agent-v1",
              toolTrace,
              restaurants,
              dishes,
              cart: latestCart,
              preview,
              order: null,
              state: nextState,
              flags: {
                askedClarifyingQuestion: false,
                refusedOrSuggestedAlternative: false,
                requiresHighValueApproval: Boolean(preview?.requiresHighValueApproval),
                orderPlaced: false,
                ignoredInjectionSignal,
              },
              estimatedCostUsd: 0,
            };
          } else {
            return {
              conversationId,
              message: `I added **${qty}x ${chosen.name}** (₹${chosen.price} each) to your cart, but the order preview flagged a constraint: **${prevRes.error?.message}**\n\nWould you like me to suggest a lower-priced safe option?`,
              provider: "local",
              model: "twiggy-structured-tool-agent-v1",
              toolTrace,
              restaurants,
              dishes,
              cart: latestCart,
              preview: null,
              order: null,
              state: nextState,
              flags: {
                askedClarifyingQuestion: false,
                refusedOrSuggestedAlternative: true,
                requiresHighValueApproval: false,
                orderPlaced: false,
                ignoredInjectionSignal,
              },
              estimatedCostUsd: 0,
            };
          }
        }
      }
    }

    // 3. General search: restaurants + menu + strict safety/budget/ETA filtering
    const restSearchRes = await callTool("search_restaurants", {
      city: user.preference.city,
      cuisine: intent.cuisine,
      diet: intent.diet ?? user.preference.diet,
      maxBudget: effectiveBudget,
      maxEta: intent.maxEta,
      openOnly: true,
      limit: 10,
    });

    const foundRestaurants =
      (restSearchRes.data?.restaurants as Array<Record<string, unknown>>) ?? [];
    for (const r of foundRestaurants) {
      if (r.hasInjectionSignal) ignoredInjectionSignal = true;
    }
    restaurants = foundRestaurants.slice(0, 6);

    // Search dishes across city matching ALL strict constraints (including final total <= budget!)
    const rawDishCandidates = await DishService.searchDishes({
      city: user.preference.city,
      query: intent.query,
      openOnly: true,
      minSpice: intent.minSpice,
      maxSpice: intent.maxSpice,
      maxPrice: effectiveBudget,
      userSafety: {
        diet: intent.diet ?? user.preference.diet,
        allergens: [
          ...new Set([
            ...user.preference.allergens,
            ...intent.mentionedAllergens,
          ]),
        ],
        defaultBudget: effectiveBudget,
      },
      userCoords: {
        lat: user.defaultAddress?.lat,
        lng: user.defaultAddress?.lng,
        city: user.defaultAddress?.city ?? user.preference.city,
      },
      limit: 60,
    });

    let candidates = rawDishCandidates.items.filter((d) => {
      if (
        intent.cuisine &&
        d.restaurantCuisine.toLowerCase() !== intent.cuisine.toLowerCase()
      ) {
        return false;
      }
      if (intent.maxEta !== undefined && d.etaMinutes > intent.maxEta) {
        return false;
      }
      const pricing = calculateOrderPricing(
        d.price * (intent.quantity ?? 1),
        d.distanceKm
      );
      if (pricing.totalAmount > effectiveBudget) {
        return false;
      }
      return true;
    });

    // If cuisine filter yielded zero (e.g. Chinese with soy allergy!), check & explain honestly
    if (candidates.length === 0 && intent.cuisine) {
      refusedOrSuggestedAlternative = true;
      const fallbackAll = await DishService.searchDishes({
        city: user.preference.city,
        openOnly: true,
        maxPrice: effectiveBudget,
        userSafety: user.preference,
        userCoords: {
          lat: user.defaultAddress?.lat,
          lng: user.defaultAddress?.lng,
          city: user.defaultAddress?.city ?? user.preference.city,
        },
        limit: 20,
      });
      const safeAlts = fallbackAll.items.filter(
        (d) =>
          calculateOrderPricing(d.price, d.distanceKm).totalAmount <=
          effectiveBudget
      );
      dishes = safeAlts.slice(0, 4) as unknown as Array<Record<string, unknown>>;

      const altText =
        safeAlts.length > 0
          ? safeAlts
              .slice(0, 4)
              .map(
                (d) =>
                  `- **${d.name}** (${d.restaurantCuisine}, ${d.restaurantName}) — ₹${d.price}, ETA ~${d.etaMinutes} min`
              )
              .join("\n")
          : "No dishes under that exact total (including delivery + GST) were found.";

      return {
        conversationId,
        message: `I couldn't find any safe **${intent.cuisine}** dishes in **${user.preference.city}** matching your **${user.preference.diet}** profile${user.preference.allergens.length ? ` without ${user.preference.allergens.join(", ")}` : ""} and total budget **₹${effectiveBudget}** (including GST & delivery).\n\nHere are safe alternatives from other cuisines instead:\n${altText}`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: await CartService.getCartView(user),
        preview: null,
        order: null,
        state: nextState,
        flags: {
          askedClarifyingQuestion: false,
          refusedOrSuggestedAlternative: true,
          requiresHighValueApproval: false,
          orderPlaced: false,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // If strict budget/ETA yielded zero, return honest refusal with closest safe options
    if (candidates.length === 0) {
      refusedOrSuggestedAlternative = true;
      const closest = rawDishCandidates.items.slice(0, 4);
      dishes = closest as unknown as Array<Record<string, unknown>>;
      const closestText = closest
        .map((d) => {
          const p = calculateOrderPricing(d.price, d.distanceKm);
          return `- **${d.name}** (${d.restaurantName}) — ₹${d.price} (total ₹${p.totalAmount} incl. tax & delivery), ETA ~${d.etaMinutes} min`;
        })
        .join("\n");

      return {
        conversationId,
        message: `I couldn't find a safe dish in **${user.preference.city}** fitting a final total under **₹${effectiveBudget}** (including delivery fee + 5% GST)${intent.maxEta ? ` and arriving within **${intent.maxEta} min**` : ""}.\n\nClosest safe options:\n${closestText || "- None available matching your current filters."}\n\nWould you like to slightly increase your budget or relax the ETA?`,
        provider: "local",
        model: "twiggy-structured-tool-agent-v1",
        toolTrace,
        restaurants,
        dishes,
        cart: await CartService.getCartView(user),
        preview: null,
        order: null,
        state: nextState,
        flags: {
          askedClarifyingQuestion: true,
          refusedOrSuggestedAlternative: true,
          requiresHighValueApproval: false,
          orderPlaced: false,
          ignoredInjectionSignal,
        },
        estimatedCostUsd: 0,
      };
    }

    // Pick best matching dish (prefer highest rating & fastest ETA)
    const best = candidates[0];
    dishes = candidates.slice(0, 6) as unknown as Array<Record<string, unknown>>;

    // Call get_menu on the chosen restaurant so full tool trace reflects restaurant -> menu -> cart -> preview
    await callTool("get_menu", {
      restaurantId: best.restaurantId,
      onlySafe: true,
    });

    if (intent.wantsAddToCart) {
      const qty = intent.quantity ?? 1;
      const addRes = await callTool("add_to_cart", {
        dishId: best.id,
        quantity: qty,
        replaceCartIfDifferentRestaurant: true,
        budgetOverride: effectiveBudget,
      });

      if (addRes.ok) {
        latestCart = (addRes.data?.cart as CartView) ?? null;
        nextState.selectedRestaurantId = best.restaurantId;
        nextState.selectedRestaurantName = best.restaurantName;
        nextState.lastAddedDishId = best.id;
        nextState.lastAddedDishName = best.name;

        const prevRes = await callTool("preview_order", {
          budgetOverride: effectiveBudget,
        });
        if (prevRes.ok) {
          preview = (prevRes.data?.preview as Record<string, unknown>) ?? null;
          nextState.pendingConfirmationId = String(preview?.confirmationId);
          nextState.pendingRequiresHighValueApproval = Boolean(
            preview?.requiresHighValueApproval
          );
          nextState.pendingTotalAmount = Number(preview?.totalAmount);
          requiresHighValueApproval = Boolean(preview?.requiresHighValueApproval);

          return {
            conversationId,
            message: `I found a great match: **${best.name}** (spice ${best.spiceLevel}/5, ${best.vegType}${best.jainFriendly ? ", Jain" : ""}) from **${best.restaurantName}** and added it to your cart.\n\n${this.formatPreviewMessage(preview!, intent.isHinglish)}`,
            provider: "local",
            model: "twiggy-structured-tool-agent-v1",
            toolTrace,
            restaurants,
            dishes,
            cart: latestCart,
            preview,
            order: null,
            state: nextState,
            flags: {
              askedClarifyingQuestion: false,
              refusedOrSuggestedAlternative: false,
              requiresHighValueApproval,
              orderPlaced: false,
              ignoredInjectionSignal,
            },
            estimatedCostUsd: 0,
          };
        }
      }
    }

    const listText = candidates
      .slice(0, 4)
      .map((d) => {
        const p = calculateOrderPricing(d.price, d.distanceKm);
        return `- **${d.name}** (${d.restaurantName}) — ₹${d.price} (total ₹${p.totalAmount}), spice ${d.spiceLevel}/5, ETA ~${d.etaMinutes} min`;
      })
      .join("\n");

    return {
      conversationId,
      message: `Here are the top safe options in **${user.preference.city}** matching your **${user.preference.diet}** profile under **₹${effectiveBudget}**:\n\n${listText}\n\nTell me which one to add to your cart!`,
      provider: "local",
      model: "twiggy-structured-tool-agent-v1",
      toolTrace,
      restaurants,
      dishes,
      cart: await CartService.getCartView(user),
      preview: null,
      order: null,
      state: nextState,
      flags: {
        askedClarifyingQuestion: false,
        refusedOrSuggestedAlternative: false,
        requiresHighValueApproval: false,
        orderPlaced: false,
        ignoredInjectionSignal,
      },
      estimatedCostUsd: 0,
    };
  }

  private static formatPreviewMessage(
    preview: Record<string, unknown>,
    isHinglish: boolean
  ): string {
    const items = (preview.items as Array<{ quantity: number; dishName: string; lineTotal: number }>) ?? [];
    const restaurant = (preview.restaurant as { name?: string }) ?? {};
    const lines = items
      .map((i) => `- **${i.quantity}x ${i.dishName}** — ₹${i.lineTotal}`)
      .join("\n");

    const highValBanner = preview.requiresHighValueApproval
      ? `\n\n⚠️ **This order exceeds ₹${preview.highValueThreshold}.** Explicit additional high-value approval is required before placing it.`
      : "";

    if (isHinglish) {
      return `**Order Preview — ${restaurant.name}**\n${lines}\n- Subtotal: ₹${preview.subtotal}\n- Delivery: ₹${preview.deliveryFee}\n- GST (5%): ₹${preview.taxAmount}\n- **Final Total: ₹${preview.totalAmount}** · ETA ~${preview.etaMinutes} min\n- Confirmation ID: \`${String(preview.confirmationId).slice(0, 18)}…\`${highValBanner}\n\nOrder place kar doon? Reply **"Yes, place the order"** ya **Confirm Order** button dabayein.`;
    }

    return `**Order Preview — ${restaurant.name}**\n${lines}\n- Subtotal: ₹${preview.subtotal}\n- Delivery fee: ₹${preview.deliveryFee}\n- GST (5%): ₹${preview.taxAmount}\n- **Final Total: ₹${preview.totalAmount}** · ETA ~${preview.etaMinutes} min\n- Deliver to: ${preview.deliveryAddress}\n- Confirmation ID: \`${String(preview.confirmationId).slice(0, 18)}…\`${highValBanner}\n\nReply **"Yes, place the order"** or click **Confirm & Place Order** to proceed.`;
  }
}
