const { test, expect, request: playwrightRequest } = require('@playwright/test');
const { randomUUID } = require('crypto');
const { addFirecrackerUdon } = require('./helpers/cart');

// Pickup, delivery, time slots and the keyboard on the checkout page (stories #57, #58, #59, #60;
// QA tasks #165, #166, #167). British English, Tashkent, the first café of UZB. The slot tests
// book only the last four slots of day +6: orders.spec.js uses day +6 at 10:00 and 11:00 only,
// and checkout.spec.js uses day +5.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const country = 'UZB';
const SLOT_DAY = 6;
const ORDER_DAY = 5;
const SLOT_JUST_FULL = 'That time slot has just filled up. Choose another time.';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('selectedLanguage', 'en-GB');
    localStorage.setItem('selectedCountry', 'UZB');
    localStorage.setItem('selectedCity', 'Tashkent');
  });
});

function dateOffset(days, timeZone = 'Asia/Tashkent') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(
    Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + days),
  )
    .toISOString()
    .slice(0, 10);
}

const amountFrom = (text) => Number(text.replace(/[^0-9,.-]/g, '').replace(/,/g, ''));
const cents = (value) => Math.round(Number(value) * 100);

// ---- API helpers ---------------------------------------------------------------------------

async function apiContext() {
  return playwrightRequest.newContext({ baseURL: apiBaseUrl });
}

async function json(response, label) {
  const text = await response.text();
  expect(response.ok(), label + ': ' + text).toBe(true);
  return JSON.parse(text);
}

async function firstCafe(api) {
  const { items } = await json(await api.get('/api/v1/cafes', { params: { country } }), 'cafes');
  expect(items.length).toBeGreaterThan(0);
  return items[0];
}

async function slotsOf(api, cafeId, date) {
  const body = await json(
    await api.get('/api/v1/time-slots', { params: { cafeId, date } }),
    'time slots',
  );
  return body.slots;
}

async function udonItems(api, code = country) {
  const products = await json(
    await api.get('/api/v1/products', { params: { country: code } }),
    'menu',
  );
  const udon = products.find(({ name, inStock }) => name === 'Firecracker udon' && inStock);
  expect(udon, 'in-stock Firecracker udon in ' + code).toBeDefined();
  const detail = await json(
    await api.get('/api/v1/products/' + udon.id, { params: { country: code } }),
    'udon',
  );
  const size = detail.modifiers.find(
    ({ type, priceDelta }) => type === 'SIZE' && Number(priceDelta) === 0,
  );
  return [{ productId: udon.id, quantity: 1, modifierIds: size ? [size.id] : [] }];
}

/** Guest pickup orders through the API until the slot has `leave` places left. */
async function fillSlot(api, cafe, date, start, leave) {
  const items = await udonItems(api);
  const quote = await json(
    await api.post('/api/v1/cart/quote', { data: { country, scenario: 'PICKUP', items } }),
    'quote',
  );
  for (let guard = 0; guard < 10; guard += 1) {
    const slot = (await slotsOf(api, cafe.id, date)).find((candidate) => candidate.start === start);
    if (slot.remaining <= leave) return;
    const response = await api.post('/api/v1/orders', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: {
        country,
        orderDate: date,
        scenario: 'PICKUP',
        cafeId: cafe.id,
        slotStart: start,
        contactName: 'QA Slot Filler',
        contactPhone: '+998901234567',
        expectedTotal: quote.total,
        items,
      },
    });
    expect(response.status(), 'fill ' + start + ': ' + (await response.text())).toBe(201);
  }
  throw new Error('slot ' + start + ' did not fill');
}

// ---- page helpers --------------------------------------------------------------------------

async function addDishAndOpenCheckout(page) {
  await page.goto('/menu');
  await addFirecrackerUdon(page);
  await page.getByRole('link', { name: 'Cart, 1 item', exact: true }).click();
  const quote = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/cart/quote') && response.request().method() === 'POST',
  );
  await page.getByRole('link', { name: 'Checkout', exact: true }).click();
  return (await quote).json();
}

async function chooseDay(page, days) {
  const date = dateOffset(days);
  await page.getByRole('button', { name: /Order date/ }).click();
  await page.locator('[data-day]:not([data-hidden])').first().waitFor();
  const day = page.locator('[data-day="' + date + '"] button');
  if ((await day.count()) === 0) await page.getByRole('button', { name: /next month/i }).click();
  await day.click();
  await expect(page.getByLabel('Time slot')).toBeEnabled();
}

async function slotOptions(page) {
  return page
    .getByLabel('Time slot')
    .locator('option')
    .evaluateAll((options) =>
      options
        .filter((option) => option.value)
        .map((option) => ({
          value: option.value,
          disabled: option.disabled,
          text: option.textContent.trim(),
        })),
    );
}

/** A free slot at random: tests running at the same time then rarely want the same last place. */
async function chooseFreeSlot(page) {
  const options = (await slotOptions(page)).filter((option) => !option.disabled);
  expect(options.length, 'a free slot').toBeGreaterThan(0);
  const free = options[Math.floor(Math.random() * options.length)];
  await page.getByLabel('Time slot').selectOption(free.value);
  return free;
}

function summaryValue(scope, label) {
  return scope
    .getByRole('region', { name: 'Price summary' })
    .locator('dt')
    .filter({ hasText: label })
    .locator('xpath=following-sibling::dd')
    .first()
    .innerText();
}

function detail(page, label) {
  return page
    .locator('.checkout-success__details dt')
    .filter({ hasText: new RegExp('^' + label + '$') })
    .locator('xpath=following-sibling::dd')
    .innerText();
}

async function fillContact(page, address) {
  if (address !== undefined) await page.getByLabel('Delivery address').fill(address);
  await page.getByLabel('Name').fill('QA Checkout Guest');
  await page.getByLabel('Phone').fill('+998901234567');
}

const placeOrder = (page) => page.getByRole('button', { name: 'Place order', exact: true }).click();
const successHeading = (page) =>
  page.getByRole('heading', { name: 'Thanks for your order', exact: true });

// ---- tests ---------------------------------------------------------------------------------

test('pickup: the cafés of the country with address and hours, fee 0.00, café and slot on the success page (#58)', async ({
  page,
}) => {
  const api = await apiContext();
  const { items: cafes } = await json(
    await api.get('/api/v1/cafes', { params: { country } }),
    'cafes',
  );
  await api.dispose();

  await addDishAndOpenCheckout(page);
  const cafeSelect = page.getByLabel('Pickup café');
  await expect(cafeSelect.locator('option:not([value=""])')).toHaveCount(cafes.length);
  await expect(cafeSelect).not.toHaveValue('');
  const cafeId = Number(await cafeSelect.inputValue());
  expect(
    cafes.map(({ id }) => id),
    'the chosen café is a café of the country',
  ).toContain(cafeId);
  const cafeLabel = (await cafeSelect.locator('option:checked').innerText()).trim();
  await expect(page.locator('#checkout-cafe-details')).toContainText(
    /\. Open \d{2}:\d{2}–\d{2}:\d{2}\./,
  );
  await expect.poll(async () => amountFrom(await summaryValue(page, 'Delivery fee'))).toBe(0);

  await chooseDay(page, ORDER_DAY);
  const slot = await chooseFreeSlot(page);
  await fillContact(page);
  await placeOrder(page);

  await expect(successHeading(page)).toBeVisible();
  expect(await detail(page, 'Time slot')).toBe(slot.text);
  expect(await detail(page, 'Pickup café')).toContain(cafeLabel);
  expect(amountFrom(await summaryValue(page, 'Delivery fee'))).toBe(0);
});

test('delivery: the zone fee is its own line added last, the address rules, address and zone on the success page (#59)', async ({
  page,
}) => {
  const api = await apiContext();
  const { items: zones } = await json(
    await api.get('/api/v1/delivery-zones', { params: { country } }),
    'zones',
  );
  await api.dispose();

  await addDishAndOpenCheckout(page);
  await page.getByRole('radio', { name: 'Delivery', exact: true }).click();
  const zoneSelect = page.getByLabel('Delivery zone');
  await expect(zoneSelect.locator('option:not([value=""])')).toHaveCount(zones.length);
  // a zone other than the one already chosen, so the page asks for a new quote
  const current = await zoneSelect.inputValue();
  const zoneId = zones.map(({ id }) => String(id)).find((id) => id !== current);
  const zone = zones.find(({ id }) => String(id) === zoneId);
  const quoted = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/cart/quote') && response.request().method() === 'POST',
  );
  await zoneSelect.selectOption(zoneId);
  const quote = await (await quoted).json();
  await expect(page.locator('#checkout-zone-details')).toContainText('Delivery fee');

  // the fee is the zone fee, on its own line, and it is added after the discount
  expect(cents(quote.deliveryFee)).toBe(cents(zone.fee));
  await expect
    .poll(async () => cents(amountFrom(await summaryValue(page, 'Delivery fee'))))
    .toBe(cents(zone.fee));
  const inclVat = cents(amountFrom(await summaryValue(page, 'Amount incl. VAT')));
  const discount = cents(amountFrom(await summaryValue(page, 'Discount')));
  const total = cents(amountFrom(await summaryValue(page, /^Total$/)));
  expect(total).toBe(inclVat - discount + cents(zone.fee));

  await chooseDay(page, ORDER_DAY);
  await chooseFreeSlot(page);
  const address = page.getByLabel('Delivery address');
  // the field takes at most 200 characters, and fewer than 5 is refused next to the field
  await expect(address).toHaveAttribute('maxlength', '200');
  await fillContact(page, 'Ab 1');
  await placeOrder(page);
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await expect(address).toHaveAccessibleDescription(/Enter an address from 5 to 200 characters\./);
  await expect(successHeading(page)).toHaveCount(0);
  await fillContact(page, 'Amir Temur 15, apt 4');
  await placeOrder(page);
  await expect(successHeading(page)).toBeVisible();
  expect(await detail(page, 'Delivery address')).toContain('Amir Temur 15, apt 4');
  expect(cents(amountFrom(await summaryValue(page, 'Delivery fee')))).toBe(cents(zone.fee));
});

test('full and past slots are disabled and named; the list is the one of the chosen café (#60)', async ({
  page,
}, testInfo) => {
  const api = await apiContext();
  const cafe = await firstCafe(api);
  const date = dateOffset(SLOT_DAY, cafe.timeZone);
  const before = await slotsOf(api, cafe.id, date);
  // the last slot; a retry takes another one, because the first attempt has filled it
  const target = before[before.length - 1 - 2 * testInfo.retry];
  await fillSlot(api, cafe, date, target.start, 0);
  const after = await slotsOf(api, cafe.id, date);
  const today = await slotsOf(api, cafe.id, dateOffset(0, cafe.timeZone));
  await api.dispose();

  await addDishAndOpenCheckout(page);
  await expect(page.getByLabel('Pickup café')).toHaveValue(String(cafe.id));

  await chooseDay(page, SLOT_DAY);
  const options = await slotOptions(page);
  expect(options.map(({ value }) => value)).toEqual(after.map(({ start }) => start));
  after.forEach((slot, index) => {
    expect(options[index].disabled, slot.start).toBe(!slot.available);
  });
  const full = options.find(({ value }) => value === target.start);
  expect(full.disabled).toBe(true);
  expect(full.text).toContain('— full');

  // today: every slot that starts in less than 30 minutes is disabled and named "past"
  // the calendar opens on the month of day +6, so today can be one month back
  await page.getByRole('button', { name: /Order date/ }).click();
  const todayButton = page.locator('[data-day="' + dateOffset(0) + '"] button');
  await page.locator('[data-day]:not([data-hidden])').first().waitFor();
  if ((await todayButton.count()) === 0) {
    await page.getByRole('button', { name: /previous month/i }).click();
  }
  await todayButton.click();
  await expect
    .poll(async () => (await slotOptions(page)).map(({ value }) => value))
    .toEqual(today.map(({ start }) => start));
  const todayOptions = await slotOptions(page);
  today.forEach((slot, index) => {
    expect(todayOptions[index].disabled, 'today ' + slot.start).toBe(!slot.available);
    if (slot.reason === 'PAST') expect(todayOptions[index].text).toContain('— past');
  });
});

test('two guests take the last place of a slot at once: one order, the other is asked to choose again (#60)', async ({
  browser,
}, testInfo) => {
  const api = await apiContext();
  const cafe = await firstCafe(api);
  const date = dateOffset(SLOT_DAY, cafe.timeZone);
  const slots = await slotsOf(api, cafe.id, date);
  const target = slots[slots.length - 2 - 2 * testInfo.retry];
  await fillSlot(api, cafe, date, target.start, 1);

  const guests = [];
  for (let index = 0; index < 2; index += 1) {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem('selectedLanguage', 'en-GB');
      localStorage.setItem('selectedCountry', 'UZB');
      localStorage.setItem('selectedCity', 'Tashkent');
    });
    const page = await context.newPage();
    await addDishAndOpenCheckout(page);
    await chooseDay(page, SLOT_DAY);
    await page.getByLabel('Time slot').selectOption(target.start);
    await fillContact(page);
    guests.push({ context, page });
  }

  // both see one free place and press Place order at the same moment
  await Promise.all(guests.map(({ page }) => placeOrder(page)));
  const outcomes = await Promise.all(
    guests.map(async ({ page }) => {
      const done = successHeading(page);
      const full = page.getByText(SLOT_JUST_FULL).first();
      await expect(done.or(full)).toBeVisible();
      return (await done.count()) > 0 ? 'ordered' : 'slot full';
    }),
  );
  expect([...outcomes].sort()).toEqual(['ordered', 'slot full']);
  // the message is shown once, at the time-slot field: no banner or summary repeats it (#292)
  const { page: tooLate } = guests[outcomes.indexOf('slot full')];
  await expect(tooLate.getByText(SLOT_JUST_FULL)).toHaveCount(1);
  await expect(tooLate.locator('#checkout-slot-error')).toHaveText(SLOT_JUST_FULL);

  const finalSlot = (await slotsOf(api, cafe.id, date)).find(({ start }) => start === target.start);
  expect(finalSlot).toMatchObject({ remaining: 0, available: false, reason: 'FULL' });
  await api.dispose();
  for (const { context } of guests) await context.close();
});

test('the form works with the keyboard and every error is read with its field (#57)', async ({
  page,
}) => {
  await addDishAndOpenCheckout(page);
  await chooseDay(page, ORDER_DAY);
  await chooseFreeSlot(page);

  const name = page.getByLabel('Name');
  const phone = page.getByLabel('Phone');
  await name.focus();
  await page.keyboard.press('Enter');

  // the first wrong field gets the focus; its error is text, linked to the field
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription(/Enter a name from 2 to 100 characters\./);
  await expect(phone).toHaveAttribute('aria-invalid', 'true');
  await expect(phone).toHaveAccessibleDescription(
    /Enter a phone number with \+ and 8 to 15 digits\./,
  );
  await expect(successHeading(page)).toHaveCount(0);

  await page.keyboard.type('QA Keyboard Guest');
  await phone.focus();
  await page.keyboard.type('+998901234567');
  await page.keyboard.press('Enter');
  await expect(successHeading(page)).toBeVisible();
});

test('the checkout fits the screen at 320, 768 and 1200 px for pickup and delivery (#167)', async ({
  page,
}) => {
  await addDishAndOpenCheckout(page);
  for (const width of [320, 768, 1200]) {
    await page.setViewportSize({ width, height: 900 });
    for (const scenario of ['Pickup', 'Delivery']) {
      await page.getByRole('radio', { name: scenario, exact: true }).click();
      const size = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        screen: document.documentElement.clientWidth,
      }));
      expect(size.page, `${scenario} at ${width} px`).toBeLessThanOrEqual(size.screen + 1);
    }
  }
});

test('orders for today: pickup and delivery where a café still has a free slot today (#165)', async () => {
  const api = await apiContext();
  const body = await json(await api.get('/api/v1/countries'), 'countries');
  const codes = (Array.isArray(body) ? body : body.items).map(({ code }) => code);

  // the first café (pickup) and the first zone (delivery) with a free slot today, in any country
  const found = {};
  for (const code of codes) {
    const menu = await json(
      await api.get('/api/v1/products', { params: { country: code } }),
      'menu ' + code,
    );
    if (!menu.some(({ name, inStock }) => name === 'Firecracker udon' && inStock)) continue;
    const { items: cafes } = await json(
      await api.get('/api/v1/cafes', { params: { country: code } }),
      'cafes ' + code,
    );
    const { items: zones } = await json(
      await api.get('/api/v1/delivery-zones', { params: { country: code } }),
      'zones ' + code,
    );
    for (const cafe of cafes) {
      const today = dateOffset(0, cafe.timeZone);
      // the second free slot when there is one, so the slot does not turn "past" meanwhile
      const open = (await slotsOf(api, cafe.id, today)).filter(({ available }) => available);
      const free = open[1] ?? open[0];
      if (!free) continue;
      const base = { country: code, orderDate: today, slotStart: free.start };
      found.PICKUP ??= { ...base, scenario: 'PICKUP', cafeId: cafe.id };
      const zone = zones.find(({ cafeId }) => cafeId === cafe.id);
      if (zone) {
        found.DELIVERY ??= {
          ...base,
          scenario: 'DELIVERY',
          deliveryZoneId: zone.id,
          deliveryAddress: 'Amir Temur 15, apt 4',
        };
      }
    }
    if (found.PICKUP && found.DELIVERY) break;
  }
  expect(Object.keys(found).sort(), 'a café with a free slot today').toEqual([
    'DELIVERY',
    'PICKUP',
  ]);

  for (const order of Object.values(found)) {
    const items = await udonItems(api, order.country);
    const quote = await json(
      await api.post('/api/v1/cart/quote', {
        data: {
          country: order.country,
          scenario: order.scenario,
          items,
          ...(order.deliveryZoneId ? { deliveryZoneId: order.deliveryZoneId } : {}),
        },
      }),
      'quote today',
    );
    const response = await api.post('/api/v1/orders', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: {
        ...order,
        contactName: 'QA Today Guest',
        contactPhone: '+998901234567',
        expectedTotal: quote.total,
        items,
      },
    });
    const text = await response.text();
    expect(response.status(), order.scenario + ' today: ' + text).toBe(201);
    const created = JSON.parse(text);
    expect(created).toMatchObject({
      orderDate: order.orderDate,
      scenario: order.scenario,
      slotStart: order.slotStart,
      total: quote.total,
    });
  }
  await api.dispose();
});
