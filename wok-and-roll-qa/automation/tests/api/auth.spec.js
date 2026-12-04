const { test, expect } = require('@playwright/test');
const { randomUUID } = require('crypto');

// Register and log in through the API (api-contract.md §3.11, story #62, test cases
// 61-auth.md TC-192-01 to 16). Every test uses its own new user, so the demo users are never
// locked and the tests can run in parallel.

const apiBaseUrl = process.env.API_BASE_URL || 'http://127.0.0.1:8080';
const PASSWORD = 'secret123';

function newEmail(label) {
  return `qa-${label}-${randomUUID().slice(0, 8)}@example.test`;
}

async function register(request, email, overrides = {}) {
  return request.post(apiBaseUrl + '/api/v1/auth/register', {
    data: { email, password: PASSWORD, fullName: 'QA Auth', phone: '+998901234567', ...overrides },
  });
}

async function login(request, email, password) {
  return request.post(apiBaseUrl + '/api/v1/auth/login', { data: { email, password } });
}

test.describe('auth API', () => {
  test('register gives 201 and a CUSTOMER token; the same email again gives 409 EMAIL_TAKEN', async ({
    request,
  }) => {
    const email = newEmail('register');
    const created = await register(request, email, { role: 'ADMIN' });
    expect(created.status(), await created.text()).toBe(201);
    const body = await created.json();
    expect(body.role, 'a role in the request is ignored').toBe('CUSTOMER');
    expect(body.token).toEqual(expect.any(String));
    expect(JSON.stringify(body)).not.toContain(PASSWORD);

    const me = await request.get(apiBaseUrl + '/api/v1/me', {
      headers: { Authorization: 'Bearer ' + body.token },
    });
    expect(me.status()).toBe(200);
    expect(await me.json()).toMatchObject({ email, role: 'CUSTOMER' });

    // the same email in other letters is the same account
    const taken = await register(request, email.toUpperCase());
    expect(taken.status()).toBe(409);
    expect((await taken.json()).code).toBe('EMAIL_TAKEN');
  });

  test('a wrong password and an unknown email give the same 401 answer', async ({ request }) => {
    const email = newEmail('same-message');
    expect((await register(request, email)).status()).toBe(201);

    const wrongPassword = await login(request, email, 'wrong-password');
    const unknownEmail = await login(request, newEmail('nobody'), PASSWORD);
    expect(wrongPassword.status()).toBe(401);
    expect(unknownEmail.status()).toBe(401);
    const first = await wrongPassword.json();
    const second = await unknownEmail.json();
    expect(first.code).toBe('INVALID_CREDENTIALS');
    expect(second.code).toBe('INVALID_CREDENTIALS');
    expect(first.message, 'the text does not say which part is wrong').toBe(second.message);

    const good = await login(request, email, PASSWORD);
    expect(good.status()).toBe(200);
    expect((await good.json()).role).toBe('CUSTOMER');
  });

  test('after 5 failed logins the 6th gives 429 TOO_MANY_ATTEMPTS, even with the right password', async ({
    request,
  }) => {
    const email = newEmail('lockout');
    expect((await register(request, email)).status()).toBe(201);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const failed = await login(request, email, 'wrong-password');
      expect(failed.status(), 'failed login ' + attempt).toBe(401);
    }
    const locked = await login(request, email, PASSWORD);
    expect(locked.status()).toBe(429);
    const error = await locked.json();
    expect(error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(error.requestId).toEqual(expect.any(String));

    // the lock is for this email only
    const other = newEmail('not-locked');
    expect((await register(request, other)).status()).toBe(201);
    expect((await login(request, other, PASSWORD)).status()).toBe(200);
  });
});
