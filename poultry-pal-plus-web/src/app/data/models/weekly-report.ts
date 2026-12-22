import { CoopType, LocalUser } from './local';

/** Server-side snapshots are scoped to the signed-in caller by the v1 API. */
export interface WeeklyCoopTotals {
  readonly coopId: string;
  readonly coopName: string;
  readonly coopType: CoopType;
  readonly totalSales: number;
  readonly paidSales: number;
  readonly pendingPayments: number;
  readonly unknownPayments: number;
  readonly eggsSold: number;
  readonly chickensSold: number;
}

export interface WeeklyReport {
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly farmName: string;
  readonly generatedAt: string;
  readonly revision: number;
  readonly provisional: boolean;
  readonly reconstructed: boolean;
  readonly coops: readonly WeeklyCoopTotals[];
}

export interface WeeklyReportHistory {
  readonly reports: readonly WeeklyReport[];
  readonly hasMore: boolean;
}

export interface WeeklyReportCacheEntry {
  readonly id: string;
  readonly scope: string;
  readonly report: WeeklyReport;
}

export type ReportType = CoopType | 'ALL';

export function scopeReport(report: WeeklyReport, user: LocalUser): WeeklyReport {
  const allowed = new Set(user.userCoopIds ?? []);
  return user.farmOwner
    ? report
    : { ...report, coops: report.coops.filter((row) => allowed.has(row.coopId)) };
}

/** Use the business timezone, independent of a traveller's browser timezone. */
export function currentWeek(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (key: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === key)?.value;
  const day = new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`);
  return mondayOf(day.toISOString().slice(0, 10));
}

export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(day.valueOf())) return '';
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function weekLabel(start: string, end?: string): string {
  const first = new Date(`${start}T00:00:00Z`);
  const last = end ? new Date(`${end}T00:00:00Z`) : new Date(first.valueOf() + 6 * 86400000);
  const fmt = (date: Date) =>
    new Intl.DateTimeFormat('en-ZA', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    }).format(date);
  return `${fmt(first)} – ${fmt(last)} ${last.getUTCFullYear()}`;
}

export function sumWeekly(rows: readonly WeeklyCoopTotals[]) {
  const monetary = (get: (row: WeeklyCoopTotals) => number) =>
    rows.reduce((sum, row) => sum + Math.round(get(row) * 100), 0) / 100;
  return {
    totalSales: monetary((row) => row.totalSales),
    paidSales: monetary((row) => row.paidSales),
    pendingPayments: monetary((row) => row.pendingPayments),
    unknownPayments: monetary((row) => row.unknownPayments),
    eggsSold: rows.reduce((total, row) => total + row.eggsSold, 0),
    chickensSold: rows.reduce((total, row) => total + row.chickensSold, 0),
  };
}
