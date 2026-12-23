import {
  ApplicationRef,
  DOCUMENT,
  DestroyRef,
  Injectable,
  InjectionToken,
  NgZone,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { SyncStatusService } from '../sync/sync-status.service';
import { Toast } from '../../shared/ui/toast/toast.service';

const MIN_CHECK_GAP_MS = 15 * 60 * 1000;
export const UPDATE_IDLE_MS = 15_000;
const RELOAD_RETRY_MS = 1000;

export const APP_RELOAD = new InjectionToken<() => void>('App reload', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

// These screens have no inline draft workflows, or use reactive forms that expose dirty state.
// Production, admin, registration and report workflows can hold unsaved state outside forms;
// leave their updates pending until the user returns to an ordinary screen.
const SAFE_SCREEN =
  /^\/(dashboard|coops|sales|mortality|expenses|eggs|reminders|sync|settings|login)(\/|$)/;
const EDITABLE =
  'input:not([readonly]), textarea:not([readonly]), select, [contenteditable="true"], [role="combobox"]';

/** Downloads updates automatically, then reloads the entire app only at a safe idle moment. */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly swUpdate = inject(SwUpdate);
  private readonly snackBar = inject(Toast);
  private readonly document = inject(DOCUMENT);
  private readonly appRef = inject(ApplicationRef);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sync = inject(SyncStatusService);
  private readonly reload = inject(APP_RELOAD);
  private readonly updateState = signal<
    'checking' | 'current' | 'available' | 'unsupported' | 'error'
  >(this.swUpdate.isEnabled ? 'current' : 'unsupported');
  readonly state = this.updateState.asReadonly();

  private ready = false;
  private reloading = false;
  private stable = false;
  private lastInteraction = Date.now();
  private lastCheck = 0;
  private reloadTimer: number | undefined;
  private checkInFlight: Promise<void> | null = null;

  constructor() {
    if (!this.swUpdate.isEnabled) return;

    this.swUpdate.versionUpdates.pipe(takeUntilDestroyed()).subscribe((event) => {
      switch (event.type) {
        case 'VERSION_READY':
          this.markReady();
          break;
        case 'NO_NEW_VERSION_DETECTED':
          if (!this.ready) this.updateState.set('current');
          break;
        case 'VERSION_DETECTED':
          if (!this.ready) this.updateState.set('checking');
          break;
        case 'VERSION_INSTALLATION_FAILED':
          if (!this.ready) this.updateState.set('error');
          break;
      }
    });

    // A broken cached version is distinct from a normal update. Preserve the explicit recovery
    // action so the user can finish or copy anything that is still accessible first.
    this.swUpdate.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => {
      this.snackBar
        .open('The app needs to reload to keep working offline.', 'Reload', { duration: 0 })
        .onAction()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.reload());
    });

    const win = this.document.defaultView;
    if (!win) return;
    this.appRef.isStable.pipe(takeUntilDestroyed()).subscribe((stable) => {
      this.stable = stable;
    });

    // Never keep Angular unstable with polling (service worker registration depends on stability).
    // Browser timers can be throttled or suspended while backgrounded; check again on return.
    this.zone.runOutsideAngular(() => {
      const interacted = () => (this.lastInteraction = Date.now());
      const activity = ['pointerdown', 'keydown', 'input', 'change', 'scroll', 'touchstart'];
      activity.forEach((event) => this.document.addEventListener(event, interacted, true));

      const check = () => {
        if (win.navigator.onLine && Date.now() - this.lastCheck >= MIN_CHECK_GAP_MS) {
          void this.checkForUpdate();
        }
      };
      const visible = () => {
        if (this.document.visibilityState === 'visible') {
          interacted();
          check();
        } else {
          this.tryReload();
        }
      };
      const online = () => {
        // A failed/offline check should not defer a reconnect check for another 15 minutes.
        this.lastCheck = 0;
        check();
      };
      this.document.addEventListener('visibilitychange', visible);
      win.addEventListener('online', online);
      const checks = win.setInterval(check, MIN_CHECK_GAP_MS);

      this.destroyRef.onDestroy(() => {
        activity.forEach((event) => this.document.removeEventListener(event, interacted, true));
        this.document.removeEventListener('visibilitychange', visible);
        win.removeEventListener('online', online);
        win.clearInterval(checks);
        win.clearInterval(this.reloadTimer);
      });
    });
  }

  private markReady(): void {
    if (!this.ready) {
      this.lastInteraction = Date.now();
      this.zone.runOutsideAngular(() => {
        this.reloadTimer = this.document.defaultView?.setInterval(
          () => this.tryReload(),
          RELOAD_RETRY_MS,
        );
      });
    }
    this.ready = true;
    this.updateState.set('available');
  }

  private tryReload(): void {
    if (
      !this.ready ||
      this.reloading ||
      !this.stable ||
      !this.document.defaultView?.navigator.onLine
    )
      return;
    if (this.sync.syncing() || this.sync.pendingCount() > 0) return;
    if (
      !SAFE_SCREEN.test(this.document.location.pathname) ||
      new URLSearchParams(this.document.location.search).has('action')
    )
      return;
    if (
      this.document.querySelector('.cdk-overlay-pane, [role="dialog"], .ng-dirty') ||
      this.document.activeElement?.matches(EDITABLE)
    )
      return;
    if (
      this.document.visibilityState !== 'hidden' &&
      Date.now() - this.lastInteraction < UPDATE_IDLE_MS
    )
      return;

    // VERSION_READY means the new shell is cached. Do not use activateUpdate(): reloading ensures
    // all lazy-loaded chunks match the new version. IndexedDB and the outbox are left untouched.
    this.reloading = true;
    this.document.defaultView?.clearInterval(this.reloadTimer);
    this.reload();
  }

  checkForUpdate(): Promise<void> {
    if (!this.swUpdate.isEnabled) {
      this.updateState.set('unsupported');
      return Promise.resolve();
    }
    if (this.checkInFlight) return this.checkInFlight;
    if (this.ready) return Promise.resolve();

    this.lastCheck = Date.now();
    this.updateState.set('checking');
    this.checkInFlight = this.swUpdate
      .checkForUpdate()
      .then((available) => {
        if (available) this.markReady();
        else if (!this.ready) this.updateState.set('current');
      })
      .catch(() => {
        if (!this.ready) this.updateState.set('error');
      })
      .finally(() => {
        this.checkInFlight = null;
      });
    return this.checkInFlight;
  }
}
