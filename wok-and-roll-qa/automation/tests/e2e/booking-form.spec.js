const { test, expect } = require('@playwright/test');

// The booking form on the page (story #61, QA task #191, test cases 62-table-booking.md
// TC-191-31 to 39): the messages next to the fields, the keyboard and the confirmation. British
// English, Tashkent.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('selectedLanguage', 'en-GB');
    localStorage.setItem('selectedCountry', 'UZB');
    localStorage.setItem('selectedCity', 'Tashkent');
  });
});

async function openForm(page) {
  await page.goto('/booking');
  const cafe = page.getByLabel('Café', { exact: true });
  await expect(cafe.locator('option').nth(1)).toBeAttached();
  if (!(await cafe.inputValue())) await cafe.selectOption({ index: 1 });
  const time = page.getByLabel('Time', { exact: true });
  await expect(time).toBeEnabled();
  return { cafe, time };
}

async function firstBookableTime(time) {
  // the second free time when there is one: the first can turn "too soon" while the test runs
  const value = await time.evaluate((element) => {
    const free = [...element.options].filter((option) => option.value && !option.disabled);
    return (free[1] ?? free[0])?.value;
  });
  expect(value, 'a bookable time').toBeTruthy();
  return value;
}

test('an empty form shows a message next to each field, the focus goes to the first, and the keyboard books the table (#61, #191)', async ({
  page,
}) => {
  const { time } = await openForm(page);
  const name = page.getByLabel('Name', { exact: true });
  const phone = page.getByLabel('Phone', { exact: true });
  const book = page.getByRole('button', { name: 'Book a table' });

  await book.click();
  // the focused field is a wrong one and its message is read with it
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-invalid')))
    .toBe('true');
  for (const [field, message] of [
    [time, /Choose a time\./],
    [name, /Enter a name from 2 to 100 characters\./],
    [phone, /Enter a phone number with \+ and 8 to 15 digits\./],
  ]) {
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(message);
  }
  await expect(page.getByText('See you soon!')).toHaveCount(0);

  // guests: more than 8 is refused with the text of the contract
  await page.getByLabel('Guests').fill('9');
  await book.click();
  await expect(
    page.getByText('For more than 8 guests, please call the café.').first(),
  ).toBeVisible();

  // now with the keyboard: type into the fields and send with Enter
  await time.focus();
  await time.selectOption(await firstBookableTime(time));
  await page.getByLabel('Guests').fill('2');
  await name.focus();
  await page.keyboard.type('QA Keyboard Booking');
  await phone.focus();
  await page.keyboard.type('+998901234567');
  const created = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/bookings') && response.request().method() === 'POST',
  );
  await page.keyboard.press('Enter');
  const response = await created;
  expect(response.status(), await response.text()).toBe(201);
  const booking = await response.json();

  // the confirmation: number, date, time to end time, guests and table
  await expect(page.getByText('See you soon!')).toBeVisible();
  await expect(page.getByText(booking.bookingNumber, { exact: true })).toBeVisible();
  await expect(page.getByText(`2 (table for ${booking.tableSeats})`)).toBeVisible();
  expect(booking.status).toBe('CONFIRMED');
});
