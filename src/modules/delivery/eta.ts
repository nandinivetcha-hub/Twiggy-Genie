import { getEnvFloat, getEnvInt } from "@/lib/utils";

/**
 * Deterministic reference coordinates for each supported city center, used when
 * a user or automated eval token has no explicit lat/lng address saved.
 * Clearly documented — zero randomness anywhere.
 */
export const CITY_DEFAULT_COORDS: Record<
  string,
  { lat: number; lng: number; label: string }
> = {
  bengaluru: { lat: 12.9716, lng: 77.5946, label: "MG Road, Bengaluru" },
  bangalore: { lat: 12.9716, lng: 77.5946, label: "MG Road, Bengaluru" },
  mumbai: { lat: 19.076, lng: 72.8777, label: "Bandra-Kurla, Mumbai" },
  delhi: { lat: 28.6139, lng: 77.209, label: "Connaught Place, Delhi" },
  hyderabad: { lat: 17.385, lng: 78.4867, label: "Banjara Hills, Hyderabad" },
  chennai: { lat: 13.0827, lng: 80.2707, label: "T. Nagar, Chennai" },
  pune: { lat: 18.5204, lng: 73.8567, label: "Shivajinagar, Pune" },
};

export function resolveReferenceCoords(
  city?: string | null,
  explicitLat?: number | null,
  explicitLng?: number | null
): { lat: number; lng: number; source: "address" | "city_center" | "default_fallback" } {
  if (
    typeof explicitLat === "number" &&
    typeof explicitLng === "number" &&
    Number.isFinite(explicitLat) &&
    Number.isFinite(explicitLng)
  ) {
    return { lat: explicitLat, lng: explicitLng, source: "address" };
  }
  const key = (city ?? "").trim().toLowerCase();
  const matched = CITY_DEFAULT_COORDS[key];
  if (matched) {
    return { lat: matched.lat, lng: matched.lng, source: "city_center" };
  }
  return { lat: 12.9716, lng: 77.5946, source: "default_fallback" };
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Deterministic delivery travel time model (no random numbers):
 * Urban road factor ~1.35x straight-line distance, average rider speed ~24 km/h
 * (~2.5 min/km road => ~3.4 min/km haversine), minimum 6 min handover + dispatch,
 * capped sensibly for intra-city comparisons.
 */
export function calculateTravelMinutes(distanceKm: number): number {
  const roadDistanceKm = distanceKm * 1.35;
  const ridingMinutes = roadDistanceKm * 2.5;
  const handoverMinutes = 5;
  return Math.max(6, Math.round(ridingMinutes + handoverMinutes));
}

export interface EtaBreakdown {
  prepMinutes: number;
  travelMinutes: number;
  etaMinutes: number;
  distanceKm: number;
  coordSource: "address" | "city_center" | "default_fallback";
}

export function calculateDeliveryEta(params: {
  restaurantLat: number;
  restaurantLng: number;
  prepMinutes: number;
  userLat?: number | null;
  userLng?: number | null;
  userCity?: string | null;
}): EtaBreakdown {
  const ref = resolveReferenceCoords(
    params.userCity,
    params.userLat,
    params.userLng
  );
  const distanceKm = haversineDistanceKm(
    params.restaurantLat,
    params.restaurantLng,
    ref.lat,
    ref.lng
  );
  const travelMinutes = calculateTravelMinutes(distanceKm);
  const prepMinutes = Math.max(0, Math.round(params.prepMinutes));
  return {
    prepMinutes,
    travelMinutes,
    etaMinutes: prepMinutes + travelMinutes,
    distanceKm,
    coordSource: ref.source,
  };
}

export interface PricingBreakdown {
  subtotal: number;
  deliveryFee: number;
  taxAmount: number;
  totalAmount: number;
  taxRate: number;
  freeDeliveryApplied: boolean;
}

/**
 * Deterministic INR order pricing formula used identically by Cart, Preview,
 * Order Placement, Safety Budget Checks, and MCP Tools.
 */
export function calculateOrderPricing(
  subtotal: number,
  distanceKm: number
): PricingBreakdown {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  const baseFee = getEnvInt("DELIVERY_BASE_FEE", 29);
  const perKmFee = getEnvInt("DELIVERY_PER_KM_FEE", 8);
  const freeThreshold = getEnvInt("DELIVERY_FREE_THRESHOLD", 499);
  const taxRate = getEnvFloat("TAX_RATE_GST", 0.05);

  if (safeSubtotal === 0) {
    return {
      subtotal: 0,
      deliveryFee: 0,
      taxAmount: 0,
      totalAmount: 0,
      taxRate,
      freeDeliveryApplied: false,
    };
  }

  const freeDeliveryApplied = safeSubtotal >= freeThreshold;
  const rawDelivery = freeDeliveryApplied
    ? 0
    : Math.min(99, Math.round(baseFee + Math.max(0, distanceKm - 1) * perKmFee));
  const taxAmount = Math.round(safeSubtotal * taxRate);
  const totalAmount = safeSubtotal + rawDelivery + taxAmount;

  return {
    subtotal: safeSubtotal,
    deliveryFee: rawDelivery,
    taxAmount,
    totalAmount,
    taxRate,
    freeDeliveryApplied,
  };
}

export function getHighValueApprovalThreshold(): number {
  return getEnvInt("HIGH_VALUE_APPROVAL_THRESHOLD", 2000);
}
