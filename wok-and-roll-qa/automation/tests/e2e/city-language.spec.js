const { test, expect } = require('@playwright/test');
const pricingExamples = require('../../../test-data/pricing-examples.json');
const { kk, uz } = require('./helpers/text');
const { chooseCity, chooseLanguage, citySwitcher, languageSwitcher, startInUzbek } = require('./helpers/region');

const kaz = pricingExamples.find((example) => example.country === 'KAZ');
if (!kaz) throw new Error('No pricing example found for KAZ.');

// The demo prices of pricing-examples.json (the QA runs with REAL_PRICES=false), with the sign of
// the currency; the sum has no sign, so its name. A no-break space before the sign: \s.
const udonInUzbekistan = /48,00\ssoʻm/;
const udonInKazakhstan = /52,00\s₸/;
// One udon in KAZ: 52.00 + VAT 20 % 10.40 = 62.40, below the 100 threshold: no discount.
const cartTotalInKazakhstan = /62,40\s₸/;

test.beforeEach(({ page }) => startInUzbek(page));

const udonCard = (page, name) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

// Adds one Firecracker udon with the texts of the given language (helpers/cart.js is in English).
async function addUdon(page, text) {
  await udonCard(page, text.udon).getByRole('button', { name: text.udonAction }).click();
  const details = page.getByRole('dialog');
  await expect(details.getByRole('heading', { name: text.udon, exact: true })).toBeVisible();
  await details.getByRole('button', { name: text.add }).click();
}

test('the city changes the prices and the currency, the language stays; both survive a reload', async ({ page }) => {
  await page.goto('/menu');
  await expect(citySwitcher(page)).toHaveText(uz.tashkent);
  await expect(languageSwitcher(page)).toHaveText('UZ');
  await expect(page.locator('html')).toHaveAttribute('lang', /^uz/);
  await expect(udonCard(page, uz.udon)).toContainText(udonInUzbekistan);

  // Almaty: tenge, and still Uzbek (contract v1.3: the city does not depend on the language).
  await chooseCity(page, uz.almaty);
  await expect(page.locator('html')).toHaveAttribute('lang', /^uz/);
  await expect(udonCard(page, uz.udon)).toContainText(udonInKazakhstan);

  // Kazakh: the texts change, the prices stay.
  await chooseLanguage(page, 'KK');
  await expect(page.locator('html')).toHaveAttribute('lang', /^kk/);
  await expect(udonCard(page, kk.udon)).toContainText(udonInKazakhstan);

  await page.reload();
  await expect(citySwitcher(page)).toHaveText(kk.almaty);
  await expect(languageSwitcher(page)).toHaveText('KK');
  await expect(udonCard(page, kk.udon)).toContainText(udonInKazakhstan);

  await addUdon(page, kk);
  await page.getByRole('link', { name: kk.cartLink }).click();
  await expect(page.getByRole('heading', { name: kk.cartTitle, exact: true })).toBeVisible();
  await expect(page.getByText(kk.vat(kaz.expected.vatRate), { exact: true })).toBeVisible();
  const receipt = page.getByRole('region', { name: kk.priceSummary });
  await expect(receipt).toContainText(cartTotalInKazakhstan);
  // The receipt lists the dish with its quantity and unit price too.
  const receiptLine = receipt.getByRole('listitem');
  await expect(receiptLine).toHaveCount(1);
  await expect(receiptLine).toContainText(kk.udon);
  await expect(receiptLine).toContainText(/1\s×\s52,00\s₸/);
});

test('British English and pounds in London; the brand words of the title stay', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 });
  await page.goto('/');
  // textContent: the <br> between the two brand words gives no text
  await expect(title).toHaveText(/^Wok\.\s*Roll\. Yana bir bor\.$/);

  await chooseCity(page, uz.london);
  await expect(title).toHaveText(/^Wok\.\s*Roll\. Yana bir bor\.$/);
  await chooseLanguage(page, 'EN-GB');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  await expect(title).toHaveText(/^Wok\.\s*Roll\. Repeat\.$/);

  await page.goto('/menu');
  const udon = udonCard(page, 'Firecracker udon');
  await expect(udon).toContainText('£50.50');
  await expect(udon).toContainText('350 g');
  await expect(page.getByRole('link', { name: 'Cart, 0 items', exact: true })).toBeVisible();
});

test('American English and dollars in Boston, with roll sets cheaper than their rolls', async ({ page }) => {
  await page.goto('/menu');
  await chooseLanguage(page, 'EN-US');
  await chooseCity(page, uz.boston);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.getByText('Prices for Boston, United States')).toBeVisible();
  await expect(udonCard(page, 'Firecracker udon')).toContainText('$53.00');
  await expect(page.getByRole('link', { name: 'Cart, 0 items', exact: true })).toBeVisible();

  // Philadelphia set: $175.00 instead of 2 Philadelphia rolls and a California roll ($210.50).
  const set = udonCard(page, 'Philadelphia set');
  await expect(set).toContainText(/2\s×\sPhiladelphia roll, California roll/);
  await expect(set).toContainText('$175.00');
  await expect(set).toContainText('Separately: $210.50');
  await expect(set).toContainText('Save 17%');

  // The modal lists the dishes of the set too.
  await set.getByRole('button', { name: /Philadelphia set/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveText([/2\s×\sPhiladelphia roll/, 'California roll']);
  await expect(dialog).toContainText('Separately: $210.50');
});
