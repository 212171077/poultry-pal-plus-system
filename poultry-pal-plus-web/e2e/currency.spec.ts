import { readFile } from 'node:fs/promises';
import { expect, test, Page, Locator } from '@playwright/test';
import { signIn, useOwnFarm, waitForServiceWorker } from './helpers';

async function changeCurrency(page: Page, code: string) {
  await page.goto('/settings');
  await page.getByRole('combobox', { name: 'Currency', exact: true }).click();
  await page.getByRole('option', { name: code, exact: true }).click();
  await page.getByRole('button', { name: 'Save currency' }).click();
  await expect(page.getByText('Currency preference saved.')).toBeVisible();
}

// Compare left insets rather than absolute positions: fields can sit side-by-side on desktop.
async function labelInset(field: Locator): Promise<number> {
  return field.evaluate((element) => {
    const label = element.querySelector('.mat-mdc-floating-label')!;
    const wrapper = element.querySelector('.mat-mdc-text-field-wrapper')!;
    return label.getBoundingClientRect().left - wrapper.getBoundingClientRect().left;
  });
}

async function expectAligned(dialog: Locator, label: string, reference: string) {
  const field = dialog.locator('mat-form-field').filter({ hasText: label });
  const other = dialog.locator('mat-form-field').filter({ hasText: reference });
  await expect
    .poll(async () => Math.abs((await labelInset(field)) - (await labelInset(other))))
    .toBeLessThan(1);
}

test('money follows the selected currency, including offline prices and reports', async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  await useOwnFarm(context, baseURL, testInfo);
  await signIn(page);
  await page.goto('/sync');
  await waitForServiceWorker(page);
  await expect(page.getByRole('heading', { name: 'Everything is synced' })).toBeVisible();

  await page.goto('/sales');
  await page.getByRole('button', { name: 'Record sale' }).click();
  const sale = page.getByRole('dialog', { name: 'Record a sale' });
  await expect(sale.getByTestId('currency-prefix')).toHaveText('R');
  await sale.getByLabel('Packaging').click();
  await page.getByRole('option', { name: 'Tray of 30 eggs' }).click();
  await sale.getByLabel('Number of trays sold').fill('2');
  await expectAligned(sale, 'Price per tray', 'Number of trays sold');
  await sale.getByLabel('Price per tray').fill('50');
  await expectAligned(sale, 'Price per tray', 'Number of trays sold');
  await expect(sale.getByTestId('sale-total')).toHaveText('R100.00');
  await sale.screenshot({ path: testInfo.outputPath('currency-sale-zar.png') });
  await sale.getByLabel('Additional info').fill('Currency test sale');
  await sale.getByRole('button', { name: 'Save sale' }).click();
  const row = page.getByTestId('sale-row').filter({ hasText: 'Currency test sale' });
  await expect(row).toContainText('R100.00');
  await expect(row).toContainText('R50.00');
  await expect(row).toContainText('Synced', { timeout: 20_000 });

  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Add expense' }).click();
  const expense = page.getByRole('dialog', { name: 'Add expense' });
  await expect(expense.getByTestId('currency-prefix')).toHaveText('R');
  await expectAligned(expense, 'Amount', 'Date');
  await expense.getByLabel('Amount').fill('30');
  await expectAligned(expense, 'Amount', 'Date');
  await expense.getByLabel('Expense type').click();
  await page.getByRole('option', { name: 'Feed Costs' }).click();
  await expense.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByTestId('expense-row')).toContainText('R30.00');
  await expect(page.getByTestId('expense-row')).toContainText('Synced', { timeout: 20_000 });

  await page.goto('/dashboard');
  const kpis = page.getByRole('region', { name: 'Key figures' });
  await expect(kpis).toContainText('R100.00');
  await expect(kpis).toContainText('R30.00');
  await expect(kpis).toContainText('R70.00');

  await changeCurrency(page, 'GBP');
  await page.goto('/coops/archive');
  await expect(page.getByTestId('archived-batch')).toContainText('£1,500.00');
  await context.setOffline(true);
  await page.goto('/dashboard');
  await expect(kpis).toContainText('£100.00');
  await expect(kpis).toContainText('£30.00');
  await expect(kpis).toContainText('£70.00');
  await page.goto('/sales');
  await expect(row).toContainText('£100.00');
  await expect(row).toContainText('£50.00');
  await row.getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit sale' });
  await expect(edit.getByLabel('Price per tray')).toHaveValue('50');
  await expect(edit.getByTestId('currency-prefix')).toHaveText('£');
  await expectAligned(edit, 'Price per tray', 'Number of trays sold');
  await expect(edit.getByTestId('sale-total')).toHaveText('£100.00');
  await edit.screenshot({ path: testInfo.outputPath('currency-sale.png') });
  await edit.getByRole('button', { name: 'Cancel' }).click();
  await page.goto('/expenses');
  await expect(page.getByTestId('expense-row')).toContainText('£30.00');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(expense.getByTestId('currency-prefix')).toHaveText('£');
  await expense.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/reports');
  const report = page.getByTestId('coop-report');
  await expect(report).toContainText('£100.00');
  await expect(report).toContainText('£30.00');
  await expect(report).toContainText('£70.00');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV' }).click();
  const download = await downloadPromise;
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('Sales (GBP)');
  expect(csv).toContain(',100,30,70,');
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expense.getByLabel('Amount').fill('10');
  await expense.getByLabel('Expense type').click();
  await page.getByRole('option', { name: 'Feed Costs' }).click();
  await expense.getByRole('button', { name: 'Save expense' }).click();
  await page.goto('/sync');
  await expect(page.getByText('Expense · Feed Costs · £10.00', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await page.request.post('/__mock/weekly-report-fixture');
  await page.goto('/reports/weekly');
  const card = page.getByTestId('weekly-report-card');
  await expect(card).toContainText('£9,050.00');
  await expect(card).toContainText('£7,500.00');
  await card.screenshot({ path: testInfo.outputPath('currency-weekly-report.png') });
  const png = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PNG' }).click();
  const pngFile = await png;
  expect(pngFile.suggestedFilename()).toMatch(/\.png$/);
  await pngFile.saveAs(testInfo.outputPath('currency-weekly-export.png'));
});
