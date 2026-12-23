import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandLogo({
  compact = false,
  light = false,
}: {
  compact?: boolean;
  light?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm",
          light
            ? "bg-cream-50 text-forest-800"
            : "bg-forest-700 text-cream-50"
        )}
      >
        <Sparkles className="h-4.5 w-4.5 text-saffron-400" strokeWidth={2.2} />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              "font-display text-lg font-semibold tracking-tight",
              light ? "text-cream-50" : "text-forest-800"
            )}
          >
            Twiggy Genie
          </span>
          <span
            className={cn(
              "text-[10px] font-semibold uppercase tracking-[0.16em] mt-0.5",
              light ? "text-forest-200" : "text-saffron-600"
            )}
          >
            MCP Commerce
          </span>
        </div>
      )}
    </div>
  );
}
