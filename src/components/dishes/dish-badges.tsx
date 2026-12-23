import { Flame, ShieldAlert, Leaf } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function DietBadge({
  vegType,
  jainFriendly,
}: {
  vegType: string;
  jainFriendly?: boolean;
}) {
  const isVeg = vegType === "veg";
  const isEgg = vegType === "egg";

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      {isVeg && (
        <Badge variant="veg">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
          Veg
        </Badge>
      )}
      {isEgg && (
        <Badge variant="egg">
          <span className="h-1.5 w-1.5 rounded-full bg-yellow-600" />
          Egg
        </Badge>
      )}
      {!isVeg && !isEgg && (
        <Badge variant="nonveg">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
          Non-Veg
        </Badge>
      )}
      {jainFriendly && (
        <Badge variant="jain">
          <Leaf className="h-3 w-3" />
          Jain
        </Badge>
      )}
    </div>
  );
}

export function SpiceIndicator({ level }: { level: number }) {
  if (level <= 0) {
    return (
      <span className="text-[11px] text-muted-foreground font-medium">
        No spice
      </span>
    );
  }
  return (
    <Badge variant="spice" title={`Spice level ${level}/5`}>
      <span className="inline-flex items-center">
        {Array.from({ length: Math.min(5, Math.max(1, level)) }).map((_, i) => (
          <Flame
            key={i}
            className="h-2.5 w-2.5 fill-saffron-500 text-saffron-600 -ml-0.5 first:ml-0"
          />
        ))}
      </span>
      <span>{level}/5</span>
    </Badge>
  );
}

export function AllergenPills({ allergens }: { allergens: string[] }) {
  if (!allergens || allergens.length === 0) return null;
  return (
    <div className="inline-flex items-center gap-1 flex-wrap">
      {allergens.map((a) => (
        <Badge key={a} variant="danger" className="text-[10px] px-2 py-0">
          <ShieldAlert className="h-2.5 w-2.5" />
          {a.replace("_", " ")}
        </Badge>
      ))}
    </div>
  );
}
