"use client";

import React, { useState } from "react";
import { ShieldCheck, AlertTriangle, Clock, MapPin, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/utils";
import type { ClientPreview } from "@/lib/client/types";

export function OrderPreviewCard({
  preview,
  onConfirm,
  disabled,
  loading,
}: {
  preview: ClientPreview;
  onConfirm: (confirmationId: string, highValueApproved: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const [highValueAck, setHighValueAck] = useState(false);

  const needsExtraApproval = preview.requiresHighValueApproval && !preview.highValueApproved;

  return (
    <div className="mt-3 rounded-2xl border-2 border-forest-700/20 bg-cream-50 p-4 space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-forest-700">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Verified Order Preview
          </p>
          <h4 className="text-base font-display font-semibold text-forest-900 mt-0.5">
            {preview.restaurant.name}
          </h4>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white border border-cream-300 px-2.5 py-1 text-[11px] font-semibold text-forest-800">
          <Clock className="h-3 w-3 text-saffron-600" />
          ~{preview.etaMinutes} min
        </span>
      </div>

      <div className="rounded-xl bg-white border border-cream-200 divide-y divide-cream-100">
        {preview.items.map((item) => (
          <div
            key={item.dishId}
            className="flex items-center justify-between px-3 py-2 text-xs"
          >
            <span className="font-medium text-forest-900">
              {item.quantity}x {item.dishName}
            </span>
            <span className="font-semibold text-forest-900">
              {formatINR(item.lineTotal)}
            </span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 text-[11px] text-muted-foreground px-1">
        <div>
          Subtotal: <strong className="text-forest-900">{formatINR(preview.subtotal)}</strong>
        </div>
        <div>
          Delivery: <strong className="text-forest-900">{formatINR(preview.deliveryFee)}</strong>
        </div>
        <div className="text-right">
          GST: <strong className="text-forest-900">{formatINR(preview.taxAmount)}</strong>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-cream-300 pt-2.5">
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
          <MapPin className="h-3.5 w-3.5 text-forest-600 shrink-0" />
          <span className="truncate">{preview.deliveryAddress}</span>
        </div>
        <div className="text-right shrink-0 ml-2">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
            Final Total
          </span>
          <span className="text-lg font-display font-bold text-forest-900">
            {formatINR(preview.totalAmount)}
          </span>
        </div>
      </div>

      {needsExtraApproval && (
        <label className="flex items-start gap-2 rounded-xl border border-saffron-300 bg-saffron-50 p-3 text-xs text-saffron-900 cursor-pointer">
          <input
            type="checkbox"
            checked={highValueAck}
            onChange={(e) => setHighValueAck(e.target.checked)}
            className="mt-0.5 accent-saffron-600"
          />
          <span className="leading-snug">
            <AlertTriangle className="inline h-3.5 w-3.5 mr-1 text-saffron-600" />
            <strong>High-value approval required:</strong> I explicitly approve placing this order above {formatINR(preview.highValueThreshold)} ({formatINR(preview.totalAmount)}).
          </span>
        </label>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <code className="text-[10px] font-mono text-muted-foreground truncate">
          ID: {preview.confirmationId.slice(0, 22)}…
        </code>
        <Button
          variant="accent"
          size="sm"
          disabled={disabled || loading || (needsExtraApproval && !highValueAck)}
          onClick={() => onConfirm(preview.confirmationId, needsExtraApproval ? highValueAck : true)}
          className="shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Placing...
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5" />
              Confirm & Place Order
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
