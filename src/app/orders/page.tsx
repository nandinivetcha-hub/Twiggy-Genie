"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PackageCheck,
  Clock,
  RefreshCw,
  XCircle,
  RotateCcw,
  Menu,
  CheckCircle2,
  Loader2,
  Radio,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatINR } from "@/lib/utils";
import type { ClientOrder, ClientUser } from "@/lib/client/types";

const LIFECYCLE_STEPS = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export default function OrdersPage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);
  const [orders, setOrders] = useState<ClientOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchOrders = useCallback(async () => {
    const res = await fetch("/api/orders");
    if (res.status === 401) {
      router.push("/login");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
    }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.user && setUser(d.user))
      .catch(() => {});
    void fetchOrders();
  }, [fetchOrders]);

  // Bonus: Live SSE tracking for the newest active order
  useEffect(() => {
    const active = orders.find(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!active) return;

    const source = new EventSource(`/api/orders/${active.id}/stream`);
    source.addEventListener("order_update", (event) => {
      try {
        const updated = JSON.parse((event as MessageEvent).data) as ClientOrder;
        setOrders((prev) =>
          prev.map((o) => (o.id === updated.id ? updated : o))
        );
      } catch {
        // ignore parse issues
      }
    });
    source.addEventListener("done", () => {
      source.close();
    });
    return () => {
      source.close();
    };
  }, [orders.map((o) => `${o.id}:${o.status}`).join(",")]);

  const cancelOrder = async (orderId: string) => {
    const res = await fetch(`/api/orders/${orderId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Cancelled from Orders page" }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data?.error?.message ?? "Cannot cancel order.");
      return;
    }
    showToast(`Order ${data.order.orderNumber} cancelled.`);
    await fetchOrders();
  };

  const repeatOrder = async (orderId: string) => {
    const res = await fetch(`/api/orders/${orderId}/repeat`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data?.error?.message ?? "Could not repeat order.");
      return;
    }
    showToast("Items re-validated and added to cart!");
    router.push("/chat");
  };

  return (
    <div className="flex h-screen overflow-hidden bg-cream-100">
      <AppSidebar
        user={user}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      <main className="flex-1 overflow-y-auto">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-cream-300/80 bg-cream-50/95 px-6 py-4 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-forest-800 hover:bg-cream-200"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="font-display text-xl font-semibold text-forest-900 flex items-center gap-2">
                Live Orders
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-sans text-[10px] font-bold text-emerald-800">
                  <Radio className="h-2.5 w-2.5 animate-pulse" />
                  SSE
                </span>
              </h1>
              <p className="text-xs text-muted-foreground">
                Real-time lifecycle tracking powered by our backend delivery simulator
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchOrders()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </header>

        {toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-forest-900 px-4 py-2 text-xs font-medium text-cream-50 shadow-lg">
            {toast}
          </div>
        )}

        <div className="mx-auto max-w-4xl px-6 py-6 space-y-4">
          {loading ? (
            <div className="flex h-48 items-center justify-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading orders...
            </div>
          ) : orders.length === 0 ? (
            <Card className="p-12 text-center space-y-3">
              <PackageCheck className="mx-auto h-10 w-10 text-forest-400" />
              <p className="font-display text-lg font-semibold text-forest-900">
                No orders yet
              </p>
              <p className="text-sm text-muted-foreground">
                Head to Genie Chat to place your first verified order!
              </p>
              <Button variant="accent" onClick={() => router.push("/chat")}>
                Order with Genie
              </Button>
            </Card>
          ) : (
            orders.map((order) => {
              const stepIdx = LIFECYCLE_STEPS.indexOf(
                order.status as (typeof LIFECYCLE_STEPS)[number]
              );
              const canCancel =
                order.status === "PLACED" || order.status === "ACCEPTED";
              return (
                <Card key={order.id} className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-forest-900">
                          {order.orderNumber}
                        </span>
                        <Badge
                          variant={
                            order.status === "DELIVERED"
                              ? "open"
                              : order.status === "CANCELLED"
                                ? "danger"
                                : "spice"
                          }
                        >
                          {order.status.replaceAll("_", " ")}
                        </Badge>
                      </div>
                      <p className="text-sm font-semibold text-forest-800 mt-1">
                        {order.restaurant.name} · {order.restaurant.city}
                      </p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Clock className="h-3 w-3" />
                        ETA ~{order.etaMinutes} min · {order.deliveryAddressText}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-xl font-bold text-forest-900">
                        {formatINR(order.totalAmount)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {new Date(order.createdAt).toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>

                  {/* Stepper */}
                  {order.status !== "CANCELLED" && (
                    <div className="grid grid-cols-5 gap-1.5 pt-1">
                      {LIFECYCLE_STEPS.map((step, i) => {
                        const done = i <= stepIdx;
                        return (
                          <div key={step} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                done ? "bg-forest-600" : "bg-cream-200"
                              }`}
                            />
                            <p
                              className={`text-[10px] font-semibold truncate ${
                                done ? "text-forest-900" : "text-muted-foreground"
                              }`}
                            >
                              {step.replaceAll("_", " ")}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Items */}
                  <div className="rounded-xl bg-cream-50 border border-cream-200 px-3.5 py-2.5 text-xs space-y-1">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex justify-between">
                        <span>
                          {item.quantity}x <strong>{item.dishName}</strong>
                        </span>
                        <span className="font-semibold">
                          {formatINR(item.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* History + actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-cream-200">
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      {order.statusHistory[order.statusHistory.length - 1]?.note ??
                        order.status}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => repeatOrder(order.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Repeat
                      </Button>
                      {canCancel && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => cancelOrder(order.id)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
