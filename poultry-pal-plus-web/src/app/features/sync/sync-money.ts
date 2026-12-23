import { formatMoney } from '../../shared/format/money';
import { SyncEntityType } from '../../data/models/sync-api';

const MONEY_FIELDS = new Set([
  'amount',
  'pricePerUnit',
  'salePricePerDozen',
  'salePricePerChicken',
  'totalSaleAmount',
]);

export function displaySyncNumber(field: string, value: number, currency?: string | null): string {
  return MONEY_FIELDS.has(field) ? formatMoney(value, currency) : value.toLocaleString();
}

/** Rebuild monetary labels from the original numeric record/operation, not a stored display string. */
export function syncRecordLabel(
  type: SyncEntityType,
  record: Readonly<Record<string, unknown>> | null | undefined,
  fallback: string,
  currency?: string | null,
): string {
  if (type !== 'SALE' && type !== 'EXPENSE') return fallback;
  if (!record) return type === 'SALE' ? 'Sale' : 'Expense';

  const number = (field: string) =>
    typeof record[field] === 'number' ? (record[field] as number) : 0;
  const text = (field: string) =>
    typeof record[field] === 'string' ? (record[field] as string) : '';
  if (type === 'EXPENSE') {
    return [
      'Expense',
      text('expenseType'),
      typeof record['amount'] === 'number' ? formatMoney(number('amount'), currency) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const amount =
    typeof record['totalSaleAmount'] === 'number'
      ? number('totalSaleAmount')
      : number('quantitySold') * number('pricePerUnit') ||
        number('numberOfDozensSold') * number('salePricePerDozen') ||
        number('numberOfChickensSold') * number('salePricePerChicken');
  return ['Sale', text('additionalInfo'), formatMoney(amount, currency)]
    .filter(Boolean)
    .join(' · ');
}
