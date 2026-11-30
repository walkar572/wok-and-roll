const { test, expect } = require('@playwright/test');
const { addFirecrackerUdon } = require('./helpers/cart');

const isQuoteResponse = (response) => response.url().includes('/api/v1/cart/quote')
  && response.request().method() === 'POST';

function dateOffset(days, timeZone = 'Asia/Tashkent') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days))
    .toISOString()
    .slice(0, 10);
}

async function addDishAndOpenCart(page) {
  await page.goto('/menu');
  await addFirecrackerUdon(page);
  await page.getByRole('link', { name: 'Cart, 1 item', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your cart', exact: true })).toBeVisible();
}

async function openCheckout(page) {
  const quotePromise = page.waitForResponse(isQuoteResponse);
  await page.getByRole('link', { name: 'Checkout', exact: true }).click();
  return (await quotePromise).json();
}

async function chooseDayFiveAndSlot(page) {
  const date = dateOffset(5);
  await page.getByRole('button', { name: /Order date/ }).click();
  // The calendar shows one month. When today + 5 days is in the next month, its day is shown
  // only after the next month is opened.
  // The first VISIBLE day: a month grid can start with hidden days of the month before (a week
  // that starts on Monday, or any month that does not start on the first day of the week).
  await page.locator('[data-day]:not([data-hidden])').first().waitFor();
  const day = page.locator('[data-day="' + date + '"] button');
  if ((await day.count()) === 0) {
    await page.getByRole('button', { name: /next month/i }).click();
  }
  await day.click();

  const slotSelect = page.getByLabel('Time slot');
  await expect(slotSelect).toBeEnabled();
  // A free slot at random: Chromium and Firefox run these tests at the same time, and the first
  // free slot would often be taken by the other browser between the choice and Place order.
  const free = slotSelect.locator('option:not([disabled]):not([value=""])');
  const count = await free.count();
  expect(count).toBeGreaterThan(0);
  const start = await free.nth(Math.floor(Math.random() * count)).getAttribute('value');
  expect(start).toBeTruthy();
  await slotSelect.selectOption(start);
}

async function chooseDeliveryZoneAndGetQuote(page) {
  const zoneSelect = page.getByLabel('Delivery zone');
  await expect(zoneSelect).toBeEnabled();
  const zoneId = await zoneSelect.locator('option:not([disabled])').nth(1).getAttribute('value');
  expect(zoneId).toBeTruthy();
  const quotePromise = page.waitForResponse(isQuoteResponse);
  await zoneSelect.selectOption(zoneId);
  return (await quotePromise).json();
}

function amountFrom(text) {
  return Number(text.replace(/[^0-9,.-]/g, '').replace(/,/g, ''));
}

async function displayedTotal(page) {
  const summary = page.getByRole('region', { name: 'Price summary' });
  const total = await summary.locator('dt').filter({ hasText: /^Total$/ })
    .locator('xpath=following-sibling::dd').innerText();
  return amountFrom(total);
}

async function fillContact(page, address) {
  if (address) await page.getByLabel('Delivery address').fill(address);
  await page.getByLabel('Name').fill('QA Checkout Guest');
  await page.getByLabel('Phone').fill('+998901234567');
}

async function expectSuccessTotal(page, quote) {
  await expect.poll(() => displayedTotal(page)).toBe(quote.total);
  expect(await displayedTotal(page)).toBe(quote.total);
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thanks for your order', exact: true })).toBeVisible();
  await expect(page.getByText(/WR-[0-9A-HJKMNP-TV-Z]{8}/)).toBeVisible();
  expect(await displayedTotal(page)).toBe(quote.total);
}

test.describe('checkout E2E', () => {
  test('places a pickup order and matches its UI total to the quote API', async ({ page }) => {
    await addDishAndOpenCart(page);
    const quote = await openCheckout(page);
    await expect(page.getByLabel('Pickup café')).toBeVisible();
    await chooseDayFiveAndSlot(page);
    await fillContact(page);
    await expectSuccessTotal(page, quote);
  });

  test('places a delivery order and matches its UI total to the quote API', async ({ page }) => {
    await addDishAndOpenCart(page);
    await openCheckout(page);
    await page.getByRole('radio', { name: 'Delivery', exact: true }).click();
    await expect(page.getByLabel('Delivery zone')).toBeVisible();
    const quote = await chooseDeliveryZoneAndGetQuote(page);
    await chooseDayFiveAndSlot(page);
    await fillContact(page, 'Amir Temur 15, apt 4');
    await expectSuccessTotal(page, quote);
  });

  test('shows an empty-name error beside the field and focuses the first invalid field', async ({ page }) => {
    await addDishAndOpenCart(page);
    await openCheckout(page);
    await chooseDayFiveAndSlot(page);
    await page.getByLabel('Phone').fill('+998901234567');
    await page.getByRole('button', { name: 'Place order', exact: true }).click();
    await expect(page.getByLabel('Contact details').getByText('Enter a name from 2 to 100 characters.', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Name')).toBeFocused();
  });

  test('a server error keeps the form and the cart; the cart is emptied only after success (#56)', async ({ page }) => {
    await addDishAndOpenCart(page);
    const quote = await openCheckout(page);
    await chooseDayFiveAndSlot(page);
    await fillContact(page);

    // The first POST /orders fails before it reaches the server, so nothing is saved there.
    let failed = false;
    await page.route('**/api/v1/orders', async (route) => {
      if (failed || route.request().method() !== 'POST') return route.continue();
      failed = true;
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'SERVICE_UNAVAILABLE',
          message: 'The service is busy. Please try again.',
          requestId: 'qa-checkout-56',
          fields: {},
        }),
      });
    });
    await page.getByRole('button', { name: 'Place order', exact: true }).click();
    await expect(page.getByText('Order not placed', { exact: true })).toBeVisible();
    expect(failed).toBe(true);
    await expect(page.getByLabel('Name')).toHaveValue('QA Checkout Guest');
    await expect(page.getByLabel('Phone')).toHaveValue('+998901234567');
    await expect(page.getByRole('link', { name: 'Cart, 1 item', exact: true })).toBeVisible();

    // The API answers again: the same form places the order, and only now the cart is empty.
    await expectSuccessTotal(page, quote);
    await expect(page.getByRole('link', { name: 'Cart, 1 item', exact: true })).toHaveCount(0);
  });
});
