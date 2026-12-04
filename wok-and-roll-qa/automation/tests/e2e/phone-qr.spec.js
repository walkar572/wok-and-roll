const { test, expect } = require('@playwright/test');

// "Open on your phone": a QR code of the page that is open, in the footer of a tablet or a
// computer. Without VITE_PUBLIC_SITE_URL (as here) it uses the address the site is open at.

const qrOf = (page) => page.getByRole('img', { name: /^QR code of this page: / });

test('the footer has a QR code of the page that is open, and it follows the page', async ({ page, baseURL }) => {
  await page.goto('/menu');
  await expect(page.locator('footer.site-footer')).toContainText('Open on your phone');
  await expect(qrOf(page)).toHaveAccessibleName('QR code of this page: ' + new URL('/menu', baseURL).href);
  const menuCode = await qrOf(page).innerHTML();

  await page.getByRole('banner').getByRole('link', { name: 'Book a table', exact: true }).click();
  await expect(qrOf(page)).toHaveAccessibleName('QR code of this page: ' + new URL('/booking', baseURL).href);
  expect(await qrOf(page).innerHTML()).not.toBe(menuCode);
});

test('a phone gets no QR code', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await context.newPage();
  await page.goto('/menu');
  await expect(page.locator('footer.site-footer')).toBeAttached();
  await expect(qrOf(page)).toBeHidden();
  await context.close();
});
