const { test, expect, request: playwrightRequest } = require('@playwright/test');

// API tests of the reports (api-contract.md 3.16-3.19, #189) on the seeded sales history (#171).
// The exact numbers are also checked against the reference SQL in the backend test
// ReportConsistencyIntegrationTest; here every rule is checked through the public API, with
// the demo users. These tests only read, so they can run in parallel with every other file.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const accounts = {
  CUSTOMER: ['customer@wokandroll.test', process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026'],
  STAFF: ['staff@wokandroll.test', process.env.STAFF_PASSWORD || 'StaffDemo2026'],
  VIEWER: ['viewer@wokandroll.test', process.env.VIEWER_PASSWORD || 'ViewerDemo2026'],
  ADMIN: ['admin@wokandroll.test', process.env.ADMIN_PASSWORD || 'AdminDemo2026'],
};
const SEED = { from: '2026-06-01', to: '2026-11-22' };
const EMPTY = { from: '2025-02-01', to: '2025-02-28' };
const MONEY = ['subtotal', 'vat', 'discount', 'deliveryFee', 'total', 'averageCheck'];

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

function get(request, path, role) {
  const headers = role ? { Authorization: 'Bearer ' + tokens[role] } : {};
  return request.get(apiBaseUrl + path, { headers });
}

async function json(request, path, role = 'VIEWER') {
  const response = await get(request, path, role);
  expect(response.status(), path).toBe(200);
  return response.json();
}

async function csv(request, path, role = 'VIEWER') {
  const response = await get(request, path, role);
  expect(response.status(), path).toBe(200);
  expect(response.headers()['content-type']).toContain('text/csv');
  const text = await response.text();
  expect(text, 'CRLF line ends').toContain('\r\n');
  return text.trimEnd().split('\r\n').map((line) => line.split(','));
}

const cents = (value) => Math.round(Number(value) * 100);

function expectMoneyCell(cell, value, label) {
  expect(cell, label).toMatch(/^-?\d+\.\d{2}$/);
  expect(cents(cell), label).toBe(cents(value));
}

function expectAverage(row, label) {
  const expected = row.orders === 0 ? 0 : Math.round((cents(row.total) / row.orders) + 1e-9) / 100;
  // HALF_UP of total / orders to 2 decimals, compared in cents
  expect(Math.abs(cents(row.averageCheck) - cents(expected)), label + ' averageCheck').toBeLessThanOrEqual(1);
  if (row.orders === 0) expect(row.averageCheck, label).toBe(0);
}

const region = ({ from, to }) => '?from=' + from + '&to=' + to;

test.describe('reports API', () => {
  test('guests get 401, CUSTOMER and STAFF get 403, VIEWER and ADMIN get every report', async ({ request }) => {
    const paths = [
      '/api/v1/reports/sales-by-region' + region(SEED),
      '/api/v1/reports/sales-by-month?country=UZB&year=2026',
      '/api/v1/reports/sales-by-region.csv' + region(SEED),
      '/api/v1/reports/sales-by-month.csv?country=UZB&year=2026',
      '/api/v1/reports/sales.pdf' + region(SEED) + '&country=UZB&year=2026',
    ];
    for (const path of paths) {
      const guest = await get(request, path);
      expect(guest.status(), 'guest ' + path).toBe(401);
      expect((await guest.json()).code).toBe('UNAUTHORIZED');
      for (const role of ['CUSTOMER', 'STAFF']) {
        const denied = await get(request, path, role);
        expect(denied.status(), role + ' ' + path).toBe(403);
        expect((await denied.json()).code).toBe('FORBIDDEN');
      }
      for (const role of ['VIEWER', 'ADMIN']) {
        expect((await get(request, path, role)).status(), role + ' ' + path).toBe(200);
      }
    }
  });

  test('sales by region: all countries, the seed in every one, sums and average check by the rules', async ({ request }) => {
    const countries = await (await request.get(apiBaseUrl + '/api/v1/countries')).json();
    const report = await json(request, '/api/v1/reports/sales-by-region' + region(SEED));

    expect(report.from).toBe(SEED.from);
    expect(report.to).toBe(SEED.to);
    expect(report.regions.map(({ country }) => country)).toEqual(countries.map(({ code }) => code));
    let all = 0;
    for (const row of report.regions) {
      const label = row.country;
      const country = countries.find(({ code }) => code === row.country);
      expect(row.currency, label).toBe(country.currency);
      expect(row.orders, label + ' has seeded sales').toBeGreaterThan(0);
      all += row.orders;
      for (const field of MONEY) {
        expect(Number.isInteger(cents(row[field])), label + ' ' + field).toBe(true);
      }
      // the total of every order is incl. VAT - discount + delivery fee, so the sums are too
      expect(cents(row.total), label + ' total').toBe(
        cents(row.subtotal) + cents(row.vat) - cents(row.discount) + cents(row.deliveryFee),
      );
      expectAverage(row, label);
    }
    expect(report.totalOrders).toBe(all);
  });

  test('a period without orders gives zeros in the JSON and the CSV, not an error', async ({ request }) => {
    const report = await json(request, '/api/v1/reports/sales-by-region' + region(EMPTY));
    expect(report.totalOrders).toBe(0);
    for (const row of report.regions) {
      expect(row.orders, row.country).toBe(0);
      for (const field of MONEY) expect(row[field], row.country + ' ' + field).toBe(0);
    }
    const rows = await csv(request, '/api/v1/reports/sales-by-region.csv' + region(EMPTY));
    expect(rows).toHaveLength(1 + report.regions.length);
    for (const cells of rows.slice(1)) {
      expect(cells.slice(3)).toEqual(['0', '0.00', '0.00', '0.00', '0.00', '0.00', '0.00']);
    }
  });

  test('the region CSV has the same rows and numbers as the JSON', async ({ request }) => {
    const report = await json(request, '/api/v1/reports/sales-by-region' + region(SEED));
    const rows = await csv(request, '/api/v1/reports/sales-by-region.csv' + region(SEED));

    expect(rows[0]).toEqual([
      'country', 'countryName', 'currency', 'orders',
      'subtotal', 'vat', 'discount', 'deliveryFee', 'total', 'averageCheck',
    ]);
    expect(rows).toHaveLength(1 + report.regions.length);
    report.regions.forEach((row, index) => {
      const cells = rows[index + 1];
      expect(cells.slice(0, 4)).toEqual([row.country, row.countryName, row.currency, String(row.orders)]);
      MONEY.forEach((field, column) => expectMoneyCell(cells[4 + column], row[field], row.country + ' ' + field));
    });
  });

  test('sales by month: 12 months, zeros before the seed, totals are the sum of the months', async ({ request }) => {
    for (const country of ['UZB', 'KAZ']) {
      const report = await json(request, '/api/v1/reports/sales-by-month?country=' + country + '&year=2026');
      expect(report.country).toBe(country);
      expect(report.months.map(({ month }) => month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      for (const month of report.months.slice(0, 5)) {
        expect(month.orders, country + ' month ' + month.month + ' is before the seed').toBe(0);
        for (const field of MONEY) expect(month[field]).toBe(0);
      }
      for (const month of report.months.slice(5, 10)) {
        expect(month.orders, country + ' month ' + month.month + ' has seeded sales').toBeGreaterThan(0);
      }
      const sum = (field) => report.months.reduce((total, month) => total + cents(month[field]), 0);
      expect(report.totals.orders).toBe(report.months.reduce((total, month) => total + month.orders, 0));
      for (const field of ['subtotal', 'vat', 'discount', 'deliveryFee', 'total']) {
        expect(cents(report.totals[field]), country + ' totals.' + field).toBe(sum(field));
      }
      report.months.forEach((month) => expectAverage(month, country + ' month ' + month.month));
      expectAverage(report.totals, country + ' totals');

      const rows = await csv(request, '/api/v1/reports/sales-by-month.csv?country=' + country + '&year=2026');
      expect(rows[0]).toEqual(['month', 'orders', 'subtotal', 'vat', 'discount', 'deliveryFee', 'total', 'averageCheck']);
      expect(rows).toHaveLength(13);
      report.months.forEach((month, index) => {
        const cells = rows[index + 1];
        expect(cells[0]).toBe('2026-' + String(month.month).padStart(2, '0'));
        expect(cells[1]).toBe(String(month.orders));
        MONEY.forEach((field, column) => expectMoneyCell(cells[2 + column], month[field], country + ' ' + cells[0] + ' ' + field));
      });
    }
  });

  test('the PDF and the CSV come as files with the names of the contract', async ({ request }) => {
    const pdf = await get(request, '/api/v1/reports/sales.pdf' + region(SEED) + '&country=UZB&year=2026', 'VIEWER');
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    expect(pdf.headers()['content-disposition']).toContain(
      'wok-and-roll-sales_' + SEED.from + '_' + SEED.to + '_UZB-2026.pdf',
    );
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const regionCsv = await get(request, '/api/v1/reports/sales-by-region.csv' + region(SEED), 'ADMIN');
    expect(regionCsv.headers()['content-disposition']).toContain(
      'wok-and-roll-sales-by-region_' + SEED.from + '_' + SEED.to + '.csv',
    );
    const monthCsv = await get(request, '/api/v1/reports/sales-by-month.csv?country=KAZ&year=2026', 'ADMIN');
    expect(monthCsv.headers()['content-disposition']).toContain('wok-and-roll-sales-by-month_KAZ_2026.csv');
  });

  test('wrong filters give 400 with the standard error, for JSON, CSV and PDF', async ({ request }) => {
    const bad = [
      '/api/v1/reports/sales-by-region?from=2026-11-30&to=2026-11-01',
      '/api/v1/reports/sales-by-region?from=2025-01-01&to=2026-11-30',
      '/api/v1/reports/sales-by-month?country=ATL&year=2026',
      '/api/v1/reports/sales-by-month?country=UZB&year=1999',
      '/api/v1/reports/sales-by-region.csv?from=2026-11-30&to=2026-11-01',
      '/api/v1/reports/sales.pdf?from=2026-11-30&to=2026-11-01&country=UZB&year=2026',
    ];
    for (const path of bad) {
      const response = await get(request, path, 'VIEWER');
      expect(response.status(), path).toBe(400);
      const body = await response.json();
      expect(body.code, path).toEqual(expect.any(String));
      expect(body.requestId, path).toEqual(expect.any(String));
    }
  });
});
