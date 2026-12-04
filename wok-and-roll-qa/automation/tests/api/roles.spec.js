const { test, expect, request: playwrightRequest } = require('@playwright/test');

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());

const identities = [
  { name: 'guest', role: null },
  {
    name: 'customer', role: 'CUSTOMER', email: 'customer@wokandroll.test',
    password: process.env.CUSTOMER_PASSWORD || 'CustomerDemo2026',
  },
  {
    name: 'staff', role: 'STAFF', email: 'staff@wokandroll.test',
    password: process.env.STAFF_PASSWORD || 'StaffDemo2026',
  },
  {
    name: 'viewer', role: 'VIEWER', email: 'viewer@wokandroll.test',
    password: process.env.VIEWER_PASSWORD || 'ViewerDemo2026',
  },
  {
    name: 'admin', role: 'ADMIN', email: 'admin@wokandroll.test',
    password: process.env.ADMIN_PASSWORD || 'AdminDemo2026',
  },
];

const matrix = [
  { group: 'public', path: '/api/v1/countries', expected: [200, 200, 200, 200, 200] },
  // Panko's status (§3.21) is public for everyone, with or without an API key on the server.
  { group: 'assistant', path: '/api/v1/assistant', expected: [200, 200, 200, 200, 200] },
  { group: 'me', path: '/api/v1/me', expected: [401, 200, 200, 200, 200] },
  { group: 'staff', path: '/api/v1/staff/orders?cafeId=1&date=' + today, expected: [401, 403, null, 403, 200] },
  { group: 'reports', path: '/api/v1/reports/sales-by-region?from=2026-11-01&to=2026-11-30', expected: [401, 403, 403, 200, 200] },
  { group: 'admin', path: '/api/v1/admin/products?country=UZB', expected: [401, 403, 403, 403, 200] },
];

async function authorizationHeaders(requestContext, identity) {
  if (identity.role === null) return {};
  const response = await requestContext.post('/api/v1/auth/login', {
    data: { email: identity.email, password: identity.password },
  });
  const bodyText = await response.text();
  expect(response.status(), identity.name + ' demo login: ' + bodyText).toBe(200);
  const body = JSON.parse(bodyText);
  expect(body.role).toBe(identity.role);
  expect(body.token).toBeTruthy();
  return { Authorization: 'Bearer ' + body.token };
}

let roleHeaders;
let authContext;

test.beforeAll(async () => {
  authContext = await playwrightRequest.newContext({ baseURL: apiBaseUrl });
  roleHeaders = new Map();
  for (const identity of identities) {
    if (identity.role !== null) {
      roleHeaders.set(identity.role, await authorizationHeaders(authContext, identity));
    }
  }
});

test.afterAll(async () => {
  await authContext.dispose();
});

for (const endpoint of matrix) {
  for (let index = 0; index < identities.length; index += 1) {
    const identity = identities[index];
    const expectedStatus = endpoint.expected[index];
    if (expectedStatus === null) continue;
    test(endpoint.group + ' access for ' + identity.name + ' is ' + expectedStatus, async ({ request }) => {
      const headers = identity.role === null ? {} : roleHeaders.get(identity.role);
      const response = await request.get(apiBaseUrl + endpoint.path, { headers });
      expect(response.headers()['x-request-id']).toBeTruthy();
      expect(response.status(), endpoint.group + ' as ' + identity.name).toBe(expectedStatus);
      if (expectedStatus === 401 || expectedStatus === 403) {
        const error = await response.json();
        expect(error.code).toBe(expectedStatus === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN');
      }
    });
  }
}
