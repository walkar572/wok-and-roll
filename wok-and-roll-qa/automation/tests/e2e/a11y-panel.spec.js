const { test, expect, request: playwrightRequest } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { addFirecrackerUdon } = require('./helpers/cart');

// Accessibility audit, part 2 (#70): the pages behind a login and the checkout, which a11y.spec.js
// does not open. axe-core with the WCAG 2.1 A and AA rules (contrast, labels, ARIA, names) at the
// three widths of the design and at 640 px, which is a 1280 px window at 200% zoom. The build
// fails on a "serious" or "critical" problem. Every page is also checked for sideways scroll at
// 640 px, and the panel is walked with the Tab key: every focused element has a visible focus.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const WIDTHS = [320, 640, 768, 1200];
const accounts = {
  CUSTOMER: ['customer@wokandroll.test', process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026'],
  STAFF: ['staff@wokandroll.test', process.env.STAFF_PASSWORD || 'StaffDemo2026'],
  VIEWER: ['viewer@wokandroll.test', process.env.VIEWER_PASSWORD || 'ViewerDemo2026'],
  ADMIN: ['admin@wokandroll.test', process.env.ADMIN_PASSWORD || 'AdminDemo2026'],
};
const screens = [
  { name: 'checkout', role: null, path: '/checkout', withCart: true },
  { name: 'panel login', role: null, path: '/admin/login' },
  { name: 'my orders', role: 'CUSTOMER', path: '/account' },
  { name: 'café orders', role: 'STAFF', path: '/admin/cafe-orders' },
  { name: 'reports', role: 'VIEWER', path: '/admin/reports' },
  { name: 'overview', role: 'ADMIN', path: '/admin' },
  { name: 'orders', role: 'ADMIN', path: '/admin/orders' },
  { name: 'bookings', role: 'ADMIN', path: '/admin/bookings' },
  { name: 'users', role: 'ADMIN', path: '/admin/users' },
  { name: 'cafés', role: 'ADMIN', path: '/admin/cafes' },
  { name: 'menu admin', role: 'ADMIN', path: '/admin/menu' },
];

const tokens = {};

test.beforeAll(async () => {
  const context = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
  for (const [role, [email, password]] of Object.entries(accounts)) {
    const response = await context.post('/api/v1/auth/login', { data: { email, password } });
    expect(response.status(), role + ' login').toBe(200);
    tokens[role] = (await response.json()).token;
  }
  await context.dispose();
});

async function open(page, screen, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ token }) => {
      localStorage.setItem('selectedLanguage', 'en-GB');
      localStorage.setItem('selectedCountry', 'UZB');
      localStorage.setItem('selectedCity', 'Tashkent');
      if (token) localStorage.setItem('wr.auth', token);
    },
    { token: screen.role ? tokens[screen.role] : null },
  );
  if (screen.withCart) {
    await page.goto('/menu');
    await addFirecrackerUdon(page);
  }
  await page.goto(screen.path);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
}

const describe = (violation) =>
  `${violation.impact} ${violation.id}: ${violation.help}\n` +
  violation.nodes
    .slice(0, 5)
    .map(
      (node) =>
        `  ${node.target.join(' ')} | ${node.failureSummary.split('\n').slice(1).join(' ')}`,
    )
    .join('\n');

for (const screen of screens) {
  for (const width of WIDTHS) {
    test(`${screen.name} at ${width} px: no serious accessibility problem`, async ({
      page,
    }, testInfo) => {
      await open(page, screen, width);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .exclude('.leaflet-container')
        .analyze();
      const all = results.violations.map(describe).join('\n');
      if (all) {
        await testInfo.attach(`axe-${screen.name}-${width}`, {
          body: all,
          contentType: 'text/plain',
        });
      }
      const blocking = results.violations.filter(({ impact }) =>
        ['serious', 'critical'].includes(impact),
      );
      expect(blocking.map(describe).join('\n'), `${screen.path} at ${width} px`).toBe('');

      if (width === 640) {
        // 200% zoom: the content reflows, nothing scrolls sideways
        const size = await page.evaluate(() => ({
          page: document.documentElement.scrollWidth,
          screen: document.documentElement.clientWidth,
        }));
        expect(size.page, `${screen.path} at 200% zoom`).toBeLessThanOrEqual(size.screen + 1);
      }
    });
  }
}

test('the admin panel works with the Tab key and the focus is always visible', async ({ page }) => {
  await open(page, { role: 'ADMIN', path: '/admin/orders' }, 1200);
  const seen = [];
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press('Tab');
    // The focus is visible when the focused element looks different from the same element
    // without the focus: an outline, a shadow, a border or a background colour.
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const look = (style) =>
        [
          style.outlineStyle,
          style.outlineWidth,
          style.outlineColor,
          style.boxShadow,
          style.borderColor,
          style.backgroundColor,
        ].join('|');
      const withFocus = look(getComputedStyle(element));
      element.blur();
      const withoutFocus = look(getComputedStyle(element));
      element.focus();
      const name = (element.getAttribute('aria-label') || element.textContent || '').trim();
      return {
        label: `${element.tagName.toLowerCase()}${element.id ? '#' + element.id : ''} ${name.slice(0, 40)}`,
        visible: withFocus !== withoutFocus,
      };
    });
    if (focused) seen.push(focused);
  }
  expect(seen.length, 'the Tab key moves the focus').toBeGreaterThan(5);
  // the skip link comes first, so the panel menu can be skipped
  expect(seen[0].label).toMatch(/skip/i);
  expect(
    seen.filter(({ visible }) => !visible).map(({ label }) => label),
    'elements without a visible focus',
  ).toEqual([]);
});
