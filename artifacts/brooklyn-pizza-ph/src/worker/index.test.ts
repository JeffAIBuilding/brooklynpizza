import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './index';

const inquiry = {
  firstName: 'Website',
  lastName: 'Test',
  email: 'applicant@example.com',
  capital: '0–500k',
  location: 'Iloilo',
  website: '',
};
const successMessage = 'Thank you for your interest, We will review and contact you shortly.';
type Env = Parameters<typeof worker.fetch>[1];

function env(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response('asset') },
    FRANCHISE_RATE_LIMITER: { limit: async () => ({ success: true }) },
    RESEND_API_KEY: 'test-placeholder-not-a-real-key',
    ...overrides,
  };
}

function request(data: unknown = inquiry): Request {
  return new Request('https://example.test/api/franchise-inquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

test('sends to the fixed owner with applicant Reply-To and waits for a provider ID', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls++;
    assert.equal(url, 'https://api.resend.com/emails');
    const data = JSON.parse(String(init.body));
    assert.deepEqual(data.to, ['jefflago@hotmail.com']);
    assert.equal(data.reply_to, inquiry.email);
    assert.match(data.from, /franchise@brooklynpizza\.ph/);
    assert.match(data.text, /Website Test/);
    assert.match(data.text, /Available capital: 0–500k/);
    assert.match(data.text, /Desired shop location: Iloilo/);
    return Response.json({ id: 'provider-test-id' });
  });
  const response = await worker.fetch(request(), env());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: successMessage });
  assert.equal(calls, 1);
});

test('invalid form fields never reach Resend', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not send'); });
  const response = await worker.fetch(request({ ...inquiry, email: 'invalid' }), env());
  assert.equal(response.status, 400);
  assert.equal(send.mock.callCount(), 0);
});

test('rate limited inquiries never reach Resend', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not send'); });
  const response = await worker.fetch(request(), env({
    FRANCHISE_RATE_LIMITER: { limit: async () => ({ success: false }) },
  }));
  assert.equal(response.status, 429);
  assert.equal(send.mock.callCount(), 0);
});

test('honeypot submissions are discarded without sending', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not send'); });
  const response = await worker.fetch(request({ ...inquiry, website: 'bot.example' }), env());
  assert.equal(response.status, 200);
  assert.equal(send.mock.callCount(), 0);
});

test('a missing Cloudflare secret gives a failure, not a thank-you', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const send = t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not send'); });
  const response = await worker.fetch(request(), env({ RESEND_API_KEY: undefined }));
  assert.equal(response.status, 503);
  const data = await response.json() as { error: string; message?: string };
  assert.match(data.error, /033 338 4417/);
  assert.equal(data.message, undefined);
  assert.equal(send.mock.callCount(), 0);
});

test('provider rejection stays a failure and does not expose provider details', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    name: 'validation_error', message: 'private provider diagnostic',
  }, { status: 403 }));
  const response = await worker.fetch(request(), env());
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.doesNotMatch(body, /private provider diagnostic|Thank you/);
  assert.match(body, /033 338 4417/);
});

test('a 200 response without a message ID is not treated as delivery', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const response = await worker.fetch(request(), env());
  assert.equal(response.status, 503);
});

test('network errors do not result in false success', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network unavailable'); });
  const response = await worker.fetch(request(), env());
  assert.equal(response.status, 503);
});

test('oversized requests are rejected before sending', async () => {
  const response = await worker.fetch(request({ ...inquiry, location: 'x'.repeat(9_000) }), env());
  assert.equal(response.status, 413);
});
