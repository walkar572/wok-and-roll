const { test, expect } = require('@playwright/test');
const { startInUzbek } = require('./helpers/region');

// Panko, the mascot: in the corner of every page of the shop, not in the admin panel. The texts
// are Uzbek, chosen before the page opens.
test.beforeEach(({ page }) => startInUzbek(page));

const panko = 'Wok & Roll oshpazi Panko bilan chat';

test('a click on Panko opens the chat beside him; the arrow in the corner tucks him away and brings him back', async ({
  page,
}) => {
  await page.goto('/menu');
  const button = page.getByRole('button', { name: panko });
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'false');

  // the chat opens and Escape closes it, back to Panko (panko-chat.spec.js: the chat itself)
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const chat = page.getByRole('dialog', { name: 'Panko' });
  await expect(chat).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chat).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await expect(chat).toBeVisible();

  // the arrow button hides him, and it is remembered on every page, also after a reload
  await page.getByRole('button', { name: 'Pankoni yashirish' }).click();
  await expect(button).toHaveCount(0);
  await expect(chat).toHaveCount(0);
  await page.goto('/');
  await page.reload();
  await expect(page.getByRole('button', { name: panko })).toHaveCount(0);

  // the same button brings him back
  const show = page.getByRole('button', { name: 'Pankoni koʻrsatish' });
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await show.click();
  await expect(page.getByRole('button', { name: panko })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pankoni yashirish' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

test('Panko is not in the admin panel', async ({ page }) => {
  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: panko })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pankoni yashirish' })).toHaveCount(0);
});

// At 320 px he stands at the end of the page, above the footer: on the first screen and at the end
// of a page, no button, link or field is under him or his arrow.
test('at 320 px Panko never covers a button', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const coveredControls = () =>
    page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.mascot__button, .mascot-toggle')].map((element) =>
        element.getBoundingClientRect(),
      );
      const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return [...document.querySelectorAll('a, button, input, select, textarea')]
        // checkVisibility: not the buttons of a closed <details>
        .filter((element) => !element.closest('.mascot-dock') && element.checkVisibility())
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && boxes.some((dock) => overlaps(box, dock));
        })
        .map((element) => element.getAttribute('aria-label') || element.textContent.trim());
    });
  for (const path of ['/', '/menu', '/cart', '/checkout', '/booking', '/login']) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: panko })).toBeAttached();
    await page.waitForLoadState('networkidle');
    expect(await coveredControls(), path + ', first screen').toEqual([]);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByRole('button', { name: panko })).toBeInViewport();
    expect(await coveredControls(), path + ', end of the page').toEqual([]);
  }
});

test('with reduced motion Panko holds still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/menu');
  const button = page.getByRole('button', { name: panko });
  await expect(button).toBeVisible();
  const running = await page.evaluate(() =>
    [...document.querySelectorAll('.mascot-dock, .mascot-dock *')].flatMap((element) =>
      element.getAnimations().map((animation) => animation.animationName || 'transition'),
    ),
  );
  expect(running).toEqual([]);
});
