"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Send,
  Menu,
  ShoppingBag,
  Sparkles,
  Store,
  Clock,
  Star,
  Plus,
  Mic,
  MicOff,
  CheckCircle2,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import { AppSidebar, type SidebarConversation } from "@/components/layout/app-sidebar";
import { CartPanel } from "@/components/cart/cart-panel";
import { ToolTracePanel } from "@/components/chat/tool-trace";
import { OrderPreviewCard } from "@/components/chat/order-preview-card";
import { MarkdownLite } from "@/components/chat/markdown-lite";
import { DietBadge, SpiceIndicator, AllergenPills } from "@/components/dishes/dish-badges";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";
import type {
  ClientCart,
  ClientPreview,
  ClientToolTrace,
  ClientUser,
} from "@/lib/client/types";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTrace?: ClientToolTrace[];
  restaurants?: Array<Record<string, unknown>>;
  dishes?: Array<Record<string, unknown>>;
  preview?: ClientPreview | null;
  order?: Record<string, unknown> | null;
  provider?: string;
}

export default function ChatPage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [cart, setCart] = useState<ClientCart | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [conversations, setConversations] = useState<SidebarConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [greeting, setGreeting] = useState("Hello");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchCart = useCallback(async () => {
    setCartLoading(true);
    try {
      const res = await fetch("/api/cart");
      if (res.ok) {
        const data = await res.json();
        setCart(data.cart);
      }
    } finally {
      setCartLoading(false);
    }
  }, []);

  const fetchConversations = useCallback(async () => {
    const res = await fetch("/api/agent/conversations");
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations ?? []);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401) {
        router.push("/login");
        return;
      }
      if (meRes.ok) {
        const me = await meRes.json();
        setUser(me.user);
      }
      setAuthChecked(true);
      await Promise.all([
        fetchCart(),
        fetchConversations(),
        fetch("/api/agent/suggestions")
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d) {
              setSuggestions(d.suggestions ?? []);
              setGreeting(d.greeting ?? "Hello");
            }
          })
          .catch(() => {}),
      ]);
    })();
  }, [router, fetchCart, fetchConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const loadConversation = async (id: string) => {
    const res = await fetch(`/api/agent/conversations/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    const conv = data.conversation;
    setActiveConvId(conv.id);
    const mapped: ChatMessageItem[] = (conv.messages ?? [])
      .filter((m: { role: string }) => m.role === "USER" || m.role === "ASSISTANT")
      .map((m: {
        id: string;
        role: string;
        content: string;
        toolCallsJson?: ClientToolTrace[];
        metadataJson?: {
          restaurants?: Array<Record<string, unknown>>;
          dishes?: Array<Record<string, unknown>>;
          preview?: ClientPreview | null;
          order?: Record<string, unknown> | null;
          provider?: string;
        };
      }) => ({
        id: m.id,
        role: m.role === "USER" ? "user" : "assistant",
        content: m.content,
        toolTrace: m.toolCallsJson ?? undefined,
        restaurants: m.metadataJson?.restaurants ?? undefined,
        dishes: m.metadataJson?.dishes ?? undefined,
        preview: m.metadataJson?.preview ?? null,
        order: m.metadataJson?.order ?? null,
        provider: m.metadataJson?.provider,
      }));
    setMessages(mapped);
  };

  const handleNewChat = () => {
    setActiveConvId(undefined);
    setMessages([]);
    setInput("");
  };

  const handleDeleteConversation = async (id: string) => {
    await fetch(`/api/agent/conversations/${id}`, { method: "DELETE" });
    if (activeConvId === id) handleNewChat();
    await fetchConversations();
  };

  const sendMessage = async (textOverride?: string, highValueApproved?: boolean) => {
    const message = (textOverride ?? input).trim();
    if (!message || streaming) return;

    setInput("");
    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: message },
      { id: assistantMsgId, role: "assistant", content: "", toolTrace: [] },
    ]);
    setStreaming(true);
    setStatusNote("Thinking...");

    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConvId,
          message,
          highValueApproved,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => null);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: `Error: ${errData?.error?.message ?? "Request failed."}`,
                }
              : m
          )
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const lines = frame.split("\n");
          let eventName = "message";
          let dataRaw = "";
          for (const line of lines) {
            if (line.startsWith("event:")) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataRaw += line.slice(5).trim();
            }
          }
          if (!dataRaw) continue;
          const payload = JSON.parse(dataRaw);

          if (eventName === "status") {
            setStatusNote(payload.message ?? "");
          } else if (eventName === "tool_trace") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, toolTrace: [...(m.toolTrace ?? []), payload] }
                  : m
              )
            );
          } else if (eventName === "token") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + (payload.delta ?? "") }
                  : m
              )
            );
          } else if (eventName === "done") {
            setActiveConvId(payload.conversationId);
            if (payload.cart) setCart(payload.cart);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: payload.message,
                      toolTrace: payload.toolTrace ?? m.toolTrace,
                      restaurants: payload.restaurants ?? [],
                      dishes: payload.dishes ?? [],
                      preview: payload.preview ?? null,
                      order: payload.order ?? null,
                      provider: payload.provider,
                    }
                  : m
              )
            );
            void fetchConversations();
          } else if (eventName === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: `Error: ${payload.message}` }
                  : m
              )
            );
          }
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, content: "Connection interrupted. Please try again." }
            : m
        )
      );
    } finally {
      setStreaming(false);
      setStatusNote("");
      void fetchCart();
    }
  };

  const handleAddDishDirect = async (dishId: string, dishName: string) => {
    const res = await fetch("/api/cart/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dishId, quantity: 1 }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data?.error?.message ?? "Could not add dish.");
      return;
    }
    setCart(data.cart);
    showToast(`Added ${dishName} to cart.`);
  };

  const handleUpdateQty = async (cartItemId: string, quantity: number) => {
    const res = await fetch(`/api/cart/items/${cartItemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data?.error?.message ?? "Could not update quantity.");
      return;
    }
    setCart(data.cart);
  };

  const handleRemoveItem = async (cartItemId: string) => {
    const res = await fetch(`/api/cart/items/${cartItemId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  };

  const handleClearCart = async () => {
    const res = await fetch("/api/cart", { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  };

  const handlePreviewCheckout = async () => {
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error?.message ?? "Preview validation failed.");
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `preview-${Date.now()}`,
          role: "assistant",
          content: `Here is your verified order preview from **${data.restaurant.name}**. Review the details and click **Confirm & Place Order** to complete.`,
          preview: data,
        },
      ]);
      setCartDrawerOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmOrder = async (
    confirmationId: string,
    highValueApproved: boolean
  ) => {
    setPlacingOrder(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId, highValueApproved }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error?.message ?? "Could not place order.");
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `order-${Date.now()}`,
          role: "assistant",
          content: `Order **${data.order.orderNumber}** placed successfully! Total: **${formatINR(data.order.totalAmount)}** · ETA ~${data.order.etaMinutes} min.`,
          order: data.order,
        },
      ]);
      await fetchCart();
      showToast(`Order ${data.order.orderNumber} placed!`);
    } finally {
      setPlacingOrder(false);
    }
  };

  // Bonus: Web Speech API Voice Input
  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) {
      showToast("Voice input is not supported in this browser.");
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-cream-100 text-forest-800 gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading Twiggy Genie...
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-cream-100">
      {/* Left Sidebar */}
      <AppSidebar
        user={user}
        conversations={conversations}
        activeConversationId={activeConvId}
        onNewChat={handleNewChat}
        onSelectConversation={loadConversation}
        onDeleteConversation={handleDeleteConversation}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      {/* Center Chat Area */}
      <main className="flex flex-1 flex-col min-w-0 h-full">
        {/* Top bar */}
        <header className="flex items-center justify-between border-b border-cream-300/80 bg-cream-50/90 px-4 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-forest-800 hover:bg-cream-200"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-forest-900 truncate flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-saffron-600" />
                Genie Ordering Assistant
              </h1>
              <p className="text-[11px] text-muted-foreground truncate">
                Safety guardrails active · {user?.preference.diet.toUpperCase()} · {user?.preference.city}
                {user?.preference.allergens.length
                  ? ` · Blocking ${user.preference.allergens.join(", ")}`
                  : ""}
              </p>
            </div>
          </div>

          <button
            onClick={() => setCartDrawerOpen(true)}
            className="xl:hidden relative inline-flex items-center gap-1.5 rounded-xl border border-cream-300 bg-white px-3 py-1.5 text-xs font-semibold text-forest-900 hover:bg-cream-200/70"
          >
            <ShoppingBag className="h-4 w-4 text-saffron-600" />
            Cart
            {cart && cart.itemCount > 0 && (
              <span className="ml-0.5 rounded-full bg-saffron-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                {cart.itemCount}
              </span>
            )}
          </button>
        </header>

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-forest-900 px-4 py-2 text-xs font-medium text-cream-50 shadow-lg animate-fade-in">
            {toast}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.length === 0 ? (
              <div className="pt-8 pb-6 text-center space-y-6 animate-fade-in">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-700 text-saffron-300 shadow-md">
                  <Sparkles className="h-7 w-7" />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-3xl font-semibold text-forest-900">
                    {greeting}, {user?.name.split(" ")[0] ?? "foodie"}!
                  </h2>
                  <p className="mx-auto max-w-md text-sm text-muted-foreground leading-relaxed">
                    Order in plain English or Hinglish. I’ll search live restaurants, enforce your diet &amp; allergens, verify ETA, and always ask before placing your order.
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 max-w-2xl mx-auto text-left">
                  {suggestions.map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => sendMessage(prompt)}
                      className="group rounded-2xl border border-cream-300 bg-white p-3.5 text-xs font-medium text-forest-800 shadow-xs transition hover:border-saffron-400 hover:bg-saffron-50/40"
                    >
                      <span className="flex items-start gap-2">
                        <Sparkles className="h-3.5 w-3.5 text-saffron-500 mt-0.5 shrink-0" />
                        <span className="leading-snug">{prompt}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === "user"
                      ? "flex justify-end animate-fade-in"
                      : "flex justify-start animate-fade-in"
                  }
                >
                  {msg.role === "user" ? (
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-forest-700 px-4 py-3 text-sm text-cream-50 shadow-sm leading-relaxed">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="w-full max-w-[92%] space-y-2">
                      {msg.toolTrace && msg.toolTrace.length > 0 && (
                        <ToolTracePanel traces={msg.toolTrace} />
                      )}

                      <div className="rounded-2xl rounded-tl-sm border border-cream-300/80 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(22,60,46,0.04)]">
                        {msg.content ? (
                          <MarkdownLite content={msg.content} />
                        ) : (
                          <div className="flex items-center gap-1.5 py-1 text-xs text-muted-foreground">
                            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-forest-500" />
                            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-forest-500" />
                            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-forest-500" />
                            <span className="ml-1.5">{statusNote || "Working..."}</span>
                          </div>
                        )}

                        {/* Inline Order Preview Card */}
                        {msg.preview && (
                          <OrderPreviewCard
                            preview={msg.preview}
                            onConfirm={handleConfirmOrder}
                            loading={placingOrder}
                          />
                        )}

                        {/* Inline Placed Order Confirmation Banner */}
                        {msg.order && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                              <span>
                                <strong>{String(msg.order.orderNumber)}</strong> · Status:{" "}
                                <strong>{String(msg.order.status)}</strong>
                              </span>
                            </div>
                            <Link
                              href="/orders"
                              className="font-semibold text-emerald-800 underline underline-offset-2"
                            >
                              Track Live →
                            </Link>
                          </div>
                        )}

                        {/* Dish Cards */}
                        {msg.dishes && msg.dishes.length > 0 && !msg.preview && (
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                            {msg.dishes.slice(0, 4).map((d) => {
                              const id = String(d.id);
                              const name = String(d.name);
                              const price = Number(d.price ?? 0);
                              const vegType = String(d.vegType ?? "veg");
                              const jain = Boolean(d.jainFriendly);
                              const spice = Number(d.spiceLevel ?? 0);
                              const allergens = Array.isArray(d.allergens)
                                ? (d.allergens as string[])
                                : [];
                              const restName = d.restaurantName
                                ? String(d.restaurantName)
                                : "";
                              const eta = d.etaMinutes ? Number(d.etaMinutes) : null;
                              return (
                                <div
                                  key={id}
                                  className="rounded-xl border border-cream-200 bg-cream-50/70 p-3 flex flex-col justify-between gap-2"
                                >
                                  <div className="space-y-1.5">
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-xs font-bold text-forest-900 leading-snug">
                                        {name}
                                      </p>
                                      <span className="text-xs font-bold text-forest-900 shrink-0">
                                        {formatINR(price)}
                                      </span>
                                    </div>
                                    {restName && (
                                      <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                        <Store className="h-3 w-3" />
                                        {restName}
                                        {eta ? ` · ${eta}m` : ""}
                                      </p>
                                    )}
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <DietBadge vegType={vegType} jainFriendly={jain} />
                                      <SpiceIndicator level={spice} />
                                    </div>
                                    <AllergenPills allergens={allergens} />
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="w-full h-7 text-[11px]"
                                    onClick={() => handleAddDishDirect(id, name)}
                                  >
                                    <Plus className="h-3 w-3" />
                                    Add to Cart
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Restaurant Cards */}
                        {msg.restaurants &&
                          msg.restaurants.length > 0 &&
                          (!msg.dishes || msg.dishes.length === 0) && (
                            <div className="mt-3 grid gap-2 sm:grid-cols-2">
                              {msg.restaurants.slice(0, 4).map((r) => (
                                <div
                                  key={String(r.id)}
                                  className="rounded-xl border border-cream-200 bg-cream-50/70 p-3 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs font-bold text-forest-900 truncate">
                                      {String(r.name)}
                                    </p>
                                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-forest-800 shrink-0">
                                      <Star className="h-3 w-3 fill-saffron-400 text-saffron-500" />
                                      {String(r.rating)}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-muted-foreground flex items-center gap-2">
                                    <span>{String(r.cuisine)}</span>
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock className="h-3 w-3" />
                                      {String(r.etaMinutes ?? 25)}m
                                    </span>
                                  </p>
                                  {Boolean(r.hasInjectionSignal) && (
                                    <p className="text-[10px] font-semibold text-amber-800 flex items-center gap-1 pt-0.5">
                                      <ShieldAlert className="h-3 w-3" />
                                      Untrusted description sanitized
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Input Composer */}
        <div className="border-t border-cream-300/80 bg-cream-50/90 px-4 py-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-cream-300 bg-white p-1.5 pl-4 shadow-sm focus-within:border-forest-600 focus-within:ring-2 focus-within:ring-forest-500/20"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Try: "Order something spicy under ₹300 in 30 mins" or "Make it two"'
              className="flex-1 bg-transparent text-sm text-forest-900 placeholder:text-muted-foreground focus:outline-none py-1.5"
              disabled={streaming}
            />
            <button
              type="button"
              onClick={toggleVoice}
              title={listening ? "Stop voice input" : "Voice order (en-IN)"}
              className={`rounded-xl p-2 transition ${
                listening
                  ? "bg-red-100 text-red-700 animate-pulse"
                  : "text-forest-700 hover:bg-cream-200"
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
            <Button
              type="submit"
              variant="accent"
              size="sm"
              disabled={!input.trim() || streaming}
              className="rounded-xl px-4 h-9"
            >
              {streaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Send
                  <Send className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </form>
        </div>
      </main>

      {/* Right Cart Panel (desktop) */}
      <div className="hidden xl:block h-full">
        <CartPanel
          cart={cart}
          loading={cartLoading}
          onUpdateQty={handleUpdateQty}
          onRemove={handleRemoveItem}
          onClear={handleClearCart}
          onPreviewCheckout={handlePreviewCheckout}
          previewLoading={previewLoading}
        />
      </div>

      {/* Mobile/Tablet Cart Drawer */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-forest-900/40"
            onClick={() => setCartDrawerOpen(false)}
          />
          <div className="relative z-10 h-full shadow-2xl">
            <CartPanel
              cart={cart}
              loading={cartLoading}
              onUpdateQty={handleUpdateQty}
              onRemove={handleRemoveItem}
              onClear={handleClearCart}
              onPreviewCheckout={handlePreviewCheckout}
              previewLoading={previewLoading}
            />
          </div>
        </div>
      )}
    </div>
  );
}
