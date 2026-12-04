const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { randomUUID } = require('crypto');

// Admin catalog through the API (api-contract.md 3.15, #64, #194): a change reaches the public
// menu at once, hiding keeps old orders, a stale version gives 409 and only ADMIN may change.
// The test works on its own product ("QA ..."), so the seeded menu stays as it is; menu.spec.js
// ignores products whose name starts with "QA ". Its order uses day +1 at 16:00 of the first
// café (other files use day +1 only at 10:00-13:00).

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const country = 'UZB';
const accounts = {
  CUSTOMER: ['customer@wokandroll.test', process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026'],
  STAFF: ['staff@wokandroll.test', process.env.STAFF_PASSWORD || 'StaffDemo2026'],
  VIEWER: ['viewer@wokandroll.test', process.env.VIEWER_PASSWORD || 'ViewerDemo2026'],
  ADMIN: ['admin@wokandroll.test', process.env.ADMIN_PASSWORD || 'AdminDemo2026'],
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

function dateOffset(days, timeZone = 'Asia/Tashkent') {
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

async function publicProduct(request, id) {
  const products = await ok(
    await request.get(apiBaseUrl + '/api/v1/products', { params: { country } }),
    200,
    'public menu',
  );
  return products.find((product) => product.id === id);
}

async function adminProduct(request, id) {
  for (let pageToken; ;) {
    const params = { country, pageSize: '100', ...(pageToken ? { pageToken } : {}) };
    const page = await ok(
      await request.get(apiBaseUrl + '/api/v1/admin/products', { headers: auth('ADMIN'), params }),
      200,
      'admin products',
    );
    const found = page.items.find((product) => product.id === id);
    if (found || !page.nextPageToken) return found;
    pageToken = page.nextPageToken;
  }
}

test.describe.configure({ mode: 'serial' });

test.describe('admin catalog API', () => {
  let categoryId;
  let product;

  test('only ADMIN may read or change the catalog: guest 401, other roles 403', async ({ request }) => {
    const reads = [
      ['GET', '/api/v1/admin/products?country=UZB'],
      ['GET', '/api/v1/admin/categories'],
      ['POST', '/api/v1/admin/categories'],
      ['PUT', '/api/v1/admin/products/1/prices/UZB'],
    ];
    for (const [method, path] of reads) {
      const options = { method, data: method === 'GET' ? undefined : {} };
      const guest = await request.fetch(apiBaseUrl + path, options);
      expect(guest.status(), 'guest ' + method + ' ' + path).toBe(401);
      expect((await guest.json()).code).toBe('UNAUTHORIZED');
      for (const role of ['CUSTOMER', 'STAFF', 'VIEWER']) {
        const denied = await request.fetch(apiBaseUrl + path, { ...options, headers: auth(role) });
        expect(denied.status(), role + ' ' + method + ' ' + path).toBe(403);
        expect((await denied.json()).code).toBe('FORBIDDEN');
      }
    }
  });

  test('a new hidden product with a price stays out of the public menu', async ({ request }) => {
    const categories = await ok(
      await request.get(apiBaseUrl + '/api/v1/admin/categories', { headers: auth('ADMIN') }),
      200,
      'categories',
    );
    categoryId = categories.find(({ name }) => name === 'Sides').id;
    product = await ok(
      await request.post(apiBaseUrl + '/api/v1/admin/products', {
        headers: auth('ADMIN'),
        params: { country },
        data: {
          categoryId,
          name: 'QA Admin ' + randomUUID().slice(0, 8),
          description: 'Made by admin-catalog.spec.js',
          imageUrl: '/images/edamame.png',
          visible: false,
        },
      }),
      201,
      'create product',
    );
    expect(product).toMatchObject({ categoryId, visible: false, country, price: null });

    const price = await ok(
      await request.put(apiBaseUrl + '/api/v1/admin/products/' + product.id + '/prices/' + country, {
        headers: auth('ADMIN'),
        data: { price: 12000, inStock: true },
      }),
      200,
      'first price',
    );
    expect(price).toMatchObject({ productId: product.id, country, price: 12000, currency: 'UZS', inStock: true });
    expect(await publicProduct(request, product.id), 'hidden product in the menu').toBeUndefined();
  });

  test('showing it, a new price and out of stock reach the public menu at once', async ({ request }) => {
    const shown = await ok(
      await request.patch(apiBaseUrl + '/api/v1/admin/products/' + product.id, {
        headers: auth('ADMIN'),
        params: { country },
        data: { visible: true, version: product.version },
      }),
      200,
      'show product',
    );
    expect(shown.version).toBe(product.version + 1);
    expect(await publicProduct(request, product.id)).toMatchObject({ price: 12000, inStock: true, currency: 'UZS' });

    const current = await adminProduct(request, product.id);
    await ok(
      await request.put(apiBaseUrl + '/api/v1/admin/products/' + product.id + '/prices/' + country, {
        headers: auth('ADMIN'),
        data: { price: 13500.5, inStock: false, version: current.priceVersion },
      }),
      200,
      'new price',
    );
    expect(await publicProduct(request, product.id)).toMatchObject({ price: 13500.5, inStock: false });
    product = await adminProduct(request, product.id);
  });

  test('a stale version gives 409 VERSION_CONFLICT and nothing is overwritten', async ({ request }) => {
    const stale = product.version;
    await ok(
      await request.patch(apiBaseUrl + '/api/v1/admin/products/' + product.id, {
        headers: auth('ADMIN'),
        params: { country },
        data: { description: 'Saved in the first tab', version: stale },
      }),
      200,
      'first tab',
    );
    const second = await request.patch(apiBaseUrl + '/api/v1/admin/products/' + product.id, {
      headers: auth('ADMIN'),
      params: { country },
      data: { description: 'Saved in the second tab', version: stale },
    });
    expect(second.status()).toBe(409);
    expect((await second.json()).code).toBe('VERSION_CONFLICT');
    expect((await adminProduct(request, product.id)).description).toBe('Saved in the first tab');

    const stalePrice = await request.put(
      apiBaseUrl + '/api/v1/admin/products/' + product.id + '/prices/' + country,
      { headers: auth('ADMIN'), data: { price: 1, inStock: true, version: product.priceVersion - 1 } },
    );
    expect(stalePrice.status()).toBe(409);
    expect((await stalePrice.json()).code).toBe('VERSION_CONFLICT');
    expect(await publicProduct(request, product.id)).toMatchObject({ price: 13500.5, inStock: false });
  });

  test('bad prices and image paths are rejected with field errors', async ({ request }) => {
    for (const price of [-1, 10.123]) {
      const response = await request.put(apiBaseUrl + '/api/v1/admin/products/' + product.id + '/prices/' + country, {
        headers: auth('ADMIN'),
        data: { price, inStock: true, version: (await adminProduct(request, product.id)).priceVersion },
      });
      expect(response.status(), 'price ' + price).toBe(400);
      expect((await response.json()).code).toBe('VALIDATION_ERROR');
    }
    const image = await request.patch(apiBaseUrl + '/api/v1/admin/products/' + product.id, {
      headers: auth('ADMIN'),
      params: { country },
      data: { imageUrl: 'https://example.test/x.png', version: (await adminProduct(request, product.id)).version },
    });
    expect(image.status()).toBe(400);
    expect((await image.json()).code).toBe('VALIDATION_ERROR');
  });

  test('hiding the product removes it from the menu, but an old order keeps it', async ({ request }) => {
    const current = await adminProduct(request, product.id);
    await ok(
      await request.put(apiBaseUrl + '/api/v1/admin/products/' + product.id + '/prices/' + country, {
        headers: auth('ADMIN'),
        data: { price: 13500.5, inStock: true, version: current.priceVersion },
      }),
      200,
      'back in stock',
    );
    const cafes = await ok(await request.get(apiBaseUrl + '/api/v1/cafes', { params: { country } }), 200, 'cafes');
    const cafe = cafes.items[0];
    const items = [{ productId: product.id, quantity: 2, modifierIds: [] }];
    const quote = await ok(
      await request.post(apiBaseUrl + '/api/v1/cart/quote', { data: { country, scenario: 'PICKUP', items } }),
      200,
      'quote',
    );
    const order = await ok(
      await request.post(apiBaseUrl + '/api/v1/orders', {
        headers: { ...auth('CUSTOMER'), 'Idempotency-Key': randomUUID() },
        data: {
          country,
          orderDate: dateOffset(1, cafe.timeZone),
          scenario: 'PICKUP',
          cafeId: cafe.id,
          slotStart: '16:00',
          contactName: 'QA Admin Catalog',
          contactPhone: '+998901234567',
          expectedTotal: quote.total,
          items,
        },
      }),
      201,
      'order',
    );

    const latest = await adminProduct(request, product.id);
    await ok(
      await request.patch(apiBaseUrl + '/api/v1/admin/products/' + product.id, {
        headers: auth('ADMIN'),
        params: { country },
        data: { visible: false, version: latest.version },
      }),
      200,
      'hide product',
    );
    expect(await publicProduct(request, product.id), 'hidden product in the menu').toBeUndefined();
    expect((await adminProduct(request, product.id)).visible).toBe(false);

    const kept = await ok(
      await request.get(apiBaseUrl + '/api/v1/me/orders/' + order.orderNumber, { headers: auth('CUSTOMER') }),
      200,
      'old order',
    );
    expect(kept.total).toBe(order.total);
    // the order keeps the name and price of the line, even though the dish is hidden now
    const line = (kept.lines ?? kept.items ?? []).find((item) => item.productId === product.id);
    expect(JSON.stringify(kept)).toContain(product.name);
    if (line) expect(line.quantity).toBe(2);
  });
});
