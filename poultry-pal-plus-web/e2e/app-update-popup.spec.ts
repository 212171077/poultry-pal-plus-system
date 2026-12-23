import { expect, test } from '@playwright/test';
import { signIn, useOwnFarm, waitForServiceWorker } from './helpers';

test('new version notification is readable and reloads only on request', async ({
  page,
  context,
  baseURL,
  isMobile,
}, testInfo) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useOwnFarm(context, baseURL, testInfo);
  await signIn(page);
  await waitForServiceWorker(page);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });

  // Simulate a new deployment; the real Angular service worker detects it on reconnect.
  await context.setOffline(true);
  expect((await page.request.post('/__mock/app-version')).ok()).toBe(true);
  await context.setOffline(false);
  const popup = page.locator('.pp-toast-stacked .toast');
  await expect(popup).toBeVisible({ timeout: 30_000 });
  const title = popup.getByText('Update available', { exact: true });
  await expect(title).toBeVisible();
  const message = popup.getByText('Save your work first.', { exact: true });
  const button = popup.getByRole('button', { name: 'Get Updates', exact: true });
  await expect(message).toBeVisible();
  await expect(button).toBeVisible();
  await expect(button).toHaveCSS('border-top-style', 'solid');
  await expect(button).toHaveCSS('border-top-width', '1px');
  await expect(popup.getByRole('button', { name: 'Dismiss' })).toBeVisible();

  await page.locator('.pp-toast-stacked .mdc-snackbar__surface').screenshot({
    path: testInfo.outputPath('update-popup.png'),
    animations: 'disabled',
  });
  const [popupBox, messageBox, buttonBox] = await Promise.all([
    popup.boundingBox(),
    message.boundingBox(),
    button.boundingBox(),
  ]);
  expect(popupBox).not.toBeNull();
  expect(messageBox).not.toBeNull();
  expect(buttonBox).not.toBeNull();
  expect(buttonBox!.height).toBeGreaterThanOrEqual(48);
  if (isMobile) {
    expect(popupBox!.height).toBeLessThan(120);
    // The longer action label must not squeeze the title onto two lines.
    const titleLines = await title.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    });
    expect(titleLines).toBe(1);
    expect(messageBox!.width).toBeGreaterThan(150);
    expect(buttonBox!.x).toBeGreaterThanOrEqual(messageBox!.x + messageBox!.width);
    expect(buttonBox!.width).toBeLessThan(popupBox!.width / 2);
  } else {
    expect(messageBox!.width).toBeGreaterThan(popupBox!.width * 0.8);
    expect(buttonBox!.y).toBeGreaterThanOrEqual(messageBox!.y + messageBox!.height);
  }
  await expect(page.locator('meta[name="pp-test-version"]')).toHaveCount(0);

  await button.click();
  await expect(page.locator('meta[name="pp-test-version"]')).toHaveAttribute('content', 'updated');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.pp-toast-stacked')).toHaveCount(0);
});
