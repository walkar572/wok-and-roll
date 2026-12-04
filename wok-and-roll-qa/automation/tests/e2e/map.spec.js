const { test, expect } = require('@playwright/test');

// The map of the cafés on the home page. It needs WebGL and the OpenFreeMap tiles; the list next to
// it does not. The tests answer the map style themselves, so they do not depend on the network.
// WebGL without a graphics card is slow, so the map gets more time than the default 5 s.
const mapTime = { timeout: 15_000 };
const style = 'https://tiles.openfreemap.org/styles/positron';
const plainStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f1ede4' } }],
};

test('the map credits OpenStreetMap in plain sight', async ({ page }) => {
  await page.route(style, (route) => route.fulfill({ json: plainStyle }));
  await page.goto('/');
  // always open, never behind an "i" button
  await expect(page.getByRole('link', { name: '© OpenStreetMap', exact: true })).toBeVisible(mapTime);
  await expect(page.getByRole('link', { name: '© OpenStreetMap', exact: true })).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/copyright',
  );
});

test('without the map the cafés are still listed and can be booked', async ({ page }) => {
  await page.route(style, (route) => route.abort());
  await page.goto('/');
  const cafes = page.getByRole('region', { name: 'Our cafés', exact: true });
  await expect(cafes).toContainText(
    'The map is not available right now. All the addresses are in the list.',
    mapTime,
  );
  await expect(cafes.getByRole('article')).toHaveCount(2);
  await cafes.getByRole('link', { name: /^Book a table: / }).first().click();
  await expect(page).toHaveURL(/\/booking\?cafe=\d+$/);
});
