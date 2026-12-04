const { test, expect } = require('@playwright/test');
const { citySwitcher, languageSwitcher } = require('./helpers/region');

// The first visit: Tashkent (never "All cities") and English (UK).
test('home shows the city and the language of the first visit, and the menu page opens', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/.+/);
  await expect(citySwitcher(page)).toHaveText('Tashkent');
  await expect(languageSwitcher(page)).toHaveText('EN-GB');

  await page.goto('/menu');
  await expect(page).toHaveURL(/\/menu\/?$/);
  await expect(page.getByRole('heading', { name: 'The menu', exact: true })).toBeVisible();
});

test('the menu marks spicy and vegetarian dishes; the tab title has a short dash', async ({ page }) => {
  await page.goto('/menu');
  await expect(page).toHaveTitle(/ - Wok & Roll$/);
  // red for spicy, green for vegetarian, under the dish
  await expect(page.locator('.menu-card .dish-mark--spicy').first()).toHaveText('Spicy');
  await expect(page.locator('.menu-card .dish-mark--vegetarian').first()).toHaveText('Vegetarian');
});
