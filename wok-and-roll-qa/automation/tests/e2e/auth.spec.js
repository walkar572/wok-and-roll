const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { addFirecrackerUdon } = require('./helpers/cart');

// The session in the shop (story #62, test cases 61-auth.md TC-192-34 to 40): Log out clears the
// saved token, and a token the API refuses ends the session with a message on the Log in page.
// The cart lives apart from the session, so it is kept in both cases.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
let customerToken;

test.beforeAll(async () => {
  const context = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
  const response = await context.post('/api/v1/auth/login', {
    data: {
      email: 'customer@wokandroll.test',
      password: process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026',
    },
  });
  expect(response.status(), 'customer login').toBe(200);
  customerToken = (await response.json()).token;
  await context.dispose();
});

const savedToken = (page) => page.evaluate(() => window.localStorage.getItem('wr.auth'));
const cartLink = (page) => page.getByRole('link', { name: 'Cart, 1 item', exact: true });

test('log out clears the session and keeps the cart', async ({ page }) => {
  await page.goto('/menu');
  await addFirecrackerUdon(page);
  await page.evaluate((token) => window.localStorage.setItem('wr.auth', token), customerToken);
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);

  await page.locator('.account-menu__toggle').click();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.locator('a.account-login')).toHaveText('Log in');
  expect(await savedToken(page)).toBeNull();
  await expect(cartLink(page)).toBeVisible();

  // the private page is not shown again with old data
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
});

test('a refused token sends the user to Log in with a message, and the cart is kept', async ({
  page,
}) => {
  await page.goto('/menu');
  await addFirecrackerUdon(page);
  // A token with one changed letter in the middle of the signature: the page can still read it,
  // but the API refuses it.
  const at = customerToken.length - 10;
  const letter = customerToken[at] === 'A' ? 'B' : 'A';
  const broken = customerToken.slice(0, at) + letter + customerToken.slice(at + 1);
  await page.evaluate((token) => window.localStorage.setItem('wr.auth', token), broken);

  await page.goto('/account');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('Your session has ended. Please log in again.')).toBeVisible();
  expect(await savedToken(page)).toBeNull();
  await expect(cartLink(page)).toBeVisible();
});
