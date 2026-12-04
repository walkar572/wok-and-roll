const { test, expect, request: playwrightRequest } = require('@playwright/test');

// Reflow (#196 design review, #70, WCAG 1.4.10): at 320, 768 and 1200 px no page scrolls
// sideways, for guests and for every role. The design review of 26 Nov found the signed-in header
// too wide at 768 px. A wide table may scroll inside its own box (`.table-scroll`), the page never.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const WIDTHS = [320, 768, 1200];
const accounts = {
  CUSTOMER: ['customer@wokandroll.test', process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026'],
  VIEWER: ['viewer@wokandroll.test', process.env.VIEWER_PASSWORD || 'ViewerDemo2026'],
  ADMIN: ['admin@wokandroll.test', process.env.ADMIN_PASSWORD || 'AdminDemo2026'],
};
const screens = [
  { role: null, paths: ['/', '/menu', '/cart', '/booking', '/login'] },
  { role: 'CUSTOMER', paths: ['/', '/menu', '/account'] },
  { role: 'VIEWER', paths: ['/admin/reports'] },
  { role: 'ADMIN', paths: ['/admin', '/admin/orders', '/admin/menu', '/admin/reports'] },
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

/** The page width, the screen width and the elements that stick out on the right, for the log. */
function measure() {
  const root = document.documentElement;
  const limit = root.clientWidth + 1;
  const wide = Array.from(document.querySelectorAll('body *'))
    .filter((element) => {
      if (element.closest('.table-scroll, .leaflet-container')) return false;
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.right > limit && getComputedStyle(element).position !== 'fixed';
    })
    .slice(0, 6)
    .map((element) => {
      const name = typeof element.className === 'string' ? element.className.trim() : '';
      const box = element.getBoundingClientRect();
      return `${element.tagName.toLowerCase()}${name ? '.' + name.split(/\s+/).join('.') : ''} (right ${Math.round(box.right)})`;
    });
  return { page: root.scrollWidth, screen: root.clientWidth, wide };
}

for (const { role, paths } of screens) {
  for (const width of WIDTHS) {
    test(`${role ?? 'guest'} at ${width} px: no page scrolls sideways`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      if (role) {
        await page.addInitScript(
          (token) => window.localStorage.setItem('wr.auth', token),
          tokens[role],
        );
      }
      for (const path of paths) {
        await page.goto(path);
        await expect(page.locator('h1').first()).toBeVisible();
        await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
        const result = await page.evaluate(measure);
        expect(
          result.page,
          `${path} at ${width} px is ${result.page} px wide; sticking out: ${result.wide.join(', ') || 'none'}`,
        ).toBeLessThanOrEqual(result.screen + 1);
      }
    });
  }
}

// #297: a desktop browser at 768 px keeps about 15 px for its scrollbar, which headless Chromium
// hides. A transparent 15 px border on the right gives the page the same 753 px. Nothing in the
// header may stick out (no 1 px tolerance here), and each main link stays on one line.
test('guest header at 768 px with a 15 px scrollbar: one line per link, nothing sticks out (#297)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  for (const path of ['/', '/menu', '/booking', '/login']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.addStyleTag({ content: 'html { border-right: 15px solid transparent; }' });
    const result = await page.evaluate(() => {
      // the root always reports the window width; the body ends where the page really ends
      const limit = Math.round(document.body.getBoundingClientRect().right);
      const header = document.querySelector('header.site-header');
      const sticking = Array.from(header.querySelectorAll('*'))
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && box.right > limit + 0.5;
        })
        .map((element) => {
          const box = element.getBoundingClientRect();
          const name = String(element.className).trim().split(/\s+/).join('.');
          return `${element.tagName.toLowerCase()}.${name} (right ${Math.round(box.right)}, width ${Math.round(box.width)})`;
        });
      const links = Array.from(document.querySelectorAll('.desktop-nav .main-nav__link')).map(
        (link) => {
          const range = document.createRange();
          range.selectNodeContents(link);
          const tops = new Set(Array.from(range.getClientRects()).map((box) => Math.round(box.top)));
          return { text: link.textContent.trim(), lines: tops.size };
        },
      );
      return { screen: limit, sticking, links };
    });
    expect(result.screen).toBe(753);
    expect(result.sticking, `${path}: header parts past ${result.screen} px`).toEqual([]);
    expect(result.links.length, `${path}: main links`).toBe(3);
    for (const { text, lines } of result.links) {
      expect(lines, `${path}: "${text}" is on ${lines} lines`).toBe(1);
    }
  }
});
