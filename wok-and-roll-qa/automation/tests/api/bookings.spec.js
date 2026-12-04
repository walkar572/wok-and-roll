const { test, expect } = require('@playwright/test');
const { randomUUID } = require('crypto');

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';

function dateOffset(days, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const date = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days));
  return date.toISOString().slice(0, 10);
}

function nextTime(cafe, retry = 0) {
  const [hours, minutes] = cafe.opensAt.split(':').map(Number);
  const start = hours * 60 + minutes + retry * 30;
  const closesAt = cafe.closesAt.split(':').map(Number);
  const lastStart = closesAt[0] * 60 + closesAt[1] - 90;
  if (start > lastStart) throw new Error('Café has no bookable opening time');
  return String(Math.floor(start / 60)).padStart(2, '0') + ':' + String(start % 60).padStart(2, '0');
}

async function cafeContext(request) {
  const response = await request.get(apiBaseUrl + '/api/v1/cafes', { params: { country: 'UZB' } });
  expect(response.status()).toBe(200);
  const cafes = (await response.json()).items;
  expect(cafes.length).toBeGreaterThan(0);
  const cafe = cafes[0];
  return { cafe, timeZone: cafe.timeZone || 'Asia/Tashkent' };
}

function bookingBody(cafe, date, time, overrides = {}) {
  return {
    cafeId: cafe.id,
    date,
    time,
    guests: 2,
    contactName: 'QA Booking Guest',
    contactPhone: '+998901234567',
    contactEmail: null,
    comment: null,
    ...overrides,
  };
}

async function expectApiError(response, status, code, field) {
  const text = await response.text();
  expect(response.status(), text).toBe(status);
  const error = JSON.parse(text);
  expect(error.code).toBe(code);
  if (field) expect(Object.keys(error.fields || {})).toContain(field);
  return error;
}

test.describe('booking API', () => {
  test('creates one booking for an idempotent replay and rejects a changed body', async ({ request }, testInfo) => {
    const { cafe, timeZone } = await cafeContext(request);
    const time = nextTime(cafe, testInfo.retry);
    const payload = bookingBody(cafe, dateOffset(2, timeZone), time);
    const key = randomUUID();

    const first = await request.post(apiBaseUrl + '/api/v1/bookings', {
      data: payload,
      headers: { 'Idempotency-Key': key },
    });
    expect(first.status()).toBe(201);
    const created = await first.json();
    expect(created.bookingNumber).toMatch(/^BK-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(created.status).toBe('CONFIRMED');

    const replay = await request.post(apiBaseUrl + '/api/v1/bookings', {
      data: payload,
      headers: { 'Idempotency-Key': key },
    });
    expect(replay.status()).toBe(201);
    expect(replay.headers()['idempotent-replayed']).toBe('true');
    expect(await replay.json()).toEqual(created);

    await expectApiError(
      await request.post(apiBaseUrl + '/api/v1/bookings', {
        data: { ...payload, contactName: 'Different Guest' },
        headers: { 'Idempotency-Key': key },
      }),
      422,
      'IDEMPOTENCY_KEY_REUSED',
    );
  });

  test('fills the available tables for one time and rejects the next booking', async ({ request }, testInfo) => {
    const { cafe, timeZone } = await cafeContext(request);
    const date = dateOffset(14, timeZone);
    const time = nextTime(cafe, testInfo.retry);
    let accepted = 0;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await request.post(apiBaseUrl + '/api/v1/bookings', {
        data: bookingBody(cafe, date, time, {
          guests: 1,
          contactName: 'QA Capacity Guest ' + attempt,
        }),
      });
      if (response.status() === 409) {
        await expectApiError(response, 409, 'NO_TABLE_AVAILABLE');
        expect(accepted).toBeGreaterThan(0);
        return;
      }
      expect(response.status()).toBe(201);
      accepted += 1;
    }
    throw new Error('Expected the café tables to fill before 12 bookings');
  });

  test('rejects guest counts outside 1–8 on the guests field', async ({ request }) => {
    const { cafe, timeZone } = await cafeContext(request);
    for (const guests of [0, 9]) {
      await expectApiError(
        await request.post(apiBaseUrl + '/api/v1/bookings', {
          data: bookingBody(cafe, dateOffset(3, timeZone), nextTime(cafe), { guests }),
        }),
        400,
        'VALIDATION_ERROR',
        'guests',
      );
    }
  });

  test('rejects a date 31 days ahead on the date field', async ({ request }) => {
    const { cafe, timeZone } = await cafeContext(request);
    await expectApiError(
      await request.post(apiBaseUrl + '/api/v1/bookings', {
        data: bookingBody(cafe, dateOffset(31, timeZone), nextTime(cafe)),
      }),
      400,
      'VALIDATION_ERROR',
      'date',
    );
  });

  test('rejects a past time today on the time field', async ({ request }) => {
    const { cafe, timeZone } = await cafeContext(request);
    const response = await request.post(apiBaseUrl + '/api/v1/bookings', {
      data: bookingBody(cafe, dateOffset(0, timeZone), '00:00'),
    });
    const text = await response.text();
    expect(response.status(), text).toBe(400);
    const error = JSON.parse(text);
    expect(['PAST_DATE', 'VALIDATION_ERROR']).toContain(error.code);
    expect(Object.keys(error.fields || {})).toContain('time');
  });
});
