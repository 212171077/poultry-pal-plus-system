# Weekly farm reports (web and backend)

Weekly reports use the existing sale records, not egg-packaging/production records.
The Flutter app remains frozen; these additive v1 endpoints do not change any existing
mobile contracts. Flutter can consume the new endpoints when the owner lifts the freeze.

## Workflow

Open **Reports → Reports and sharing → Weekly reports** in the web PWA. The current
SAST week is generated/refreshed on entry while online; offline, a saved current-week
report is shown if available. Expand Filters to choose older weeks, chicken types and
coops. Both the preview and exported PNG use the selected app theme.
The farm owner sees all coops and may filter by Layers, Broilers and individual coops.
A worker (including a non-owner manager) only sees coops currently assigned to their
account, and combines selected coops of one chicken type at a time. Both can download
a high-resolution PNG or share the same image via the platform share menu (select
WhatsApp when available). On browsers without file sharing, the button downloads
the image for attaching in WhatsApp. No WhatsApp message is sent automatically.

The image lists the included coops, type, dates, sales, paid sales, pending payments,
eggs/chickens sold and the signed-in user's name and card-generation timestamp.
The owner can also see layer and broiler sales subtotals when viewing the whole farm.
Payment status is the status of the week's sales **when the snapshot was generated**,
not a measurement of the cash collected in the week. Missing legacy payment statuses
are reported separately. Partial payments have not been introduced.

## Snapshot and history

- Business period: Monday 00:00 through the following Monday 00:00 (exclusive),
  Africa/Johannesburg. Filter by sale date, not record-creation or sync time.
- Automatic Sunday 18:00 SAST snapshot, provisional until the week ends. Monday 00:05
  closes the prior week; the daily recovery job creates a missing report if needed.
- Generate/refresh a selected Monday while online, including older periods from
  retained data. Refresh pushes this device's pending operations first; late entries
  from another device need to sync before refreshing. Historical reconstruction uses
  the currently retained records/payment status, not an invented historical status.
- Use one MongoDB document per farm/week in `weekly_farm_reports`, with coop/type
  rows, generation time, revision, provisional/reconstructed flags and previous
  revisions. Repeating a generation with unchanged rows and closure state is idempotent.
- Include current and archived coop sales; deduplicate by sale ID, preferring live
  rows, then newest archive. Calculate egg quantities from totalEggsSold, recognised
  packaging, or legacy dozens.
- History reads are paginated. The PWA caches server-authorised snapshots in a new
  Dexie version and scopes them to the current account/farm and known assignments.
  Offline reports are marked as cached and may miss unsynced activity; sign-out clears
  local data. Server-side checks enforce current assignments for online requests.
- Farm deletion removes the new report collection's documents for that farm.

## API

All endpoints derive farm and coop scope from the authenticated principal, and return
the existing `{success,message,data}` envelope. No client-supplied farm ID is accepted.

- `GET /api/v1/farm/weekly-reports?page=0&size=26` → `{reports,hasMore}`, newest first
- `GET /api/v1/farm/weekly-reports/{weekStart}` → one snapshot, weekStart ISO Monday
- `POST /api/v1/farm/weekly-reports/{weekStart}/refresh` → create/update the selected week

Snapshot fields: weekStart, weekEnd, farmName, generatedAt, revision, provisional,
reconstructed, and coops. Each coop row contains coopId, coopName, coopType, totalSales,
paidSales, pendingPayments, unknownPayments, eggsSold, chickensSold.

## Tests

- Backend `WeeklyFarmReportServiceTest` verifies date boundaries, legacy packaging,
  archival deduplication, zero weeks, permissions and idempotent closure.
- `WeeklyFarmReportControllerTest` exercises the endpoint with MockMvc and repository
  test doubles, including access isolation, malformed week and missing assignments.
- `AdminFarmServiceTest` verifies deletion cascades to weekly reports.
- Angular model unit tests verify cents-based totals, owner/worker filtering and SAST.
- Playwright `e2e/weekly-reports.spec.ts` covers both desktop and phone viewports using
  the isolated mock server: filtering, share/download, old weeks and offline cache.
  PNGs are real exports of the screen's SVG, not fabricated screenshots.
