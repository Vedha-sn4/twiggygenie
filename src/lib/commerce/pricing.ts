import {
  calculateLineTotalPaise,
  formatInrFromPaise,
  paiseToRupees,
} from "@/lib/utils/money";
import type { PricingBreakdown } from "@/types/domain";

/**
 * Central deterministic pricing policy (all values in integer paise).
 * Zero floating-point arithmetic is performed anywhere in this engine.
 */
export const DELIVERY_FEE_THRESHOLD_PAISE = 49_900; // ₹499
export const STANDARD_DELIVERY_FEE_PAISE = 3_900;   // ₹39
export const GST_TAX_RATE_PERCENT = 5;              // 5% restaurant GST

export interface PricedLineInput {
  unitPricePaise: number;
  quantity: number;
}

/**
 * Exact integer-half-up GST computation: floor((subtotal * rate + 50) / 100)
 */
export function calculateTaxPaise(
  subtotalPaise: number,
  ratePercent: number = GST_TAX_RATE_PERCENT
): number {
  if (!Number.isInteger(subtotalPaise) || subtotalPaise < 0) {
    throw new Error("Subtotal must be a non-negative integer in paise");
  }
  if (!Number.isInteger(ratePercent) || ratePercent < 0 || ratePercent > 100) {
    throw new Error("Tax rate must be an integer percentage between 0 and 100");
  }
  return Math.floor((subtotalPaise * ratePercent + 50) / 100);
}

export function calculateDeliveryFeePaise(subtotalPaise: number): {
  feePaise: number;
  rule: string;
} {
  if (subtotalPaise === 0) {
    return { feePaise: 0, rule: "Empty cart (₹0 delivery fee)" };
  }
  if (subtotalPaise >= DELIVERY_FEE_THRESHOLD_PAISE) {
    return {
      feePaise: 0,
      rule: "Free delivery on orders of ₹499 or more",
    };
  }
  return {
    feePaise: STANDARD_DELIVERY_FEE_PAISE,
    rule: "Standard ₹39 delivery fee on orders below ₹499",
  };
}

export function calculatePricingBreakdown(params: {
  lines: PricedLineInput[];
  budgetPaise: number;
}): PricingBreakdown {
  if (!Number.isInteger(params.budgetPaise) || params.budgetPaise < 0) {
    throw new Error("Budget must be a non-negative integer in paise");
  }

  let subtotalPaise = 0;
  for (const line of params.lines) {
    subtotalPaise += calculateLineTotalPaise(line.unitPricePaise, line.quantity);
  }

  const { feePaise: deliveryFeePaise, rule: deliveryFeeRule } =
    calculateDeliveryFeePaise(subtotalPaise);
  const taxPaise = calculateTaxPaise(subtotalPaise, GST_TAX_RATE_PERCENT);

  // Discounts are only applied when backed by real campaign/coupon data.
  const discountPaise = 0;
  const totalPaise = Math.max(0, subtotalPaise + deliveryFeePaise + taxPaise - discountPaise);

  const withinBudget = totalPaise <= params.budgetPaise;
  const overBudgetByPaise = withinBudget ? 0 : totalPaise - params.budgetPaise;

  return {
    currency: "INR",
    subtotalPaise,
    subtotalInr: paiseToRupees(subtotalPaise),
    deliveryFeePaise,
    deliveryFeeInr: paiseToRupees(deliveryFeePaise),
    deliveryFeeRule,
    taxPaise,
    taxInr: paiseToRupees(taxPaise),
    taxRatePercent: GST_TAX_RATE_PERCENT,
    discountPaise,
    discountInr: 0,
    discountNote: "No active promotions or coupon rules in current dataset",
    totalPaise,
    totalInr: paiseToRupees(totalPaise),
    totalFormatted: formatInrFromPaise(totalPaise),
    budget: {
      budgetPaise: params.budgetPaise,
      budgetInr: paiseToRupees(params.budgetPaise),
      withinBudget,
      overBudgetByPaise,
      overBudgetByInr: paiseToRupees(overBudgetByPaise),
    },
  };
}
