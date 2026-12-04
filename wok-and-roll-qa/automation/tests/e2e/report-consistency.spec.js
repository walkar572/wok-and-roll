const fs = require('fs');
const { test, expect } = require('@playwright/test');

// Report consistency on the web (#188, api-contract.md §3.16 to §3.19). The reports page must
// show exactly the numbers of the API, and the CSV the page saves must have the same rows. The
// API, the CSV and the PDF text are compared with the reference SQL in the backend test
// ReportConsistencyIntegrationTest, so together the web page, the API, the CSV, the PDF and the
// database are checked as one chain. The texts are British English, the language of the first
// visit.

// July 2026 is closed: the seed (#171) has orders there and no test can place a new one.
const FROM = '2026-07-01';
const TO = '2026-07-31';
const MONTH_COUNTRY = 'GEO';
const MONTH_YEAR = 2026;
const MONEY = ['subtotal', 'vat', 'discount', 'deliveryFee', 'total', 'averageCheck'];

async function logInAsViewer(page) {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill('viewer@wokandroll.test');
  await page.getByLabel('Password', { exact: true }).fill('ViewerDemo2026');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/reports$/);
}

function isReport(response, name, params) {
  const url = new URL(response.url());
  if (!url.pathname.endsWith('/api/v1/reports/' + name)) return false;
  return Object.entries(params).every(([key, value]) => url.searchParams.get(key) === value);
}

/** "48,000.00 soʻm", "£9.95" or "2 590,00 ₸" → only the digits: "4800000", "995", "259000". */
function digitsOf(text) {
  return text.replace(/\D/g, '');
}

/** The same digits from an API number: 48000 → "4800000", 9.95 → "995", 0 → "000". */
function moneyDigits(value) {
  return Number(value).toFixed(2).replace('.', '');
}

function cents(value) {
  return Math.round(Number(value) * 100);
}

async function cellTexts(rows) {
  return rows.evaluateAll((elements) =>
    elements.map((row) =>
      Array.from(row.querySelectorAll('th, td'), (cell) => cell.textContent.trim()),
    ),
  );
}

/** One table row: a name, the orders, then the six money columns in the order of the page. */
function expectRowEqualsApi(cells, numbers, label) {
  expect(cells, label).toHaveLength(2 + MONEY.length);
  expect(cells[0], label + ' name').not.toBe('');
  expect(cells[1], label + ' orders').toBe(String(numbers.orders));
  MONEY.forEach((key, index) => {
    expect(digitsOf(cells[index + 2]), `${label} ${key}`).toBe(moneyDigits(numbers[key]));
  });
}

/** RFC 4180: commas, CRLF, quoted cells with doubled quotes; a UTF-8 BOM is dropped. */
function parseCsv(text) {
  const source = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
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
    } else if (char === '\r' && source[i + 1] === '\n') {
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

async function saveCsv(page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const file = await download;
  const text = fs.readFileSync(await file.path(), 'utf8');
  expect(text, 'CSV line ends are CRLF').toContain('\r\n');
  expect(text.replace(/\r\n/g, ''), 'no bare line feed').not.toContain('\n');
  return { name: file.suggestedFilename(), rows: parseCsv(text) };
}

/** Months before this key are closed: no test can add an order there (one day for time zones). */
function firstOpenMonth() {
  const yesterday = new Date(Date.now() - 86_400_000);
  return `${yesterday.getUTCFullYear()}-${String(yesterday.getUTCMonth() + 1).padStart(2, '0')}`;
}

test.describe('reports page: the web, the API and the CSV have the same numbers', () => {
  test('by country: the table equals the API, the CSV equals the table, the PDF uses the header token', async ({
    page,
  }) => {
    await logInAsViewer(page);

    await page.getByLabel('From', { exact: true }).fill(FROM);
    await page.getByLabel('To', { exact: true }).fill(TO);
    const loaded = page.waitForResponse((response) =>
      isReport(response, 'sales-by-region', { from: FROM, to: TO }),
    );
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    const response = await loaded;
    expect(response.status()).toBe(200);
    const report = await response.json();

    // the seed is in the period, every country is there and the header count is the sum
    expect(report.regions.length).toBeGreaterThanOrEqual(7);
    expect(report.regions.some((region) => region.orders > 0)).toBe(true);
    const ordersSum = report.regions.reduce((sum, region) => sum + region.orders, 0);
    expect(report.totalOrders).toBe(ordersSum);
    await expect(page.locator('#region-title + p')).toContainText(
      `${FROM} – ${TO} · orders in all countries: ${report.totalOrders}`,
    );

    // TC-188-01, TC-188-05, TC-188-06: the page equals the API row by row, in the same order
    const table = page.getByRole('table', { name: 'Sales by country, each in its own currency' });
    await expect(table.locator('tbody tr')).toHaveCount(report.regions.length);
    const rows = await cellTexts(table.locator('tbody tr'));
    report.regions.forEach((region, index) => {
      expectRowEqualsApi(rows[index], region, region.country);
      // the average bill is total / orders, half up, and 0.00 without orders
      const expected = region.orders === 0 ? 0 : Math.round(cents(region.total) / region.orders);
      expect(cents(region.averageCheck), region.country + ' average bill').toBe(expected);
    });

    // TC-188-03: the CSV saved from the page has the same rows as the table
    const csv = await saveCsv(page);
    expect(csv.name).toBe(`wok-and-roll-sales-by-region_${FROM}_${TO}.csv`);
    expect(csv.rows[0]).toEqual(['country', 'countryName', 'currency', 'orders', ...MONEY]);
    const data = csv.rows.slice(1);
    expect(data).toHaveLength(report.regions.length);
    report.regions.forEach((region, index) => {
      const [code, , currency, orders, ...money] = data[index];
      expect(code).toBe(region.country);
      expect(currency).toBe(region.currency);
      expect(orders).toBe(String(region.orders));
      MONEY.forEach((key, column) => {
        expect(money[column], `${region.country} ${key} in the CSV`).toBe(
          Number(region[key]).toFixed(2),
        );
      });
    });

    // TC-187-46: the PDF has the filters of the page and the token goes in the header only
    const pdfLoaded = page.waitForResponse((answer) =>
      isReport(answer, 'sales.pdf', { from: FROM, to: TO }),
    );
    await page.getByRole('button', { name: 'Generate PDF', exact: true }).click();
    const pdf = await pdfLoaded;
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    expect(pdf.url()).not.toMatch(/token|bearer|eyJ/i);
    expect(await pdf.request().headerValue('authorization')).toMatch(/^Bearer \S+$/);
    await expect(
      page.getByText(/The PDF is ready: wok-and-roll-sales_2026-07-01_2026-07-31_/),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'PDF preview' })).toBeVisible();
  });

  test('by month: the table, the year line, the KPIs and the CSV equal the API', async ({
    page,
  }) => {
    await logInAsViewer(page);

    const loaded = page.waitForResponse((response) =>
      isReport(response, 'sales-by-month', {
        country: MONTH_COUNTRY,
        year: String(MONTH_YEAR),
      }),
    );
    // The segmented control draws the radio under its label, so the label gets the click.
    await page.locator('label.segmented__option', { hasText: 'Month' }).click();
    await expect(page.getByRole('radio', { name: 'Month', exact: true })).toBeChecked();
    await page.locator('#report-country').selectOption(MONTH_COUNTRY);
    await page.locator('#report-year').selectOption(String(MONTH_YEAR));
    const response = await loaded;
    expect(response.status()).toBe(200);
    const report = await response.json();
    expect(report.months.map(({ month }) => month)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);

    // TC-188-11: the year is the sum of the 12 months
    expect(report.totals.orders).toBe(report.months.reduce((sum, m) => sum + m.orders, 0));
    for (const key of ['subtotal', 'vat', 'discount', 'deliveryFee', 'total']) {
      const sum = report.months.reduce((total, m) => total + cents(m[key]), 0);
      expect(cents(report.totals[key]), 'year ' + key).toBe(sum);
    }

    // TC-188-07: every month and the year line on the page equal the API
    const table = page.getByRole('table', { name: new RegExp(`, ${report.currency}$`) });
    await expect(table.locator('tbody tr')).toHaveCount(12);
    const rows = await cellTexts(table.locator('tbody tr'));
    report.months.forEach((month, index) => {
      expectRowEqualsApi(rows[index], month, `month ${month.month}`);
    });
    const [yearLine] = await cellTexts(table.locator('tfoot tr'));
    expectRowEqualsApi(yearLine, report.totals, 'year line');

    // TC-188-10: the KPIs above the chart are the year totals
    const kpiTexts = await page
      .locator(`dl[aria-label="Year ${MONTH_YEAR}, ${report.currency}"] dd`)
      .allTextContents();
    expect(kpiTexts).toHaveLength(1 + MONEY.length);
    expectRowEqualsApi(['Year', ...kpiTexts], report.totals, 'KPIs');

    // TC-188-09: the CSV has 12 months like 2026-01. Tests running in parallel can add orders
    // from today on, so only the closed months must be equal to the table to the cent.
    const csv = await saveCsv(page);
    expect(csv.name).toBe(`wok-and-roll-sales-by-month_${MONTH_COUNTRY}_${MONTH_YEAR}.csv`);
    expect(csv.rows[0]).toEqual(['month', 'orders', ...MONEY]);
    const data = csv.rows.slice(1);
    expect(data.map(([key]) => key)).toEqual(
      report.months.map(({ month }) => `${MONTH_YEAR}-${String(month).padStart(2, '0')}`),
    );
    const closed = data.filter(([key]) => key < firstOpenMonth());
    expect(closed.length).toBeGreaterThan(0);
    for (const [key, orders, ...money] of closed) {
      const month = report.months[Number(key.slice(5)) - 1];
      expect(orders, key + ' orders in the CSV').toBe(String(month.orders));
      MONEY.forEach((name, column) => {
        expect(money[column], `${key} ${name} in the CSV`).toBe(Number(month[name]).toFixed(2));
      });
    }
  });
});
