import { CURRENCY_SYMBOLS, currencyCode, currencySymbol, formatMoney } from './money';

describe('selected currency formatting', () => {
  for (const [code, symbol] of Object.entries(CURRENCY_SYMBOLS)) {
    it(`uses the Settings symbol for ${code}`, () => {
      expect(currencySymbol(code)).toBe(symbol);
      expect(formatMoney(100, code)).toBe(`${symbol}100.00`);
      expect(formatMoney(-1234.5, code)).toBe(`-${symbol}1,234.50`);
    });
  }

  it('uses the default ZAR for missing settings and supports legacy symbols', () => {
    expect(formatMoney(3, null)).toBe('R3.00');
    expect(formatMoney(0, '')).toBe('R0.00');
    expect(formatMoney(1234.5, ' R ')).toBe('R1,234.50');
    expect(currencyCode('KSh')).toBe('KES');
    expect(currencyCode('zar')).toBe('ZAR');
    expect(formatMoney(12.5, 'CAD')).toBe('CAD 12.50');
  });
});
