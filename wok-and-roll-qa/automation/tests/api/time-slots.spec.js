const { test, expect } = require('@playwright/test');

// API tests for GET /api/v1/time-slots and the slot rule of POST /orders (api-contract.md 3.8, #168).
// orders.spec.js books day +1, +2, +6 and +7. These tests book only day +3 and read day +4 and today,
// so both files can run in parallel on the same fresh database.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const countryCode = 'UZB';
const countries = ['UZB', 'KAZ', 'GEO', 'UKR', 'CHN'];
const capacity = 5;
const slotMinutes = 30;
const minLeadMinutes = 30;

function localParts(timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function localDateOffset(days, timeZone) {
  const values = localParts(timeZone);
  const date = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days));
  return date.toISOString().slice(0, 10);
}

function localMinutesNow(timeZone) {
  const values = localParts(timeZone);
  return Number(values.hour) * 60 + Number(values.minute);
}

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function toTime(totalMinutes) {
  return String(Math.floor(totalMinutes / 60)).padStart(2, '0') + ':' + String(totalMinutes % 60).padStart(2, '0');
}

async function firstCafe(request, country = countryCode) {
  const response = await request.get(apiBaseUrl + '/api/v1/cafes', { params: { country } });
  expect(response.status(), country + ' cafes').toBe(200);
  const { items } = await response.json();
  expect(items.length, country + ' has at least one cafe').toBeGreaterThan(0);
  return items[0];
}

async function getSlots(request, params) {
  return request.get(apiBaseUrl + '/api/v1/time-slots', { params });
}

async function slotsOf(request, cafeId, date) {
  const response = await getSlots(request, { cafeId, date });
  const text = await response.text();
  expect(response.status(), 'time slots of cafe ' + cafeId + ' on ' + date + ': ' + text).toBe(200);
  return JSON.parse(text);
}

function slotAt(body, start) {
  const slot = body.slots.find((candidate) => candidate.start === start);
  expect(slot, 'slot ' + start).toBeDefined();
  return slot;
}

async function expectApiError(response, status, code, field) {
  const text = await response.text();
  expect(response.status(), text).toBe(status);
  const error = JSON.parse(text);
  expect(error.code).toBe(code);
  if (field) expect(Object.keys(error.fields)).toContain(field);
}

async function pickupOrder(request, cafe, orderDate, slotStart) {
  const productsResponse = await request.get(apiBaseUrl + '/api/v1/products', { params: { country: countryCode } });
  expect(productsResponse.status()).toBe(200);
  const udon = (await productsResponse.json()).find(({ name, inStock }) => name === 'Firecracker udon' && inStock);
  expect(udon, 'in-stock Firecracker udon').toBeDefined();
  const detailResponse = await request.get(apiBaseUrl + '/api/v1/products/' + udon.id, { params: { country: countryCode } });
  expect(detailResponse.status()).toBe(200);
  const regular = (await detailResponse.json()).modifiers.find(
    ({ type, name, priceDelta }) => type === 'SIZE' && name === 'Regular' && priceDelta === 0,
  );
  expect(regular, 'free Regular size').toBeDefined();
  const items = [{ productId: udon.id, quantity: 1, modifierIds: [regular.id] }];
  const quoteResponse = await request.post(apiBaseUrl + '/api/v1/cart/quote', {
    data: { country: countryCode, scenario: 'PICKUP', items },
  });
  expect(quoteResponse.status()).toBe(200);
  const quote = await quoteResponse.json();
  return {
    country: countryCode,
    orderDate,
    scenario: 'PICKUP',
    cafeId: cafe.id,
    slotStart,
    contactName: 'QA Slot Guest',
    contactPhone: '+998901234567',
    expectedTotal: quote.total,
    items,
  };
}

test.describe('time slots API', () => {
  test('lists 30-minute slots from opening to 30 minutes before closing, all free on an untouched day', async ({ request }) => {
    const cafe = await firstCafe(request);
    const date = localDateOffset(4, cafe.timeZone);
    const body = await slotsOf(request, cafe.id, date);

    expect(body.cafeId).toBe(cafe.id);
    expect(body.date).toBe(date);
    expect(body.timeZone).toBe(cafe.timeZone);
    const expectedStarts = [];
    for (let start = toMinutes(cafe.opensAt); start + slotMinutes <= toMinutes(cafe.closesAt); start += slotMinutes) {
      expectedStarts.push(toTime(start));
    }
    expect(body.slots.map(({ start }) => start)).toEqual(expectedStarts);
    for (const slot of body.slots) {
      expect(slot, slot.start).toEqual({
        start: slot.start,
        end: toTime(toMinutes(slot.start) + slotMinutes),
        capacity,
        remaining: capacity,
        available: true,
        reason: null,
      });
    }
  });

  test('marks the slots of today that start in less than 30 minutes as PAST, in every country', async ({ request }) => {
    for (const country of countries) {
      const cafe = await firstCafe(request, country);
      const today = localDateOffset(0, cafe.timeZone);
      const body = await slotsOf(request, cafe.id, today);
      const earliest = localMinutesNow(cafe.timeZone) + minLeadMinutes;
      for (const slot of body.slots) {
        const start = toMinutes(slot.start);
        // A slot right at the border can change while the request runs, so it is not checked.
        if (Math.abs(start - earliest) <= 2) continue;
        const label = country + ' ' + slot.start + ', earliest free start ' + toTime(earliest);
        if (start < earliest) {
          expect(slot, label).toMatchObject({ available: false, reason: 'PAST' });
        } else {
          expect(slot, label).toMatchObject({ available: true, reason: null, remaining: capacity });
        }
      }
    }
  });

  test('rejects a date outside today to 7 days ahead, an unknown cafe and bad parameters', async ({ request }) => {
    const cafe = await firstCafe(request);
    const date = (days) => localDateOffset(days, cafe.timeZone);
    await expectApiError(await getSlots(request, { cafeId: cafe.id, date: date(-1) }), 400, 'VALIDATION_ERROR', 'date');
    await expectApiError(await getSlots(request, { cafeId: cafe.id, date: date(8) }), 400, 'VALIDATION_ERROR', 'date');
    await slotsOf(request, cafe.id, date(7));
    await expectApiError(await getSlots(request, { cafeId: 999999999, date: date(1) }), 400, 'UNKNOWN_CAFE', 'cafeId');
    await expectApiError(await getSlots(request, { cafeId: 0, date: date(1) }), 400, 'VALIDATION_ERROR', 'cafeId');
    await expectApiError(await getSlots(request, { cafeId: cafe.id }), 400, 'BAD_REQUEST', 'date');
  });

  test('parallel orders for one slot: exactly the capacity succeeds and the slot shows FULL', async ({ request }, testInfo) => {
    const cafe = await firstCafe(request);
    const orderDate = localDateOffset(3, cafe.timeZone);
    // A retry uses the next slot, because the first attempt may already have taken places.
    const slotStart = testInfo.retry === 0 ? '12:00' : '12:30';
    const before = slotAt(await slotsOf(request, cafe.id, orderDate), slotStart);
    expect(before).toMatchObject({ remaining: capacity, available: true, reason: null });

    const order = await pickupOrder(request, cafe, orderDate, slotStart);
    const guests = capacity + 3;
    const responses = await Promise.all(
      Array.from({ length: guests }, (_, index) =>
        request.post(apiBaseUrl + '/api/v1/orders', { data: { ...order, contactName: 'QA Parallel Guest ' + index } }),
      ),
    );
    const statuses = responses.map((response) => response.status());
    expect(statuses.filter((status) => status === 201), 'statuses ' + statuses.join(',')).toHaveLength(capacity);
    expect(statuses.filter((status) => status === 409), 'statuses ' + statuses.join(',')).toHaveLength(guests - capacity);
    for (const response of responses.filter((candidate) => candidate.status() === 409)) {
      await expectApiError(response, 409, 'SLOT_FULL');
    }

    const after = await slotsOf(request, cafe.id, orderDate);
    expect(slotAt(after, slotStart)).toMatchObject({ remaining: 0, available: false, reason: 'FULL' });
    const untouched = toTime(toMinutes(slotStart) + 60);
    expect(slotAt(after, untouched)).toMatchObject({ remaining: capacity, available: true, reason: null });
  });

  test('rejects an order for a slot of today that starts in less than 30 minutes', async ({ request }) => {
    const cafe = await firstCafe(request);
    const today = localDateOffset(0, cafe.timeZone);
    const body = await slotsOf(request, cafe.id, today);
    const now = localMinutesNow(cafe.timeZone);
    const past = body.slots.find((slot) => slot.reason === 'PAST' && toMinutes(slot.start) < now + minLeadMinutes - 2);
    test.skip(!past, 'No slot of ' + cafe.name + ' is closed yet today (local time ' + toTime(now) + ')');

    const order = await pickupOrder(request, cafe, today, past.start);
    await expectApiError(await request.post(apiBaseUrl + '/api/v1/orders', { data: order }), 400, 'INVALID_SLOT', 'slotStart');
  });
});
