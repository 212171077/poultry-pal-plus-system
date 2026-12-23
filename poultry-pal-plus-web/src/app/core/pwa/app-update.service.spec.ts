import {
  ApplicationRef,
  DOCUMENT,
  EnvironmentInjector,
  createEnvironmentInjector,
  signal,
} from '@angular/core';
import { TestBed, fakeAsync, tick, flushMicrotasks } from '@angular/core/testing';
import { VersionEvent } from '@angular/service-worker';
import { SwUpdate } from '@angular/service-worker';
import { BehaviorSubject, Subject } from 'rxjs';
import { SyncStatusService } from '../sync/sync-status.service';
import { Toast } from '../../shared/ui/toast/toast.service';
import { APP_RELOAD, AppUpdateService, UPDATE_IDLE_MS } from './app-update.service';

describe('AppUpdateService', () => {
  let service: AppUpdateService;
  let injector: EnvironmentInjector;
  const ready: VersionEvent = {
    type: 'VERSION_READY',
    currentVersion: { hash: 'old' },
    latestVersion: { hash: 'new' },
  };

  function setup(enabled = true) {
    const events = new Subject<VersionEvent>();
    const unrecoverable = new Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>();
    const stable = new BehaviorSubject(true);
    const syncing = signal(false);
    const pendingCount = signal(0);
    const reload = jasmine.createSpy('reload');
    const check = jasmine.createSpy('checkForUpdate').and.resolveTo(false);
    const toast = jasmine.createSpy('open');
    const dom = document.implementation.createHTMLDocument();
    const win = Object.assign(new EventTarget(), {
      navigator: { onLine: true },
      setInterval: window.setInterval.bind(window),
      clearInterval: window.clearInterval.bind(window),
    });
    const doc = Object.assign(new EventTarget(), {
      location: { pathname: '/dashboard', search: '' },
      visibilityState: 'visible',
      defaultView: win,
      querySelector: dom.querySelector.bind(dom),
      activeElement: null as HTMLElement | null,
    });

    injector = createEnvironmentInjector(
      [
        AppUpdateService,
        { provide: DOCUMENT, useValue: doc },
        { provide: ApplicationRef, useValue: { isStable: stable } },
        {
          provide: SwUpdate,
          useValue: {
            isEnabled: enabled,
            versionUpdates: events,
            unrecoverable,
            checkForUpdate: check,
          },
        },
        { provide: SyncStatusService, useValue: { syncing, pendingCount } },
        { provide: Toast, useValue: { open: toast } },
        { provide: APP_RELOAD, useValue: reload },
      ],
      TestBed.inject(EnvironmentInjector),
    );
    service = injector.get(AppUpdateService);
    return { events, stable, syncing, pendingCount, reload, check, toast, dom, doc, win };
  }

  it('waits for idle and reloads exactly once without a notification action', fakeAsync(() => {
    const { events, reload, toast, doc } = setup();
    events.next(ready);
    expect(service.state()).toBe('available');
    tick(UPDATE_IDLE_MS - 1000);
    doc.dispatchEvent(new Event('pointerdown'));
    tick(UPDATE_IDLE_MS - 1000);
    expect(reload).not.toHaveBeenCalled();
    tick(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
    events.next(ready);
    tick(UPDATE_IDLE_MS * 2);
    expect(reload).toHaveBeenCalledTimes(1);
    injector.destroy();
  }));

  it('protects open dialogs, dirty forms, focused fields and editing routes even when hidden', fakeAsync(() => {
    const { events, reload, dom, doc } = setup();
    doc.visibilityState = 'hidden';
    dom.body.innerHTML = '<div role="dialog"><input /></div>';
    events.next(ready);
    tick(UPDATE_IDLE_MS);
    expect(reload).not.toHaveBeenCalled();
    dom.body.innerHTML = '<form class="ng-dirty"><input /></form>';
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    dom.body.innerHTML = '<input />';
    doc.activeElement = dom.querySelector('input');
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    doc.activeElement = null;
    doc.location.pathname = '/production/plans';
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    doc.location.pathname = '/eggs';
    doc.location.search = '?action=new';
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    doc.location.search = '';
    tick(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    injector.destroy();
  }));

  it('waits until online, Angular is stable and the sync queue is clear', fakeAsync(() => {
    const { events, stable, syncing, pendingCount, reload, win, doc } = setup();
    events.next(ready);
    doc.visibilityState = 'hidden';
    stable.next(false);
    syncing.set(true);
    pendingCount.set(1);
    win.navigator.onLine = false;
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    stable.next(true);
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    win.navigator.onLine = true;
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    syncing.set(false);
    tick(1000);
    expect(reload).not.toHaveBeenCalled();
    pendingCount.set(0);
    tick(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    injector.destroy();
  }));

  it('keeps a ready update pending despite a later no-new-version event', fakeAsync(() => {
    const { events, reload, doc, check } = setup();
    events.next(ready);
    events.next({ type: 'NO_NEW_VERSION_DETECTED', version: { hash: 'new' } });
    void service.checkForUpdate();
    flushMicrotasks();
    expect(service.state()).toBe('available');
    expect(check).not.toHaveBeenCalled();
    doc.visibilityState = 'hidden';
    tick(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    injector.destroy();
  }));

  it('checks periodically and on reconnect without running overlapping checks', fakeAsync(() => {
    const { check, win, reload } = setup();
    let finish!: (available: boolean) => void;
    check.and.returnValue(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    win.dispatchEvent(new Event('online'));
    void service.checkForUpdate();
    expect(check).toHaveBeenCalledTimes(1);
    finish(false);
    flushMicrotasks();
    check.and.resolveTo(false);
    tick(15 * 60 * 1000);
    flushMicrotasks();
    expect(check).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    injector.destroy();
  }));

  it('automatically reloads an update found via the settings check', fakeAsync(() => {
    const { check, reload } = setup();
    check.and.resolveTo(true);
    void service.checkForUpdate();
    flushMicrotasks();
    expect(service.state()).toBe('available');
    tick(UPDATE_IDLE_MS);
    expect(reload).toHaveBeenCalledTimes(1);
    injector.destroy();
  }));

  it('handles checks, failed downloads and unsupported browsers without reloading', fakeAsync(() => {
    const { events, check, reload } = setup();
    void service.checkForUpdate();
    flushMicrotasks();
    expect(service.state()).toBe('current');
    check.and.rejectWith(new Error('offline'));
    void service.checkForUpdate();
    flushMicrotasks();
    expect(service.state()).toBe('error');
    events.next({ type: 'VERSION_INSTALLATION_FAILED', version: { hash: 'bad' }, error: 'bad' });
    tick(UPDATE_IDLE_MS);
    expect(reload).not.toHaveBeenCalled();
    injector.destroy();

    const unsupported = setup(false);
    void service.checkForUpdate();
    expect(service.state()).toBe('unsupported');
    expect(unsupported.check).not.toHaveBeenCalled();
    injector.destroy();
  }));
});
