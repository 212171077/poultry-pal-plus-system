import { expect, test } from '@playwright/test';
import { signIn, useOwnFarm, waitForServiceWorker } from './helpers';

test('downloads an update in the background, protects an egg draft and reloads automatically', async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  test.setTimeout(100_000);
  await useOwnFarm(context, baseURL, testInfo);
  await signIn(page);
  await waitForServiceWorker(page);
  await page.goto('/sync');
  await expect(page.getByRole('heading', { name: 'Everything is synced' })).toBeVisible();
  await page.goto('/eggs');
  await page.getByRole('button', { name: 'Log eggs' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log egg packaging' });
  await dialog.getByRole('combobox', { name: 'Layer coop' }).click();
  await page.getByRole('option', { name: 'Layer House A' }).click();
  await dialog.getByLabel('Number of boxes').fill('4');
  await dialog.getByLabel('Notes').fill('Preserved during automatic update');

  // Simulate a deployment while this device is offline; reconnect triggers a real SW check.
  await context.setOffline(true);
  expect((await page.request.post('/__mock/app-version')).ok()).toBe(true);
  await context.setOffline(false);

  await page.waitForFunction(
    async () => {
      for (const key of await caches.keys()) {
        if (!key.endsWith(':assets:app:cache')) continue;
        const response = await (await caches.open(key)).match('/index.html');
        if ((await response?.text())?.includes('name="pp-test-version"')) return true;
      }
      return false;
    },
    undefined,
    { timeout: 30_000 },
  );
  // Wait longer than the idle limit; the actual update is cached, but must not reload the form.
  await page.waitForTimeout(16_000);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Number of boxes')).toHaveValue('4');
  await expect(dialog.getByLabel('Notes')).toHaveValue('Preserved during automatic update');
  await expect(page.locator('meta[name="pp-test-version"]')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Save record' }).click();
  await expect(dialog).toBeHidden();
  // No user interaction or Reload button required: once idle and synced, the new shell opens.
  await expect(page.locator('meta[name="pp-test-version"]')).toHaveAttribute('content', 'updated', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('egg-row').filter({ hasText: '120 eggs' })).toBeVisible();
  await expect(page).toHaveURL(/\/eggs$/);
  const response = await page.request.get(
    '/__mock/records?type=EGG_PACKAGING&marker=Preserved%20during%20automatic%20update',
  );
  const records = await response.json();
  expect(records).toHaveLength(1);
  expect(records[0].totalEggs).toBe(120);
});
