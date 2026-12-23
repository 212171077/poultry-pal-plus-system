import { TestBed } from '@angular/core/testing';
import { DateField, parseIsoDate, toIsoDate } from './date-field';

describe('date-field helpers', () => {
  it('round-trips an ISO date without timezone drift', () => {
    expect(toIsoDate(parseIsoDate('2026-03-01')!)).toBe('2026-03-01');
  });

  it('returns null for empty or invalid input', () => {
    expect(parseIsoDate('')).toBeNull();
    expect(parseIsoDate('03/01/2026')).toBeNull();
  });
});

describe('DateField', () => {
  it('disables the text input and calendar and restores them when enabled', async () => {
    await TestBed.configureTestingModule({ imports: [DateField] }).compileComponents();
    const fixture = TestBed.createComponent(DateField);
    fixture.componentRef.setInput('label', 'Week date');
    fixture.componentRef.setInput('value', '2026-03-01');
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const input = host.querySelector('input')!;
    const toggle = host.querySelector('mat-datepicker-toggle button')!;
    expect(input.disabled).toBeFalse();
    expect((toggle as HTMLButtonElement).disabled).toBeFalse();

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(input.disabled).toBeTrue();
    expect((toggle as HTMLButtonElement).disabled).toBeTrue();
    expect(
      host.querySelector('mat-form-field')?.classList.contains('mat-form-field-disabled'),
    ).toBeTrue();

    fixture.componentRef.setInput('disabled', false);
    fixture.detectChanges();
    expect(input.disabled).toBeFalse();
    expect((toggle as HTMLButtonElement).disabled).toBeFalse();
    expect(fixture.componentInstance.value()).toBe('2026-03-01');
  });
});
