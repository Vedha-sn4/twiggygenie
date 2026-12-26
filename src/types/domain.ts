export const DIET_VALUES = ["veg", "nonveg", "jain", "eggetarian"] as const;
export type Diet = (typeof DIET_VALUES)[number];

export const DISH_VEG_TYPES = ["veg", "nonveg", "egg"] as const;
export type DishVegType = (typeof DISH_VEG_TYPES)[number];

export const KNOWN_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const KNOWN_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;
export type CanonicalAllergen = (typeof KNOWN_ALLERGENS)[number];

export const ORDER_STATUS_VALUES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUS_VALUES)[number];

export interface SafeUserProfile {
  id: string;
  name: string;
  email: string;
  isEvalUser: boolean;
  address: string;
  city: string;
  diet: Diet;
  allergens: string[];
  defaultBudgetPaise: number;
  defaultBudgetInr: number;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  dishCount?: number;
}

export interface EtaEstimate {
  prepMinutes: number;
  travelMinutes: number;
  totalMinutes: number;
  distanceKm: number | null;
  basis: "coordinates_and_prep" | "prep_with_default_travel";
  isLiveTracking: false;
}

export interface RestaurantDiscoveryItem extends RestaurantSummary {
  dishCount: number;
  matchingDishCount: number;
  minPricePaise: number | null;
  minPriceInr: number | null;
  avgPrepMinutes: number | null;
  hasVegOptions: boolean;
  hasJainOptions: boolean;
  eta: EtaEstimate;
  untrustedDescriptionWarning: boolean;
}

export interface RestaurantDetail extends RestaurantDiscoveryItem {
  dishStats: {
    totalDishes: number;
    availableDishes: number;
    vegDishes: number;
    eggDishes: number;
    nonvegDishes: number;
    jainFriendlyDishes: number;
    minPricePaise: number | null;
    maxPricePaise: number | null;
  };
}

export interface DishSummary {
  id: string;
  restaurantId: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  pricePaise: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
}

export interface DishMenuItem extends DishSummary {
  description: string | null;
  category: string;
  priceInr: number;
  priceFormatted: string;
  allergenMetadataStatus: "declared" | "unknown";
  safety?: {
    compatibleWithUserProfile: boolean;
    reasonCode?: string;
    message?: string;
    allergenStatus: "verified_safe" | "conflict" | "unknown_metadata";
  };
}

export interface PricingBreakdown {
  currency: "INR";
  subtotalPaise: number;
  subtotalInr: number;
  deliveryFeePaise: number;
  deliveryFeeInr: number;
  deliveryFeeRule: string;
  taxPaise: number;
  taxInr: number;
  taxRatePercent: number;
  discountPaise: number;
  discountInr: number;
  discountNote: string;
  totalPaise: number;
  totalInr: number;
  totalFormatted: string;
  budget: {
    budgetPaise: number;
    budgetInr: number;
    withinBudget: boolean;
    overBudgetByPaise: number;
    overBudgetByInr: number;
  };
}

export interface CartItemView {
  id: string;
  dishId: string;
  dishName: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
  isAvailable: boolean;
  quantity: number;
  unitPricePaise: number;
  unitPriceInr: number;
  lineTotalPaise: number;
  lineTotalInr: number;
  priceChangedFromCart: boolean;
  safety: {
    allowed: boolean;
    reasonCode?: string;
    message?: string;
    allergenStatus: "verified_safe" | "conflict" | "unknown_metadata";
  };
}

export interface CartView {
  id: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
  } | null;
  items: CartItemView[];
  itemCount: number;
  totalQuantity: number;
  eta: EtaEstimate | null;
  pricing: PricingBreakdown;
  warnings: Array<{ code: string; message: string; dishId?: string }>;
  updatedAt: string | null;
}

export interface OrderPreviewResult {
  confirmationId: string;
  expiresAt: string;
  orderPlaced: false;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    openHours: string;
    isOpen: boolean;
  };
  deliveryAddress: string;
  city: string;
  notes: string | null;
  items: Array<{
    dishId: string;
    dishName: string;
    vegType: DishVegType;
    allergens: string[];
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
  pricing: PricingBreakdown;
  eta: EtaEstimate;
}

export interface OrderStatusHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface OrderSummaryView {
  id: string;
  orderNumber: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  city: string;
  totalPaise: number;
  totalInr: number;
  totalFormatted: string;
  etaMinutes: number | null;
  estimatedDeliveryAt: string | null;
  itemCount: number;
  placedVia: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetailView extends OrderSummaryView {
  confirmationId: string | null;
  deliveryAddress: string;
  notes: string | null;
  subtotalPaise: number;
  deliveryFeePaise: number;
  taxPaise: number;
  discountPaise: number;
  cancelledAt: string | null;
  cancellationReason: string | null;
  isLiveTracking: false;
  trackingNote: string;
  cancellable: boolean;
  nextStatus: OrderStatus | null;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    vegType: DishVegType;
    allergens: string[];
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
  statusHistory: OrderStatusHistoryEntry[];
}
