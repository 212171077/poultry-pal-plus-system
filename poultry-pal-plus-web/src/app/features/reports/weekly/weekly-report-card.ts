import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ThemeService } from '../../../core/theme/theme.service';
import { downloadBlob, fileSafe } from '../../../shared/export/table-export';
import { formatMoney } from '../../../shared/format/money';
import {
  ReportType,
  WeeklyCoopTotals,
  WeeklyReport,
  sumWeekly,
  weekLabel,
} from '../../../data/models/weekly-report';

export interface WeeklyCardModel {
  readonly report: WeeklyReport;
  readonly rows: readonly WeeklyCoopTotals[];
  readonly type: ReportType;
  readonly scope: string;
  readonly generator: string;
  readonly cardGeneratedAt: Date;
  readonly currency: string;
  readonly cached: boolean;
  readonly unsynced: boolean;
}

/** The preview itself is an SVG; the exact same vector is exported as a high-resolution PNG. */
@Component({
  selector: 'app-weekly-report-card',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './weekly-report-card.html',
  styleUrl: './weekly-report-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeeklyReportCard {
  readonly model = input.required<WeeklyCardModel>();
  private readonly theme = inject(ThemeService);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('reportSvg');
  private readonly png = signal<File | null>(null);
  protected readonly ready = computed(() => this.png() !== null);
  protected readonly exportError = signal('');
  protected readonly shareMessage = signal('');
  protected readonly totals = computed(() => sumWeekly(this.model().rows));
  protected readonly period = computed(() =>
    weekLabel(this.model().report.weekStart, this.model().report.weekEnd),
  );
  protected readonly typeName = computed(() =>
    this.model().type === 'ALL'
      ? 'Entire farm'
      : this.model().type === 'LAYERS'
        ? 'Layers'
        : 'Broilers',
  );
  protected readonly paidPercent = computed(() => {
    const { paidSales, totalSales } = this.totals();
    return totalSales > 0
      ? Math.max(0, Math.min(100, Math.round((100 * paidSales) / totalSales)))
      : 0;
  });
  protected readonly note = computed(() => {
    const model = this.model();
    if (model.cached || model.unsynced) return 'Saved data • Some changes may not be synced';
    if (model.report.provisional) return 'Provisional • Week is still in progress';
    if (model.report.reconstructed) return 'Reconstructed from retained sale records';
    return 'Payment status at the time of the report';
  });
  protected readonly reportUpdated = computed(() => this.date(this.model().report.generatedAt));
  protected readonly generatedAt = computed(() => this.date(this.model().cardGeneratedAt));
  protected readonly unknown = computed(() => this.totals().unknownPayments !== 0);
  protected readonly scopeLines = computed(() => {
    const names = [...new Set(this.model().rows.map((row) => row.coopName))];
    const lines: string[] = [];
    for (const name of names) {
      const last = lines.at(-1);
      if (last && last.length + name.length + 3 <= 60) {
        lines[lines.length - 1] = last + ' · ' + name;
      } else {
        lines.push(name);
      }
    }
    return lines;
  });
  protected readonly scopeHeight = computed(() => 42 + this.scopeLines().length * 23);
  protected readonly byType = computed(() => ({
    layers: sumWeekly(this.model().rows.filter((row) => row.coopType === 'LAYERS')),
    broilers: sumWeekly(this.model().rows.filter((row) => row.coopType === 'BROILER')),
  }));
  protected readonly typeHeight = computed(() => (this.model().type === 'ALL' ? 90 : 0));
  protected readonly footerOffset = computed(() => this.typeHeight() + (this.unknown() ? 50 : 0));
  protected readonly height = computed(() => 1000 + this.scopeHeight() + this.footerOffset());

  constructor() {
    let generation = 0;
    afterRenderEffect(() => {
      const model = this.model();
      this.theme.preference();
      this.theme.isDark();
      const svg = this.svg()?.nativeElement;
      if (!svg) return;
      const request = ++generation;
      this.png.set(null);
      this.exportError.set('');
      this.shareMessage.set('');
      const filename = `${fileSafe(model.report.farmName)}-weekly-${model.report.weekStart}-${model.type.toLowerCase()}.png`;
      void svgToPng(svg, filename)
        .then((file) => {
          if (generation === request) this.png.set(file);
        })
        .catch(() => {
          if (generation === request)
            this.exportError.set('Could not prepare the image. Try another report or reload.');
        });
    });
  }

  protected money(value: number): string {
    return formatMoney(value, this.model().currency);
  }

  protected count(value: number): string {
    return value.toLocaleString('en-ZA');
  }

  protected fitted(text: string, standard: number, maxChars: number, minimum = 14): number {
    return Math.max(minimum, Math.min(standard, (standard * maxChars) / Math.max(1, text.length)));
  }

  private date(value: string | Date): string {
    return new Intl.DateTimeFormat('en-ZA', {
      timeZone: 'Africa/Johannesburg',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(value));
  }

  protected download(): void {
    const file = this.png();
    if (file) downloadBlob(file, file.name);
  }

  protected async share(): Promise<void> {
    const file = this.png();
    if (!file) return;
    const data = { files: [file], title: 'Weekly farm report' };
    if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    downloadBlob(file, file.name);
    this.shareMessage.set('Image downloaded. Attach it to your WhatsApp conversation.');
  }
}

/** Resolve the inherited palette into the cloned SVG before drawing it off-document. */
export async function svgToPng(svg: SVGSVGElement, filename: string): Promise<File> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const [width, height] = [svg.viewBox.baseVal.width, svg.viewBox.baseVal.height];
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const sourceElements = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const cloneElements = [clone, ...Array.from(clone.querySelectorAll('*'))];
  // Computed fill/stroke resolves nested variables and color-scheme on the live SVG.
  for (const [index, element] of cloneElements.entries()) {
    for (const name of ['fill', 'stroke']) {
      if (element.getAttribute(name)?.includes('var(')) {
        element.setAttribute(name, getComputedStyle(sourceElements[index]).getPropertyValue(name));
      }
    }
  }
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml;charset=utf-8',
    }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG unavailable');
    return new File([blob], filename, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
