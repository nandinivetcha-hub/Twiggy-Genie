"use client";

import React from "react";
import {
  ShoppingBag,
  Minus,
  Plus,
  Trash2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Store,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DietBadge } from "@/components/dishes/dish-badges";
import { formatINR } from "@/lib/utils";
import type { ClientCart } from "@/lib/client/types";

export function CartPanel({
  cart,
  loading,
  onUpdateQty,
  onRemove,
  onClear,
  onPreviewCheckout,
  previewLoading,
}: {
  cart: ClientCart | null;
  loading?: boolean;
  onUpdateQty: (cartItemId: string, quantity: number) => void;
  onRemove: (cartItemId: string) => void;
  onClear: () => void;
  onPreviewCheckout: () => void;
  previewLoading?: boolean;
}) {
  const isEmpty = !cart || cart.items.length === 0;
  const budgetPct = cart && cart.budgetLimit > 0
    ? Math.min(100, Math.round((cart.totalAmount / cart.budgetLimit) * 100))
    : 0;

  return (
    <aside className="flex h-full w-80 xl:w-[340px] shrink-0 flex-col border-l border-cream-300/80 bg-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-cream-200">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-saffron-50 text-saffron-600">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-forest-900">Your Cart</h2>
            <p className="text-[11px] text-muted-foreground">
              {isEmpty ? "Empty" : `${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"} · v${cart.version}`}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <button
            onClick={onClear}
            className="text-[11px] font-medium text-muted-foreground hover:text-red-600 transition"
          >
            Clear
          </button>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="flex h-40 items-center justify-center text-muted-foreground gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            Syncing cart...
          </div>
        ) : isEmpty ? (
          <div className="flex h-64 flex-col items-center justify-center text-center px-4">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-cream-100 text-forest-400">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-forest-900">
              Your cart is empty
            </p>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              Ask Genie to find dishes matching your diet, allergens, ETA, and budget.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Restaurant Card */}
            {cart.restaurant && (
              <div className="rounded-xl bg-cream-50 border border-cream-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Store className="h-4 w-4 text-forest-600 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-forest-900 truncate">
                        {cart.restaurant.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {cart.restaurant.cuisine} · {cart.restaurant.city}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-forest-100 px-2 py-0.5 text-[10px] font-semibold text-forest-800 shrink-0">
                    <Clock className="h-2.5 w-2.5" />
                    {cart.etaMinutes}m
                  </span>
                </div>
                {!cart.restaurant.isOpen && (
                  <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-red-700">
                    <AlertTriangle className="h-3 w-3" />
                    Restaurant is currently closed
                  </p>
                )}
              </div>
            )}

            {/* Items */}
            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-cream-200 bg-white p-3 transition hover:border-cream-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-forest-900 leading-snug">
                        {item.dishName}
                      </p>
                      <div className="mt-1">
                        <DietBadge
                          vegType={item.vegType}
                          jainFriendly={item.jainFriendly}
                        />
                      </div>
                    </div>
                    <button
                      onClick={() => onRemove(item.id)}
                      className="rounded-lg p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600 transition"
                      aria-label={`Remove ${item.dishName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-lg border border-cream-300 bg-cream-50">
                      <button
                        onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                        className="p-1.5 text-forest-800 hover:bg-cream-200 rounded-l-lg transition"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[26px] text-center text-xs font-bold text-forest-900">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                        className="p-1.5 text-forest-800 hover:bg-cream-200 rounded-r-lg transition"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-forest-900">
                        {formatINR(item.lineTotal)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatINR(item.unitPrice)} each
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget gauge */}
            <div className="rounded-xl bg-cream-50 border border-cream-200 p-3">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-medium text-forest-800">
                  Budget usage
                </span>
                <span
                  className={
                    cart.withinBudget
                      ? "font-semibold text-emerald-700"
                      : "font-semibold text-red-700"
                  }
                >
                  {formatINR(cart.totalAmount)} / {formatINR(cart.budgetLimit)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-cream-200">
                <div
                  className={
                    cart.withinBudget
                      ? "h-full rounded-full bg-forest-600 transition-all"
                      : "h-full rounded-full bg-red-500 transition-all"
                  }
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {/* Safety warnings */}
            {cart.safetyWarnings.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-red-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Safety Check Notice
                </div>
                {cart.safetyWarnings.map((w, idx) => (
                  <p key={idx} className="text-[11px] text-red-700 leading-snug">
                    {w.message}
                  </p>
                ))}
              </div>
            )}

            {cart.requiresHighValueApproval && (
              <div className="rounded-xl border border-saffron-300 bg-saffron-50 p-3">
                <p className="text-[11px] font-semibold text-saffron-800 leading-snug">
                  Order exceeds {formatINR(cart.highValueThreshold)} — extra explicit approval will be required before placing.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Pricing footer */}
      {!isEmpty && (
        <div className="border-t border-cream-200 bg-cream-50/70 p-4 space-y-3">
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span className="font-medium text-forest-900">
                {formatINR(cart.subtotal)}
              </span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Delivery ({cart.distanceKm} km)</span>
              <span className="font-medium text-forest-900">
                {cart.freeDeliveryApplied ? (
                  <span className="text-emerald-700 font-semibold">FREE</span>
                ) : (
                  formatINR(cart.deliveryFee)
                )}
              </span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>GST (5%)</span>
              <span className="font-medium text-forest-900">
                {formatINR(cart.taxAmount)}
              </span>
            </div>
            <div className="flex justify-between border-t border-cream-300 pt-2 text-sm font-bold text-forest-900">
              <span>Total</span>
              <span>{formatINR(cart.totalAmount)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>
              ETA ~{cart.etaMinutes} min ({cart.prepMinutes}m prep + {cart.travelMinutes}m travel)
            </span>
          </div>

          <Button
            variant="accent"
            className="w-full"
            onClick={onPreviewCheckout}
            disabled={previewLoading}
          >
            {previewLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Validating Order...
              </>
            ) : (
              <>
                Preview & Confirm
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      )}
    </aside>
  );
}
