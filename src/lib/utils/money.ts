/**
 * Exact integer-paise monetary helpers.
 * Never perform floating-point arithmetic for cart totals, taxes, or order calculations.
 */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new Error(`Invalid rupee amount: ${rupees}`);
  }
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  if (!Number.isInteger(paise)) {
    throw new Error(`Paise must be an integer, got: ${paise}`);
  }
  return paise / 100;
}

export function formatInrFromPaise(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const rem = Math.abs(paise % 100);
  const formattedRupees = new Intl.NumberFormat("en-IN").format(rupees);
  if (rem === 0) {
    return `₹${formattedRupees}`;
  }
  return `₹${formattedRupees}.${String(rem).padStart(2, "0")}`;
}

export function calculateLineTotalPaise(unitPricePaise: number, quantity: number): number {
  if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new Error("Unit price must be a non-negative integer in paise");
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive integer");
  }
  return unitPricePaise * quantity;
}
