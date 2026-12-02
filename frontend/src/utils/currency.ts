/**
 * ACADEX Monetary Formatting & Integer Minor-Unit (Cents) Arithmetic
 * Avoids IEEE-754 floating-point drift on balances, fee totals, and receipts.
 */

export interface CurrencyConfig {
  code?: string;
  symbol?: string;
  decimals?: number;
  locale?: string;
}

const DEFAULT_SYMBOLS: Record<string, string> = {
  USD: '$',
  ZWG: 'ZiG ',
  ZiG: 'ZiG ',
  ZAR: 'R',
  GBP: '£',
  EUR: '€',
  BWP: 'P',
  KES: 'KSh ',
};

/**
 * Convert a decimal amount into integer minor units (cents) for exact client arithmetic.
 */
export function toMinorUnits(amount: number | string | null | undefined, decimals = 2): number {
  const num = typeof amount === 'string' ? parseFloat(amount.replace(/,/g, '')) : Number(amount);
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((num + Number.EPSILON) * factor);
}

/**
 * Convert integer minor units (cents) back to a decimal number.
 */
export function fromMinorUnits(minorUnits: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return minorUnits / factor;
}

/**
 * Sum monetary amounts accurately using integer minor-unit arithmetic.
 */
export function sumCurrency(amounts: Array<number | string | null | undefined>, decimals = 2): number {
  const totalMinor = amounts.reduce<number>((acc, val) => acc + toMinorUnits(val, decimals), 0);
  return fromMinorUnits(totalMinor, decimals);
}

/**
 * Subtract two monetary values accurately using integer minor-unit arithmetic.
 */
export function subtractCurrency(a: number | string | null | undefined, b: number | string | null | undefined, decimals = 2): number {
  return fromMinorUnits(toMinorUnits(a, decimals) - toMinorUnits(b, decimals), decimals);
}

/**
 * Formats a numeric amount consistently using the school's currency symbol, thousands separator,
 * and fixed decimal places.
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  configOrCode: string | CurrencyConfig = 'USD'
): string {
  const cfg: CurrencyConfig = typeof configOrCode === 'string' ? { code: configOrCode } : configOrCode;
  const code = (cfg.code || 'USD').trim();
  const decimals = cfg.decimals ?? 2;
  const symbol = cfg.symbol ?? DEFAULT_SYMBOLS[code] ?? `${code} `;
  const minor = toMinorUnits(amount, decimals);
  const value = fromMinorUnits(Math.abs(minor), decimals);
  const formatted = value.toLocaleString(cfg.locale || 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return minor < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

