export interface ConversationState {
  cuisine?: string;
  query?: string;
  maxBudget?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  requestedAllergens?: string[];
  requestedDiet?: "veg" | "nonveg" | "jain" | "eggetarian";
  selectedRestaurantId?: string;
  selectedRestaurantName?: string;
  lastAddedDishId?: string;
  lastAddedDishName?: string;
  lastCartItemId?: string;
  lastOrderId?: string;
  lastOrderNumber?: string;
  pendingConfirmationId?: string;
  pendingRequiresHighValueApproval?: boolean;
  pendingTotalAmount?: number;
  awaitingClarification?: boolean;
  clarificationTopic?: string;
  lastListedDishIds?: string[];
  lastListedRestaurantIds?: string[];
}

export function normalizeConversationState(raw: unknown): ConversationState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return { ...(raw as ConversationState) };
}
