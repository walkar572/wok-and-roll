const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { randomUUID } = require('crypto');
const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const country = 'UZB';
const accounts = [
  {
    role: 'CUSTOMER',
    email: 'customer@wokandroll.test',
    password: process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026',
  },
  {
    role: 'ADMIN',
    email: 'admin@wokandroll.test',
    password: process.env.ADMIN_PASSWORD || 'AdminDemo2026',
  },
];
// Day +1 from 12:00 to 13:00: orders.spec.js books day +1 only at 10:00, and time-slots.spec.js
// needs day +4 untouched.
const ORDER_DAY = 1;

let tokens;
function dateOffset(days, timeZone = 'Asia/Tashkent') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(
    Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days),
  )
    .toISOString()
    .slice(0, 10);
}
async function login(context, account) {
  const response = await context.post('/api/v1/auth/login', {
    data: { email: account.email, password: account.password },
  });
  const text = await response.text();
  expect(response.status(), account.role + ' login: ' + text).toBe(200);
  const body = JSON.parse(text);
  expect(body.role).toBe(account.role);
  return body.token;
}
test.beforeAll(async () => {
  const context = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
  tokens = {};
  for (const account of accounts) tokens[account.role] = await login(context, account);
  await context.dispose();
});
async function placeOwnedOrder(request, token, slotStart, contactName) {
  const cafeResponse = await request.get(apiBaseUrl + '/api/v1/cafes', { params: { country } });
  expect(cafeResponse.status()).toBe(200);
  const cafes = await cafeResponse.json();
  const cafe = cafes.items[0];
  expect(cafe).toBeTruthy();
  const productsResponse = await request.get(apiBaseUrl + '/api/v1/products', {
    params: { country },
  });
  expect(productsResponse.status()).toBe(200);
  const products = await productsResponse.json();
  const product = products.find(({ name, inStock }) => name === 'Firecracker udon' && inStock);
  expect(product).toBeTruthy();
  const detailResponse = await request.get(apiBaseUrl + '/api/v1/products/' + product.id, {
    params: { country },
  });
  expect(detailResponse.status()).toBe(200);
  const detail = await detailResponse.json();
  const size = detail.modifiers.find(
    ({ type, name, priceDelta }) => type === 'SIZE' && name === 'Regular' && priceDelta === 0,
  );
  expect(size).toBeTruthy();
  const items = [{ productId: product.id, quantity: 1, modifierIds: [size.id] }];
  const quoteResponse = await request.post(apiBaseUrl + '/api/v1/cart/quote', {
    data: { country, scenario: 'PICKUP', items },
  });
  const quoteText = await quoteResponse.text();
  expect(quoteResponse.status(), 'quote: ' + quoteText).toBe(200);
  const quote = JSON.parse(quoteText);
  const orderResponse = await request.post(apiBaseUrl + '/api/v1/orders', {
    headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() },
    data: {
      country,
      orderDate: dateOffset(ORDER_DAY),
      scenario: 'PICKUP',
      cafeId: cafe.id,
      slotStart,
      contactName,
      contactPhone: '+998901234567',
      contactEmail: 'qa@example.test',
      expectedTotal: quote.total,
      items,
    },
  });
  const orderText = await orderResponse.text();
  expect(orderResponse.status(), 'create ' + contactName + ': ' + orderText).toBe(201);
  return JSON.parse(orderText);
}
async function getOrderList(request, token, params = {}) {
  return request.get(apiBaseUrl + '/api/v1/me/orders', {
    headers: { Authorization: 'Bearer ' + token },
    params,
  });
}
test.describe('my orders API', () => {
  test('limits list and detail to the signed-in user and pages to the end', async ({ request }) => {
    const first = await placeOwnedOrder(request, tokens.CUSTOMER, '12:00', 'QA My Orders A1');
    const second = await placeOwnedOrder(request, tokens.CUSTOMER, '12:30', 'QA My Orders A2');
    const otherUserOrder = await placeOwnedOrder(request, tokens.ADMIN, '13:00', 'QA My Orders B');
    const firstPageResponse = await getOrderList(request, tokens.CUSTOMER, { pageSize: 1 });
    expect(firstPageResponse.status()).toBe(200);
    const firstPage = await firstPageResponse.json();
    expect(firstPage.items).toHaveLength(1);
    const seen = new Map();
    let page = firstPage;
    let pageCount = 0;
    const seenPageTokens = new Set();
    while (page) {
      pageCount += 1;
      expect(pageCount).toBeLessThanOrEqual(500);
      for (const order of page.items) seen.set(order.orderNumber, order);
      if (!page.nextPageToken) break;
      expect(seenPageTokens.has(page.nextPageToken), 'pagination token must advance').toBe(false);
      seenPageTokens.add(page.nextPageToken);
      const nextResponse = await getOrderList(request, tokens.CUSTOMER, {
        pageSize: 1,
        pageToken: page.nextPageToken,
      });
      expect(nextResponse.status()).toBe(200);
      page = await nextResponse.json();
    }
    expect(page.nextPageToken).toBeNull();
    expect(seen.has(first.orderNumber)).toBe(true);
    expect(seen.has(second.orderNumber)).toBe(true);
    expect(seen.has(otherUserOrder.orderNumber)).toBe(false);
    const detailResponse = await request.get(
      apiBaseUrl + '/api/v1/me/orders/' + first.orderNumber,
      { headers: { Authorization: 'Bearer ' + tokens.CUSTOMER } },
    );
    expect(detailResponse.status()).toBe(200);
    expect(await detailResponse.json()).toEqual(first);
    const foreignResponse = await request.get(
      apiBaseUrl + '/api/v1/me/orders/' + otherUserOrder.orderNumber,
      { headers: { Authorization: 'Bearer ' + tokens.CUSTOMER } },
    );
    expect(foreignResponse.status()).toBe(404);
    const foreignError = await foreignResponse.json();
    expect(foreignError.code).toBe('NOT_FOUND');
    const missingResponse = await request.get(apiBaseUrl + '/api/v1/me/orders/WR-AAAAAAAA', {
      headers: { Authorization: 'Bearer ' + tokens.CUSTOMER },
    });
    expect(missingResponse.status()).toBe(404);
    const missingError = await missingResponse.json();
    expect(missingError.code).toBe('NOT_FOUND');
    expect(foreignError.message).toBe(missingError.message);
    const otherUserPageResponse = await getOrderList(request, tokens.ADMIN, { pageSize: 100 });
    expect(otherUserPageResponse.status()).toBe(200);
    const otherUserPage = await otherUserPageResponse.json();
    expect(otherUserPage.items.map(({ orderNumber }) => orderNumber)).toContain(
      otherUserOrder.orderNumber,
    );
    expect(otherUserPage.items.map(({ orderNumber }) => orderNumber)).not.toContain(
      first.orderNumber,
    );
    expect(otherUserPage.items.map(({ orderNumber }) => orderNumber)).not.toContain(
      second.orderNumber,
    );
    const guestResponse = await getOrderList(request);
    expect(guestResponse.status()).toBe(401);
    expect((await guestResponse.json()).code).toBe('UNAUTHORIZED');
  });
});
