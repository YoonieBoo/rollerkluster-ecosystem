// Withholding tax on creator fees (Thailand, services: 3%). Shared by the
// server balance and the receipts the creator sees.

export const WITHHOLDING_TAX_RATE = 0.03;
export const MIN_WITHDRAWAL = 100;

export function splitTax(amount: number) {
  const withholdingTax = Math.round(amount * WITHHOLDING_TAX_RATE * 100) / 100;
  return { withholdingTax, net: Math.round((amount - withholdingTax) * 100) / 100 };
}
