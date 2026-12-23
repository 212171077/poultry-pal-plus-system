import { LocalEggRecord } from '../../data/models/local';
import { reportTables } from './report-tables';

describe('egg production exports', () => {
  it('includes loose eggs without counting them as boxes', () => {
    const record = {
      coopId: 'layers',
      createdDate: '2026-12-23T10:00:00.000Z',
      eggSize: 'Large',
      syncStatus: 'synced' as const,
      version: 1,
    };
    const eggs: LocalEggRecord[] = [
      { ...record, id: 'boxed', boxSize: '30 Eggs Box', numberOfBoxes: 4, totalEggs: 120 },
      { ...record, id: 'loose', boxSize: 'Loose eggs', numberOfBoxes: 7, totalEggs: 7 },
    ];
    const tables = reportTables(
      { coops: [], sales: [], expenses: [], mortalities: [], eggRecords: eggs },
      [],
      { from: new Date('2026-12-22'), to: new Date('2026-12-24') },
    );
    const table = tables.find((t) => t.name === 'Egg production')!;
    expect(table.rows[0].slice(3)).toEqual(['30 Eggs Box', 4, 120]);
    expect(table.rows[1].slice(3)).toEqual(['Loose eggs', 0, 7]);
  });
});

describe('monetary export columns', () => {
  it('labels currency but keeps amounts as numeric cells for calculations', () => {
    const tables = reportTables(
      { coops: [], sales: [], expenses: [], mortalities: [], eggRecords: [] },
      [],
      { from: new Date('2026-12-22'), to: new Date('2026-12-24') },
      'GBP',
    );
    expect(tables[0].headers).toContain('Sales (GBP)');
    expect(tables[1].headers).toContain('Price per unit (GBP)');
    expect(tables[2].headers).toContain('Amount (GBP)');
    expect(tables[0].money).toEqual({ currency: 'GBP', columns: [3, 4, 5] });
    expect(tables[3].money).toBeUndefined();
  });
});
