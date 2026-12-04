const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('selectedLanguage', 'en-GB');
    localStorage.setItem('selectedCountry', 'UZB');
    localStorage.setItem('selectedCity', 'Tashkent');
  });
});

test('a guest books a table and sees the booking number', async ({ page }) => {
  await page.goto('/booking');

  const cafe = page.getByLabel('Café', { exact: true });
  await expect(cafe.locator('option').nth(1)).toBeAttached();
  if (!(await cafe.inputValue())) await cafe.selectOption({ index: 1 });

  const time = page.getByLabel('Time', { exact: true });
  await expect(time).toBeEnabled();
  // the second free time when there is one: the first can turn "too soon" while the test runs
  const firstBookableTime = await time.evaluate((element) => {
    const free = [...element.options].filter((option) => option.value && !option.disabled);
    return (free[1] ?? free[0])?.value;
  });
  expect(firstBookableTime).toBeTruthy();
  await time.selectOption(firstBookableTime);
  await page.getByLabel('Guests').fill('2');
  await page.getByLabel('Name', { exact: true }).fill('QA Booking Guest');
  await page.getByLabel('Phone', { exact: true }).fill('+998901234567');

  const bookingResponse = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/bookings') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Book a table' }).click();

  const response = await bookingResponse;
  expect(response.status(), await response.text()).toBe(201);
  const booking = await response.json();
  expect(booking.bookingNumber).toMatch(/^BK-[0-9A-HJKMNP-TV-Z]{8}$/);
  await expect(page.getByText(booking.bookingNumber, { exact: true })).toBeVisible();
});
