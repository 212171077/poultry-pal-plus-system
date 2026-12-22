import { LocalUser } from './local';
import {
  WeeklyReport,
  currentWeek,
  mondayOf,
  scopeReport,
  sumWeekly,
  weekLabel,
} from './weekly-report';

const report: WeeklyReport = {
  weekStart: '2026-12-14',
  weekEnd: '2026-12-20',
  farmName: 'Farm',
  generatedAt: '2026-12-20T16:00:00Z',
  revision: 1,
  provisional: true,
  reconstructed: false,
  coops: [
    {
      coopId: 'layers',
      coopName: 'Layers',
      coopType: 'LAYERS',
      totalSales: 100.01,
      paidSales: 70.01,
      pendingPayments: 30,
      unknownPayments: 0,
      eggsSold: 120,
      chickensSold: 0,
    },
    {
      coopId: 'broilers',
      coopName: 'Broilers',
      coopType: 'BROILER',
      totalSales: 50.02,
      paidSales: 30.02,
      pendingPayments: 10,
      unknownPayments: 10,
      eggsSold: 0,
      chickensSold: 5,
    },
  ],
};

describe('weekly farm reports', () => {
  it('rounds money in cents and keeps egg and chicken totals distinct', () => {
    expect(sumWeekly(report.coops)).toEqual({
      totalSales: 150.03,
      paidSales: 100.03,
      pendingPayments: 40,
      unknownPayments: 10,
      eggsSold: 120,
      chickensSold: 5,
    });
  });

  it('limits workers to assigned coops, but exposes all for a farm owner', () => {
    const worker: LocalUser = { id: 'worker', userCoopIds: ['layers'], farmOwner: false };
    expect(scopeReport(report, worker).coops.map((row) => row.coopId)).toEqual(['layers']);
    expect(scopeReport(report, { ...worker, userCoopIds: [] }).coops).toEqual([]);
    expect(scopeReport(report, { ...worker, farmOwner: true }).coops).toEqual(report.coops);
  });

  it('uses Johannesburg Monday boundaries even at UTC Sunday night', () => {
    expect(currentWeek(new Date('2026-12-20T21:59:59Z'))).toBe('2026-12-14');
    expect(currentWeek(new Date('2026-12-20T22:00:00Z'))).toBe('2026-12-21');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('invalid')).toBe('');
    expect(weekLabel('2026-12-14')).toContain('20 Dec');
  });
});
