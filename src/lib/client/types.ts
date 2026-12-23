export interface ClientUser {
  id: string;
  name: string;
  email: string;
  preference: {
    diet: "veg" | "nonveg" | "jain" | "eggetarian";
    allergens: string[];
    defaultBudget: number;
    city: string;
    maxSpiceLevel: number | null;
    preferredCuisines: string[];
  };
  addresses: Array<{
    id: string;
    label: string;
    line1: string;
    area: string | null;
    city: string;
    pincode: string | null;
    lat: number | null;
    lng: number | null;
    isDefault: boolean;
  }>;
  preferenceMemories?: Array<{
    id: string;
    key: string;
    value: string;
    confidence: number;
    source: string;
  }>;
}

export interface ClientCartItem {
  id: string;
  dishId: string;
  dishName: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  quantity: number;
  unitPrice: number;
  addedPrice: number;
  priceChanged: boolean;
  lineTotal: number;
  prepMinutes: number;
  isAvailable: boolean;
  rating: number;
}

export interface ClientCart {
  cartId: string;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    isOpen: boolean;
    openHours: string;
    hasInjectionSignal: boolean;
  } | null;
  items: ClientCartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxAmount: number;
  totalAmount: number;
  taxRate: number;
  freeDeliveryApplied: boolean;
  distanceKm: number;
  etaMinutes: number;
  prepMinutes: number;
  travelMinutes: number;
  requiresHighValueApproval: boolean;
  highValueThreshold: number;
  budgetLimit: number;
  withinBudget: boolean;
  safetyWarnings: Array<{
    rule: string;
    message: string;
    dishId?: string;
  }>;
}

export interface ClientToolTrace {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  summary: string;
  result?: unknown;
}

export interface ClientPreview {
  confirmationId: string;
  expiresAt: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    rating: number;
  };
  deliveryAddress: string;
  items: Array<{
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: string;
    jainFriendly: boolean;
  }>;
  subtotal: number;
  deliveryFee: number;
  taxAmount: number;
  totalAmount: number;
  distanceKm: number;
  etaMinutes: number;
  requiresHighValueApproval: boolean;
  highValueThreshold: number;
  highValueApproved: boolean;
  note?: string;
}

export interface ClientOrder {
  id: string;
  orderNumber: string;
  status:
    | "PLACED"
    | "ACCEPTED"
    | "PREPARING"
    | "OUT_FOR_DELIVERY"
    | "DELIVERED"
    | "CANCELLED";
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  distanceKm: number;
  etaMinutes: number;
  deliveryAddressText: string;
  highValueApproved: boolean;
  cancelledReason?: string | null;
  createdAt: string;
  updatedAt: string;
  estimatedDeliveryAt: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
  };
  items: Array<{
    id: string;
    dishId: string | null;
    dishName: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    actor: string;
    createdAt: string;
  }>;
}
