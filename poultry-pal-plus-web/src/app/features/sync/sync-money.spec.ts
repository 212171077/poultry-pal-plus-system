import { displaySyncNumber, syncRecordLabel } from './sync-money';

describe('Sync Center monetary displays', () => {
  it('uses the selected symbol in an existing queued operation without changing stored labels', () => {
    const payload = { quantitySold: 2, pricePerUnit: 50, additionalInfo: 'Buyer' };
    expect(syncRecordLabel('SALE', payload, 'Sale · Buyer · 100', 'ZAR')).toBe(
      'Sale · Buyer · R100.00',
    );
    expect(syncRecordLabel('SALE', payload, 'Sale · Buyer · 100', 'GBP')).toBe(
      'Sale · Buyer · £100.00',
    );
    expect(syncRecordLabel('EXPENSE', { expenseType: 'Feed Costs', amount: 30 }, '', 'USD')).toBe(
      'Expense · Feed Costs · $30.00',
    );
    expect(syncRecordLabel('MORTALITY', {}, 'Mortality · 2', 'USD')).toBe('Mortality · 2');
  });

  it('formats only prices in conflict comparisons, not quantities', () => {
    expect(displaySyncNumber('pricePerUnit', 7, 'ZAR')).toBe('R7.00');
    expect(displaySyncNumber('quantitySold', 7, 'ZAR')).toBe('7');
  });
});
