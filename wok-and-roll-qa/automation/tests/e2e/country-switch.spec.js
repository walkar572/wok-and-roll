const { test, expect } = require('@playwright/test');
const pricingExamples = require('../../../test-data/pricing-examples.json');
const { addFirecrackerUdon } = require('./helpers/cart');
const { chooseCity, citySwitcher } = require('./helpers/region');

const kaz = pricingExamples.find((example) => example.country === 'KAZ');
if (!kaz) throw new Error('No pricing example found for KAZ.');

// Contract v1.3: the header chooses a city, and the city gives the country, its prices and currency.
// Tashkent is Uzbekistan, Almaty is Kazakhstan.
test('city switch updates currency and exact menu price, and survives reload', async ({ page }) => {
  await page.goto('/menu');
  await expect(citySwitcher(page)).toHaveText('Tashkent');

  const udon = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Firecracker udon', exact: true }),
  });
  await expect(udon).toContainText('48.00 soʻm');

  await chooseCity(page, 'Almaty');
  await expect(udon).toContainText('₸52.00');

  await page.reload();
  await expect(citySwitcher(page)).toHaveText('Almaty');
  await expect(page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Firecracker udon', exact: true }),
  })).toContainText('₸52.00');

  await addFirecrackerUdon(page);
  await page.getByRole('link', { name: /^Cart,/ }).click();
  await expect(page.getByRole('heading', { name: 'Your cart', exact: true })).toBeVisible();
  await expect(page.getByText('VAT (' + kaz.expected.vatRate + '%)', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Price summary' })).toContainText('₸62.40');
});
