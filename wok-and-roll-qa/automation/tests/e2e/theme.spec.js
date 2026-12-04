const { test, expect } = require('@playwright/test');

// The dark theme: a button in the header (in the menu on a phone). The first visit follows the
// system; the guest's choice is kept and wins over the system after that.

const html = (page) => page.locator('html');
const toggle = (page) => page.getByRole('banner').getByRole('button', { name: 'Dark theme', exact: true });

test('the first visit follows the system: dark', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  // the page itself is dark, not only the attribute
  const canvas = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(canvas).toBe('rgb(18, 17, 15)');
  await context.close();
});

test('the first visit follows the system: light', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'light' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await context.close();
});

test('the button switches the theme, and the choice stays after a reload', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'light' });
  const page = await context.newPage();
  await page.goto('/menu');
  await toggle(page).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');

  await toggle(page).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  await context.close();
});

test('on a phone the toggle is a row of the menu', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme: 'light' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(toggle(page)).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  const row = page.locator('#mobile-navigation').getByRole('button', { name: 'Dark theme' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await context.close();
});
