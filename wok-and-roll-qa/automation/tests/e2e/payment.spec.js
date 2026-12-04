const { test, expect } = require('@playwright/test');
const { apiBaseUrl, placeOrderToPay } = require('../helpers/paymentOrder');

// Paying an order online in My orders (contract §3.22, demo provider). The order is placed by the
// API as the demo customer, then paid in the browser.

async function customerToken(request) {
  const response = await request.post(apiBaseUrl + '/api/v1/auth/login', {
    data: { email: 'customer@wokandroll.test', password: 'CustomerDemo2026' },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

async function logIn(page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('customer@wokandroll.test');
  await page.getByLabel('Password', { exact: true }).fill('CustomerDemo2026');
  await page.locator('form').getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/account/);
}

test('a declined card shows why, then the test card pays the order', async ({ page, request }) => {
  const order = await placeOrderToPay(request, await customerToken(request));
  await logIn(page);
  await page.goto('/account/orders/' + order.orderNumber);

  const panel = page.getByRole('region', { name: 'Pay online' });
  await expect(panel).toContainText('Demo payment: no money is taken.');
  await panel.getByLabel('Name on the card').fill('QA Payment Guest');
  await panel.getByLabel('Card number').fill('4000 0000 0000 0002');
  await panel.getByLabel('Expiry (MM/YY)').fill('12/30');
  await panel.getByLabel('CVC').fill('123');
  await panel.getByRole('button', { name: /^Pay / }).click();
  await expect(panel.getByRole('alert')).toHaveText('The card was declined. Nothing was charged; try another card.');

  await panel.getByLabel('Card number').fill('4242 4242 4242 4242');
  await panel.getByRole('button', { name: /^Pay / }).click();
  const paid = page.getByRole('region', { name: 'Payment' });
  await expect(paid).toContainText('Paid online: Visa •••• 4242');
  await expect(page.getByLabel('Card number')).toHaveCount(0);

  // after a reload the order is still paid
  await page.reload();
  await expect(page.getByRole('region', { name: 'Payment' })).toContainText('Paid online: Visa •••• 4242');
});

test('a card that is not valid gets its message next to the field', async ({ page, request }) => {
  const order = await placeOrderToPay(request, await customerToken(request));
  await logIn(page);
  await page.goto('/account/orders/' + order.orderNumber);

  const panel = page.getByRole('region', { name: 'Pay online' });
  await panel.getByLabel('Name on the card').fill('QA Payment Guest');
  await panel.getByLabel('Card number').fill('4111 1111 1111 1111');
  await panel.getByLabel('Expiry (MM/YY)').fill('01/20');
  await panel.getByLabel('CVC').fill('123');
  await panel.getByRole('button', { name: /^Pay / }).click();

  const number = panel.getByLabel('Card number');
  await expect(number).toHaveAttribute('aria-invalid', 'true');
  await expect(number).toHaveAccessibleDescription('Enter a test card number, for example 4242 4242 4242 4242.');
  await expect(number).toBeFocused();
  await expect(panel.getByLabel('Expiry (MM/YY)')).toHaveAccessibleDescription('Enter a future expiry as MM/YY.');
});
