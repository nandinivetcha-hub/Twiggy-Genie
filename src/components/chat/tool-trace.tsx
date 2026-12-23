"use client";

import React, { useState } from "react";
import { Wrench, ChevronDown, ChevronRight, CheckCircle2, XCircle } from "lucide-react";
import type { ClientToolTrace } from "@/lib/client/types";

export function ToolTracePanel({ traces }: { traces: ClientToolTrace[] }) {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;

  const allOk = traces.every((t) => t.ok);

  return (
    <div className="mb-2.5 rounded-xl border border-cream-300/90 bg-cream-50/90 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-forest-800 hover:bg-cream-200/60 transition"
      >
        <span className="flex items-center gap-1.5">
          <Wrench className="h-3 w-3 text-saffron-600" />
          <span>
            {traces.length} real tool call{traces.length === 1 ? "" : "s"} executed
          </span>
          <span className="font-normal text-muted-foreground">
            ({traces.map((t) => t.tool).join(" → ")})
          </span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {allOk ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <XCircle className="h-3.5 w-3.5 text-red-500" />
          )}
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-cream-200 bg-white divide-y divide-cream-200">
          {traces.map((trace, i) => (
            <div key={i} className="px-3 py-2 text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono font-semibold text-forest-800">
                  {trace.ok ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  )}
                  {trace.tool}
                </div>
                <span className="text-[10px] text-muted-foreground">
                  {trace.durationMs}ms
                </span>
              </div>
              <p className="text-forest-900/80">{trace.summary}</p>
              <pre className="overflow-x-auto rounded-lg bg-cream-100 p-2 font-mono text-[10px] text-forest-800/80">
                {JSON.stringify(trace.args, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
