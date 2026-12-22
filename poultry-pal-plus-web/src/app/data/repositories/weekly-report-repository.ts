import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ApiError, unwrapApi } from '../../core/http/api-error';
import { ApiResponse } from '../../core/http/api-response';
import { APP_CONFIG } from '../../core/config/app-config';
import { ConnectivityService } from '../../core/network/connectivity.service';
import { APP_DB } from '../db/app-db';
import { LocalUser } from '../models/local';
import { currentUser } from '../sync/local-store';
import { WeeklyReport, WeeklyReportHistory, scopeReport } from '../models/weekly-report';

export interface HistoryResult extends WeeklyReportHistory {
  readonly cached: boolean;
}

/** Read-only offline snapshots are isolated per account/farm and wiped on sign-out. */
@Injectable({ providedIn: 'root' })
export class WeeklyReportRepository {
  private readonly db = inject(APP_DB);
  private readonly http = inject(HttpClient);
  private readonly connection = inject(ConnectivityService);
  private readonly base = `${inject(APP_CONFIG).apiBaseUrl}/v1/farm/weekly-reports`;

  async history(user: LocalUser, page = 0): Promise<HistoryResult> {
    if (!this.connection.online()) return this.cached(user);
    try {
      const data = await unwrapApi(
        this.http.get<ApiResponse<WeeklyReportHistory>>(this.base, {
          params: { page, size: 26 },
        }),
      );
      if (!data) throw new ApiError('server', 200, 'No weekly report data returned');
      const reports = data.reports.map((report) => scopeReport(report, user));
      await Promise.all(reports.map((report) => this.cache(user, report)));
      return { reports, hasMore: data.hasMore, cached: false };
    } catch (error) {
      const api = ApiError.from(error);
      if (api.kind === 'network') return this.cached(user);
      // Don't fall back to private cached data if authorisation failed.
      throw api;
    }
  }

  async refresh(user: LocalUser, week: string): Promise<WeeklyReport> {
    const data = await unwrapApi(
      this.http.post<ApiResponse<WeeklyReport>>(
        `${this.base}/${encodeURIComponent(week)}/refresh`,
        {},
      ),
    );
    if (!data) throw new ApiError('server', 200, 'No weekly report returned');
    const report = scopeReport(data, user);
    await this.cache(user, report);
    return report;
  }

  private scope(user: LocalUser): string {
    return `${user.id}:${user.farmId ?? ''}`;
  }

  private async cached(user: LocalUser): Promise<HistoryResult> {
    const records = await this.db.weeklyReportCache
      .where('scope')
      .equals(this.scope(user))
      .toArray();
    return {
      reports: records
        .map(({ report }) => scopeReport(report, user))
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
      hasMore: false,
      cached: true,
    };
  }

  private async cache(user: LocalUser, report: WeeklyReport): Promise<void> {
    const scope = this.scope(user);
    await this.db.transaction('rw', this.db.users, this.db.weeklyReportCache, async () => {
      const signedIn = await currentUser(this.db);
      if (!signedIn || this.scope(signedIn) !== scope) return;
      await this.db.weeklyReportCache.put({
        id: `${scope}:${report.weekStart}`,
        scope,
        report: scopeReport(report, signedIn),
      });
    });
  }
}
