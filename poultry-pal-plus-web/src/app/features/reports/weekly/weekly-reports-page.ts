import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { ConnectivityService } from '../../../core/network/connectivity.service';
import { ApiError } from '../../../core/http/api-error';
import { SyncStatusService } from '../../../core/sync/sync-status.service';
import { liveSignal } from '../../../data/db/live-signal';
import { FarmContextRepository } from '../../../data/repositories/repositories';
import { WeeklyReportRepository } from '../../../data/repositories/weekly-report-repository';
import { SyncEngine } from '../../../data/sync/sync-engine';
import {
  ReportType,
  WeeklyCoopTotals,
  WeeklyReport,
  currentWeek,
  mondayOf,
  scopeReport,
  weekLabel,
} from '../../../data/models/weekly-report';
import { DEFAULT_CURRENCY, formatMoney } from '../../../shared/format/money';
import { DateField } from '../../../shared/ui/date-field/date-field';
import { PageHeader } from '../../../shared/ui/page-header/page-header';
import { WeeklyCardModel, WeeklyReportCard } from './weekly-report-card';

@Component({
  selector: 'app-weekly-reports',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    PageHeader,
    DateField,
    WeeklyReportCard,
  ],
  templateUrl: './weekly-reports-page.html',
  styleUrl: './weekly-reports-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class WeeklyReportsPage {
  private readonly auth = inject(AuthService);
  private readonly repository = inject(WeeklyReportRepository);
  private readonly context = inject(FarmContextRepository);
  private readonly sync = inject(SyncEngine);
  protected readonly status = inject(SyncStatusService);
  protected readonly connection = inject(ConnectivityService);

  protected readonly owner = computed(() => this.auth.user()?.farmOwner === true);
  protected readonly current = currentWeek();
  protected readonly week = signal(this.current);
  protected readonly type = signal<ReportType>('ALL');
  protected readonly selected = signal<readonly string[] | null>(null);
  protected readonly busy = signal(false);
  protected readonly filtersOpen = signal(false);
  protected readonly error = signal('');
  protected readonly cached = signal(false);
  protected readonly hasMore = signal(false);
  private page = 0;
  private readonly reports = signal<readonly WeeklyReport[]>([]);
  private readonly settings = liveSignal(() => this.context.settings());
  protected readonly currency = computed(() => this.settings()?.currency || DEFAULT_CURRENCY);
  protected readonly loaded = signal(false);
  protected readonly customWeek = computed(
    () =>
      this.week() !== this.current &&
      !this.history().some((item) => item.weekStart === this.week()),
  );

  protected readonly history = computed(() =>
    this.reports().map(({ weekStart, weekEnd }) => ({
      weekStart,
      label: weekLabel(weekStart, weekEnd),
    })),
  );
  private readonly report = computed(() => {
    const user = this.auth.user();
    const report = this.reports().find((item) => item.weekStart === this.week());
    return report && user ? scopeReport(report, user) : null;
  });
  protected readonly types = computed<readonly ReportType[]>(() => {
    const coops = this.report()?.coops ?? [];
    const types: ReportType[] = [];
    if (this.owner()) types.push('ALL');
    if (coops.some(({ coopType }) => coopType === 'LAYERS')) types.push('LAYERS');
    if (coops.some(({ coopType }) => coopType === 'BROILER')) types.push('BROILER');
    return types;
  });
  protected readonly effectiveType = computed(() => {
    const types = this.types();
    return types.includes(this.type())
      ? this.type()
      : (types[0] ?? (this.owner() ? 'ALL' : 'LAYERS'));
  });
  protected readonly coopOptions = computed(() =>
    (this.report()?.coops ?? []).filter(
      (row) => this.effectiveType() === 'ALL' || row.coopType === this.effectiveType(),
    ),
  );
  protected readonly chosen = computed(() => {
    const available = this.coopOptions().map((row) => this.key(row));
    return this.selected() === null
      ? available
      : available.filter((id) => this.selected()?.includes(id));
  });
  // The bulk option belongs to the UI only, never to the actual coop IDs.
  protected readonly allCoopsKey = '__all_coops__';
  protected readonly allCoopsLabel = computed(() =>
    this.owner() ? 'All coops' : 'All assigned coops',
  );
  private readonly allCoopsSelected = computed(
    () => this.coopOptions().length > 0 && this.chosen().length === this.coopOptions().length,
  );
  protected readonly coopSelection = computed(() =>
    this.allCoopsSelected() ? [this.allCoopsKey, ...this.chosen()] : this.chosen(),
  );
  protected readonly coopSummary = computed(() => {
    const rows = this.rows();
    if (this.allCoopsSelected()) return this.allCoopsLabel();
    return rows.length === 1 ? rows[0].coopName : `${rows.length} coops selected`;
  });
  protected readonly rows = computed(() =>
    this.coopOptions().filter((row) => this.chosen().includes(this.key(row))),
  );
  protected readonly unsynced = computed(
    () => this.status.pendingCount() > 0 || this.status.failedCount() > 0,
  );
  protected readonly card = computed<WeeklyCardModel | null>(() => {
    const report = this.report();
    const rows = this.rows();
    const user = this.auth.user();
    if (!report || !rows.length || !user) return null;
    return {
      report,
      rows,
      type: this.effectiveType(),
      scope:
        rows.length === 1
          ? rows[0].coopName
          : rows.length === this.coopOptions().length
            ? `All ${rows.length} ${this.owner() ? 'coops' : 'assigned coops'}`
            : `${rows.length} selected coops`,
      generator: this.auth.displayName() || 'Farm user',
      cardGeneratedAt: new Date(),
      currency: this.currency(),
      cached: this.cached() || !this.connection.online(),
      unsynced: this.unsynced(),
    };
  });

  constructor() {
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    await this.load();
    if (this.connection.online() && !this.error()) {
      await this.refresh();
    }
    this.loaded.set(true);
  }

  protected toggleFilters(): void {
    this.filtersOpen.update((open) => !open);
  }

  protected key(row: WeeklyCoopTotals): string {
    return `${row.coopId}:${row.coopType}`;
  }

  protected label(type: ReportType): string {
    return type === 'ALL' ? 'Entire farm' : type === 'LAYERS' ? 'Layers' : 'Broilers';
  }

  protected selectWeek(week: string): void {
    this.week.set(week);
    this.selected.set(null);
  }

  protected selectDate(date: string): void {
    const week = mondayOf(date);
    if (week && week <= this.current) this.selectWeek(week);
  }

  protected selectType(type: ReportType): void {
    this.type.set(type);
    this.selected.set(null);
  }

  protected selectCoops(keys: readonly string[]): void {
    const chosen = this.coopOptions()
      .map((row) => this.key(row))
      .filter((id) => keys.includes(id));
    const allOptionSelected = keys.includes(this.allCoopsKey);
    // Toggling the bulk option selects/clears all. Toggling one coop while all
    // are selected removes that coop and the UI-only bulk option.
    if (!this.allCoopsSelected() && allOptionSelected) {
      this.selected.set(null);
    } else if (this.allCoopsSelected() && !allOptionSelected) {
      this.selected.set([]);
    } else {
      this.selected.set(chosen.length === this.coopOptions().length ? null : chosen);
    }
  }

  protected async load(more = false): Promise<void> {
    const user = this.auth.user();
    if (!user || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const next = more ? this.page + 1 : 0;
      const history = await this.repository.history(user, next);
      if (this.auth.user()?.id !== user.id) return;
      this.page = next;
      this.cached.set(history.cached);
      this.hasMore.set(history.hasMore);
      this.merge(history.reports, more);
    } catch (error) {
      this.error.set(ApiError.from(error).message);
      if (!more) this.reports.set([]);
    } finally {
      this.busy.set(false);
    }
  }

  protected async refresh(): Promise<void> {
    const user = this.auth.user();
    if (!user || this.busy() || !this.connection.online()) return;
    this.busy.set(true);
    this.error.set('');
    const week = this.week();
    try {
      // Attempt to include the worker's pending sales before requesting the server snapshot.
      await this.sync.syncNow();
      const report = await this.repository.refresh(user, week);
      if (this.auth.user()?.id !== user.id) return;
      this.merge([report], true);
      this.cached.set(false);
    } catch (error) {
      this.error.set(ApiError.from(error).message);
    } finally {
      this.busy.set(false);
    }
  }

  private merge(reports: readonly WeeklyReport[], append: boolean): void {
    const indexed = new Map(
      (append ? this.reports() : []).map((report) => [report.weekStart, report]),
    );
    reports.forEach((report) => indexed.set(report.weekStart, report));
    this.reports.set([...indexed.values()].sort((a, b) => b.weekStart.localeCompare(a.weekStart)));
  }

  protected money(value: number): string {
    return formatMoney(value, this.currency());
  }
  protected readonly period = computed(() => weekLabel(this.week()));
}
