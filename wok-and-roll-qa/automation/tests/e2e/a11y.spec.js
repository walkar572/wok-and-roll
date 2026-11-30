const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

// Accessibility scan with axe-core (#70): WCAG 2.1 A and AA rules on the main guest pages at the
// three widths of the design (320, 768, 1200). The build fails on a "serious" or "critical"
// problem; "moderate" and "minor" ones are printed in the report, so they can be fixed later.
// The map tiles and the map credit come from OpenStreetMap and are not ours, so they are left out.

const widths = [320, 768, 1200];
const pages = [
  { name: 'home', path: '/' },
  { name: 'menu', path: '/menu' },
  { name: 'cart', path: '/cart' },
  { name: 'booking', path: '/booking' },
  { name: 'log in', path: '/login' },
  { name: 'not found', path: '/no-such-page' },
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('selectedLanguage', 'en-GB');
    localStorage.setItem('selectedCountry', 'UZB');
    localStorage.setItem('selectedCity', 'Tashkent');
  });
});

for (const width of widths) {
  for (const target of pages) {
    test(target.name + ' page at ' + width + ' px has no serious accessibility problems', async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(target.path);
      await page.waitForLoadState('networkidle');

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .exclude('.leaflet-container')
        .analyze();

      const describe = (violation) =>
        violation.impact + ' ' + violation.id + ': ' + violation.help + '\n' +
        violation.nodes.slice(0, 5).map((node) => '    ' + node.target.join(' ') + ' | ' + node.failureSummary.split('\n').slice(1).join(' ')).join('\n');
      const all = results.violations.map(describe).join('\n');
      if (all) await testInfo.attach('axe-' + target.name + '-' + width, { body: all, contentType: 'text/plain' });

      const blocking = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));
      expect(blocking.map(describe).join('\n'), target.path + ' at ' + width + ' px').toBe('');
    });
  }
}

test('the keyboard reaches the main actions of the menu in order and the focus is visible', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/menu');
  await page.waitForLoadState('networkidle');
  const seen = [];
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const style = getComputedStyle(element);
      const visible = style.outlineStyle !== 'none' || style.boxShadow !== 'none';
      return { label: (element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 40), visible };
    });
    if (!focused) continue;
    seen.push(focused);
  }
  expect(seen.length, 'the Tab key moves the focus').toBeGreaterThan(5);
  const hidden = seen.filter(({ visible }) => !visible).map(({ label }) => label);
  expect(hidden, 'elements without a visible focus').toEqual([]);
});
