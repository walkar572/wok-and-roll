const { test, expect, request: playwrightRequest } = require('@playwright/test');

// The numbers of the report consistency check (#188, test-cases/64-report-consistency.md). For the
// filter sets of the test report it reads the JSON and the CSV of the API, checks that they are
// equal, and prints one Markdown table per set to the log and to the HTML report. The periods are
// closed and the seed starts with setseed(), so the numbers are the same on every database.
// ReportConsistencyIntegrationTest proves that they equal the reference SQL and the PDF text, and
// e2e/report-consistency.spec.js that the reports page shows them.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const viewer = {
  email: 'viewer@wokandroll.test',
  password: process.env.VIEWER_PASSWORD || 'ViewerDemo2026',
};
const MONEY = ['subtotal', 'vat', 'discount', 'deliveryFee', 'total', 'averageCheck'];
const HEADER = '| Orders | Subtotal | VAT | Discount | Delivery fee | Total | Average bill |';

const regionSets = [
  { name: 'Set 1, one month', from: '2026-07-01', to: '2026-07-31' },
  { name: 'Set 2, three months', from: '2026-06-01', to: '2026-08-31' },
  { name: 'Set 3, a period without orders', from: '2025-02-01', to: '2025-02-28' },
];
const monthSets = [
  { name: 'Set 4, months of UZB', country: 'UZB', year: 2026 },
  { name: 'Set 5, months of KAZ', country: 'KAZ', year: 2026 },
];

let token;

test.beforeAll(async () => {
  const context = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
  const response = await context.post('/api/v1/auth/login', { data: viewer });
  expect(response.status(), 'viewer login').toBe(200);
  token = (await response.json()).token;
  await context.dispose();
});

async function get(request, path, params) {
  const response = await request.get(apiBaseUrl + path, {
    headers: { Authorization: 'Bearer ' + token },
    params,
  });
  expect(response.status(), path).toBe(200);
  return response;
}

/** RFC 4180 rows: commas, CRLF, quoted cells with doubled quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const money = (value) => Number(value).toFixed(2);

function cells(numbers) {
  return [String(numbers.orders), ...MONEY.map((key) => money(numbers[key]))];
}

/** Months before this one are closed: no test can add an order there (one day for time zones). */
function firstOpenMonth() {
  const yesterday = new Date(Date.now() - 86_400_000);
  return `${yesterday.getUTCFullYear()}-${String(yesterday.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function print(testInfo, title, lines) {
  const table = [`#### ${title}`, '', ...lines, ''].join('\n');
  console.log(table);
  await testInfo.attach(title, { body: table, contentType: 'text/markdown' });
}

test.describe('report numbers for the test report (#188)', () => {
  for (const set of regionSets) {
    test(`${set.name}: ${set.from} to ${set.to}, JSON = CSV`, async ({ request }, testInfo) => {
      const params = { from: set.from, to: set.to };
      const report = await (await get(request, '/api/v1/reports/sales-by-region', params)).json();
      const csv = parseCsv(
        await (await get(request, '/api/v1/reports/sales-by-region.csv', params)).text(),
      );
      const data = csv.slice(1);
      expect(data).toHaveLength(report.regions.length);

      const lines = [
        '| Country | Currency ' + HEADER,
        '|---|---|---:|---:|---:|---:|---:|---:|---:|',
      ];
      report.regions.forEach((region, index) => {
        const [code, , currency, ...numbers] = data[index];
        expect([code, currency, ...numbers], region.country + ' CSV = JSON').toEqual([
          region.country,
          region.currency,
          ...cells(region),
        ]);
        lines.push(`| ${region.country} | ${region.currency} | ${cells(region).join(' | ')} |`);
      });
      const ordersSum = report.regions.reduce((sum, region) => sum + region.orders, 0);
      expect(report.totalOrders).toBe(ordersSum);
      lines.push('', `Orders in all countries: ${report.totalOrders}.`);
      await print(testInfo, `${set.name}: by region, ${set.from} to ${set.to}`, lines);
    });
  }

  for (const set of monthSets) {
    test(`${set.name} ${set.year}: closed months, JSON = CSV`, async ({ request }, testInfo) => {
      const params = { country: set.country, year: String(set.year) };
      const report = await (await get(request, '/api/v1/reports/sales-by-month', params)).json();
      const csv = parseCsv(
        await (await get(request, '/api/v1/reports/sales-by-month.csv', params)).text(),
      );
      const data = csv.slice(1);
      expect(data).toHaveLength(12);

      const lines = ['| Month ' + HEADER, '|---|---:|---:|---:|---:|---:|---:|---:|'];
      report.months.forEach((month, index) => {
        const key = `${set.year}-${String(month.month).padStart(2, '0')}`;
        expect(data[index][0]).toBe(key);
        if (key >= firstOpenMonth()) return;
        expect(data[index].slice(1), key + ' CSV = JSON').toEqual(cells(month));
        lines.push(`| ${key} | ${cells(month).join(' | ')} |`);
      });
      expect(lines.length).toBeGreaterThan(2);
      lines.push('', `Currency ${report.currency}. Only closed months are listed.`);
      await print(testInfo, `${set.name} ${set.year} (${report.currency})`, lines);
    });
  }
});
