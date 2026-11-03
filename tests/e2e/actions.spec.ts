import { test, expect } from '@playwright/test';

test('refused prompt edit shows the API reason and preserves the unsaved draft', async ({ page }) => {
  await page.route('**/strategies/prompt-history?*', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/strategies/update-prompt', route => route.fulfill({ json: { code: 403, msg: 'Only the owner can manage this strategy' } }));
  await page.goto('/tests/e2e/index.html?view=prompt');
  await page.getByRole('button', { name: 'Strategy Prompt' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('textarea').fill('Unsaved risk instructions');
  const dialogSeen = page.waitForEvent('dialog');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = await dialogSeen;
  expect(dialog.message()).toBe('Only the owner can manage this strategy');
  await dialog.dismiss();
  await expect(page.locator('textarea')).toHaveValue('Unsaved risk instructions');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
});

for (const action of ['Stop', 'Restart', 'Delete']) {
  test(`${action} shows the API error and immediately refreshes the dashboard`, async ({ page }) => {
    let reads = 0;
    let acted = false;
    const reason = `${action} could not be fully recorded`;
    const messages: string[] = [];
    page.on('dialog', async dialog => {
      messages.push(dialog.message());
      await dialog.accept();
    });
    await page.route('**/strategies/dashboard', route => {
      reads++;
      return route.fulfill({ json: { code: 0, data: { strategies: [{
        strategyId: 'symbol-e2e', strategyName: acted ? 'Refreshed strategy' : 'Original strategy',
        isOwner: true, relation: 'own', status: action === 'Restart' ? 'stopped' : 'running',
        createdAt: new Date().toISOString(),
      }], total: 1 } } });
    });
    await page.route(`**/strategies/${action.toLowerCase()}?*`, route => {
      acted = true;
      return route.fulfill({ json: { code: 500, msg: reason } });
    });
    await page.goto('/tests/e2e/index.html?view=dashboard');
    await expect(page.getByRole('heading', { name: 'Original strategy' })).toBeVisible();
    const before = reads;
    await page.getByRole('button', { name: action, exact: true }).click();
    await expect.poll(() => messages.includes(reason)).toBe(true);
    // Shorter than the dashboard's five-second polling interval.
    await expect(page.getByRole('heading', { name: 'Refreshed strategy' })).toBeVisible({ timeout: 1000 });
    expect(reads).toBeGreaterThan(before);
  });
}

test('an unconfirmed close displays the reason and refreshes its decision history', async ({ page }) => {
  let closed = false;
  const messages: string[] = [];
  page.on('dialog', async dialog => {
    messages.push(dialog.message());
    await dialog.accept();
  });
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith('/close-position')) {
      closed = true;
      return route.fulfill({ json: { code: 500, msg: 'Close not confirmed: it may still fill' } });
    }
    if (path.endsWith('/holding')) data = [{ symbol: 'ETHUSDT', type: 'LONG', quantity: closed ? .5 : 1, entryPrice: 2000 }];
    if (path.endsWith('/detail')) data = closed ? [{ composeId: 'manual-close-test', cycleIndex: 2,
      rationale: 'Manual close awaiting confirmation', actions: [], createdAt: new Date().toISOString() }] : [];
    if (path.endsWith('/strategies/')) data = { strategies: [], total: 0 };
    if (path.endsWith('/performance') || path.endsWith('/portfolio_summary')) data = null;
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/tests/e2e/index.html?view=detail');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(() => messages.includes('Close not confirmed: it may still fill')).toBe(true);
  await expect(page.getByText('Manual close awaiting confirmation', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeEnabled();
  await expect(page.getByRole('cell', { name: '0.5000', exact: true })).toBeVisible();
});
