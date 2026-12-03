import { franchiseInquirySchema } from '../lib/franchise-inquiry';

const OWNER_EMAIL = 'jefflago@hotmail.com';
const DEFAULT_SENDER = 'Brooklyn Pizza <franchise@brooklynpizza.ph>';
const SUCCESS_MESSAGE =
  'Thank you for your interest, We will review and contact you shortly.';
const MAX_BODY_BYTES = 8_192;

interface RateLimitBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  FRANCHISE_RATE_LIMITER: RateLimitBinding;
}

function jsonResponse(body: object, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

async function submitFranchiseInquiry(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to submit an inquiry.' }, 405);
  }

  if (!request.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
    return jsonResponse({ error: 'Send the inquiry as JSON.' }, 415);
  }

  const declaredLength = Number(request.headers.get('Content-Length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'The inquiry is too large.' }, 413);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse({ error: 'The inquiry could not be read.' }, 400);
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'The inquiry is too large.' }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'The inquiry is not valid JSON.' }, 400);
  }

  const parsed = franchiseInquirySchema.safeParse(body);
  if (!parsed.success) {
    return jsonResponse({ error: 'Please check your details and try again.' }, 400);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success: withinLimit } = await env.FRANCHISE_RATE_LIMITER.limit({ key: ip });
  if (!withinLimit) {
    return jsonResponse({ error: 'Please wait before submitting another inquiry.' }, 429);
  }

  // Honeypot: silently discard bot submissions without sending email.
  if (parsed.data.website.trim()) {
    return jsonResponse({ message: SUCCESS_MESSAGE });
  }

  const { firstName, lastName, email, capital, location } = parsed.data;
  const fullName = `${firstName} ${lastName}`;
  const text = [
    'New Brooklyn Pizza PH franchise inquiry',
    '',
    `Name: ${fullName}`,
    `Email: ${email}`,
    `Available capital: ${capital}`,
    `Desired shop location: ${location}`,
  ].join('\n');
  const html = `
    <h2>New Brooklyn Pizza PH franchise inquiry</h2>
    <p><strong>Name:</strong> ${escapeHtml(fullName)}</p>
    <p><strong>Email:</strong> ${escapeHtml(email)}</p>
    <p><strong>Available capital:</strong> ${escapeHtml(capital)}</p>
    <p><strong>Desired shop location:</strong> ${escapeHtml(location)}</p>
  `;

  const deliveryError = {
    error: 'We could not send your inquiry. Please call 033 338 4417 while we resolve email delivery.',
  };
  if (!env.RESEND_API_KEY?.trim()) {
    console.warn('franchise_email_failed', { provider: 'resend', code: 'missing_api_key' });
    return jsonResponse(deliveryError, 503);
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'User-Agent': 'BrooklynPizza/1.0',
      },
      body: JSON.stringify({
        to: [OWNER_EMAIL],
        from: env.RESEND_FROM || DEFAULT_SENDER,
        reply_to: email,
        subject: 'Brooklyn Pizza — Franchise inquiry',
        text,
        html,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const result: unknown = await response.json();
    const data = result && typeof result === 'object' ? result as Record<string, unknown> : {};
    if (!response.ok || typeof data.id !== 'string' || !data.id) {
      console.warn('franchise_email_failed', {
        provider: 'resend',
        status: response.status,
        code: typeof data.name === 'string' ? data.name : 'invalid_provider_response',
      });
      return jsonResponse(deliveryError, 503);
    }
    return jsonResponse({ message: SUCCESS_MESSAGE });
  } catch {
    console.warn('franchise_email_failed', { provider: 'resend', code: 'request_failed' });
    return jsonResponse(deliveryError, 503);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/franchise-inquiries') {
      return submitFranchiseInquiry(request, env);
    }
    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'API endpoint not found.' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
