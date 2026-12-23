/** Currency choices supported by Settings, with the symbol used consistently on every device. */
export const CURRENCY_SYMBOLS = {
  ZAR: 'R',
  BWP: 'P',
  KES: 'KSh',
  NGN: '₦',
  TZS: 'TSh',
  UGX: 'USh',
  USD: '$',
  EUR: '€',
  GBP: '£',
} as const;
export const CURRENCIES = Object.keys(CURRENCY_SYMBOLS);
export const DEFAULT_CURRENCY = 'ZAR';

type SupportedCurrency = keyof typeof CURRENCY_SYMBOLS;

function supported(code: string): code is SupportedCurrency {
  return Object.prototype.hasOwnProperty.call(CURRENCY_SYMBOLS, code);
}

/** Mobile/older devices may have saved a symbol (e.g. R) rather than the ISO code. */
export function currencyCode(currency?: string | null): string {
  const value = currency?.trim().toUpperCase() ?? '';
  const legacy = CURRENCIES.find(
    (code) => CURRENCY_SYMBOLS[code as SupportedCurrency].toUpperCase() === value,
  );
  return legacy ?? (/^[A-Z]{3}$/.test(value) ? value : DEFAULT_CURRENCY);
}

export function currencySymbol(currency?: string | null): string {
  const code = currencyCode(currency);
  return supported(code) ? CURRENCY_SYMBOLS[code] : code;
}

const amounts = new Intl.NumberFormat('en', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Display only: no exchange-rate conversion, and preserve the numeric value and cents. */
export function formatMoney(amount: number, currency?: string | null): string {
  const code = currencyCode(currency);
  const prefix = supported(code) ? CURRENCY_SYMBOLS[code] : `${code} `;
  return `${amount < 0 ? '-' : ''}${prefix}${amounts.format(Math.abs(amount))}`;
}
