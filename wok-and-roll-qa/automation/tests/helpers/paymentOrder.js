const { expect } = require('@playwright/test');

// An order to pay (contract §3.22): Firecracker udon, Regular size, pickup at the SECOND café of
// Tashkent in three days, in the first free slot from 14:00, so it never takes a place of the
// slots that the slot-capacity tests of orders.spec.js and time-slots.spec.js fill (first café,
// tomorrow), and a second run on the same database still finds a free slot.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';

function dateInTashkent(days) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days))
    .toISOString()
    .slice(0, 10);
}

/** Places the order (as the logged-in user when a token is given) and returns it. */
async function placeOrderToPay(request, token) {
  const cafes = (await (await request.get(apiBaseUrl + '/api/v1/cafes', { params: { country: 'UZB' } })).json()).items;
  expect(cafes.length).toBeGreaterThan(1);
  const products = await (await request.get(apiBaseUrl + '/api/v1/products', { params: { country: 'UZB' } })).json();
  const udon = products.find(({ name }) => name === 'Firecracker udon');
  const detail = await (await request.get(apiBaseUrl + '/api/v1/products/' + udon.id, { params: { country: 'UZB' } })).json();
  const regular = detail.modifiers.find(({ type, priceDelta }) => type === 'SIZE' && priceDelta === 0);
  const items = [{ productId: udon.id, quantity: 1, modifierIds: [regular.id] }];
  const quote = await (
    await request.post(apiBaseUrl + '/api/v1/cart/quote', { data: { country: 'UZB', scenario: 'PICKUP', items } })
  ).json();

  const orderDate = dateInTashkent(3);
  const slots = (
    await (
      await request.get(apiBaseUrl + '/api/v1/time-slots', { params: { cafeId: cafes[1].id, date: orderDate } })
    ).json()
  ).slots;
  const slot = slots.find(({ start, available }) => available && start >= '14:00');
  expect(slot, 'a free slot from 14:00').toBeDefined();

  const response = await request.post(apiBaseUrl + '/api/v1/orders', {
    data: {
      country: 'UZB',
      orderDate,
      scenario: 'PICKUP',
      cafeId: cafes[1].id,
      slotStart: slot.start,
      contactName: 'QA Payment Guest',
      contactPhone: '+998901234567',
      expectedTotal: quote.total,
      items,
    },
    headers: {
      'Idempotency-Key': require('crypto').randomUUID(),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
  });
  const text = await response.text();
  expect(response.status(), 'order: ' + text).toBe(201);
  return JSON.parse(text);
}

module.exports = { apiBaseUrl, placeOrderToPay };
