const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { randomUUID } = require('crypto');

// The last cell of the role matrix (#195, api-contract.md 3.14): a status change by the staff,
// and CANCELLED gives the slot place back. Uses day +2 at 17:00-17:30 of the first café, which
// no other file books (orders.spec.js uses day +2 only at 10:00-10:30).

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const country = 'UZB';
const accounts = {
  CUSTOMER: ['customer@wokandroll.test', process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026'],
  STAFF: ['staff@wokandroll.test', process.env.STAFF_PASSWORD || 'StaffDemo2026'],
  VIEWER: ['viewer@wokandroll.test', process.env.VIEWER_PASSWORD || 'ViewerDemo2026'],
};

let tokens;

test.beforeAll(async () => {
  const context = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
  tokens = {};
  for (const [role, [email, password]] of Object.entries(accounts)) {
    const response = await context.post('/api/v1/auth/login', { data: { email, password } });
    expect(response.status(), role + ' login').toBe(200);
    tokens[role] = (await response.json()).token;
  }
  await context.dispose();
});

const auth = (role) => ({ Authorization: 'Bearer ' + tokens[role] });

function dateOffset(days, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days))
    .toISOString()
    .slice(0, 10);
}

async function ok(response, status, label) {
  const text = await response.text();
  expect(response.status(), label + ': ' + text).toBe(status);
  return text ? JSON.parse(text) : null;
}

async function firstCafe(request) {
  const { items } = await ok(await request.get(apiBaseUrl + '/api/v1/cafes', { params: { country } }), 200, 'cafes');
  return items[0];
}

async function slot(request, cafe, date, start) {
  const body = await ok(
    await request.get(apiBaseUrl + '/api/v1/time-slots', { params: { cafeId: cafe.id, date } }),
    200,
    'time slots',
  );
  return body.slots.find((candidate) => candidate.start === start);
}

async function placeOrder(request, cafe, date, start, contactName) {
  const products = await ok(await request.get(apiBaseUrl + '/api/v1/products', { params: { country } }), 200, 'menu');
  const udon = products.find(({ name, inStock }) => name === 'Firecracker udon' && inStock);
  const detail = await ok(
    await request.get(apiBaseUrl + '/api/v1/products/' + udon.id, { params: { country } }),
    200,
    'udon',
  );
  const regular = detail.modifiers.find(({ type, name }) => type === 'SIZE' && name === 'Regular');
  const items = [{ productId: udon.id, quantity: 1, modifierIds: [regular.id] }];
  const quote = await ok(
    await request.post(apiBaseUrl + '/api/v1/cart/quote', { data: { country, scenario: 'PICKUP', items } }),
    200,
    'quote',
  );
  return ok(
    await request.post(apiBaseUrl + '/api/v1/orders', {
      headers: { ...auth('CUSTOMER'), 'Idempotency-Key': randomUUID() },
      data: {
        country, orderDate: date, scenario: 'PICKUP', cafeId: cafe.id, slotStart: start, contactName,
        contactPhone: '+998901234567', expectedTotal: quote.total, items,
      },
    }),
    201,
    'order ' + contactName,
  );
}

function changeStatus(request, role, orderNumber, status) {
  return request.patch(apiBaseUrl + '/api/v1/staff/orders/' + orderNumber, {
    headers: auth(role),
    data: { status },
  });
}

test.describe('staff status changes', () => {
  test('NEW -> CONFIRMED -> DONE, and a finished order cannot change again', async ({ request }, testInfo) => {
    const cafe = await firstCafe(request);
    const date = dateOffset(2, cafe.timeZone);
    const order = await placeOrder(request, cafe, date, '17:30', 'QA Staff Flow ' + testInfo.retry);
    expect(order.status).toBe('NEW');

    const list = await ok(
      await request.get(apiBaseUrl + '/api/v1/staff/orders', {
        headers: auth('STAFF'),
        params: { cafeId: cafe.id, date, pageSize: '100' },
      }),
      200,
      'staff list',
    );
    expect(list.items.map(({ orderNumber }) => orderNumber)).toContain(order.orderNumber);

    expect((await ok(await changeStatus(request, 'STAFF', order.orderNumber, 'CONFIRMED'), 200, 'confirm')).status)
      .toBe('CONFIRMED');
    expect((await ok(await changeStatus(request, 'STAFF', order.orderNumber, 'DONE'), 200, 'done')).status)
      .toBe('DONE');
    for (const next of ['CONFIRMED', 'CANCELLED']) {
      const response = await changeStatus(request, 'STAFF', order.orderNumber, next);
      expect(response.status(), 'DONE -> ' + next).toBe(409);
      expect((await response.json()).code).toBe('INVALID_STATUS_CHANGE');
    }
    const viewer = await changeStatus(request, 'VIEWER', order.orderNumber, 'CONFIRMED');
    expect(viewer.status()).toBe(403);
    expect((await viewer.json()).code).toBe('FORBIDDEN');
  });

  test('cancelling an order gives its place in the time slot back', async ({ request }, testInfo) => {
    const cafe = await firstCafe(request);
    const date = dateOffset(2, cafe.timeZone);
    const start = '17:00';
    const before = await slot(request, cafe, date, start);
    expect(before, 'slot ' + start).toBeDefined();

    const order = await placeOrder(request, cafe, date, start, 'QA Staff Cancel ' + testInfo.retry);
    expect((await slot(request, cafe, date, start)).remaining).toBe(before.remaining - 1);

    const cancelled = await ok(await changeStatus(request, 'STAFF', order.orderNumber, 'CANCELLED'), 200, 'cancel');
    expect(cancelled.status).toBe('CANCELLED');
    expect((await slot(request, cafe, date, start)).remaining).toBe(before.remaining);
  });
});
