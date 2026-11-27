import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import app from '../server/src/app.js';
import { store } from '../server/src/store.js';
import env from '../server/src/config/env.js';
import { analyzeScamRisk } from '../server/src/services/riskSignals.js';

async function start(t) {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${server.address().port}/api`;
}

async function register(baseUrl, name) {
  const response = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: name, email: `${name.toLowerCase().replaceAll(' ', '-')}-${Date.now()}@example.test`, password: 'SecurePass123!', dateOfBirth: '1992-04-10', country: 'ET', city: 'Addis Ababa', relationshipGoal: 'Marriage', confirmAdult: true })
  });
  return { status: response.status, body: await response.json() };
}

test('profile assistance and scam risk are deterministic and honest', () => {
  const risk = analyzeScamRisk({ bio: 'Send gift cards urgently and share a verification code', photos: [] });
  assert.ok(risk.score >= 45);
  assert.equal(risk.notAutomatedModerationDecision, true);
  assert.ok(risk.reasons.length >= 2);
});

test('production startup fails closed while persistence is in-memory', () => {
  const envModule = fileURLToPath(new URL('../server/src/config/env.js', import.meta.url));
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(envModule)})`], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'test-secret-not-for-production' }
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Production startup is disabled: the API currently uses in-memory storage/);
});

test('translation provider empty responses return a clear API error', async (t) => {
  const baseUrl = await start(t);
  const account = await register(baseUrl, 'Translation Tester');
  const headers = { Authorization: `Bearer ${account.body.data.token}`, 'Content-Type': 'application/json' };
  const originalFetch = globalThis.fetch;
  const originalProviderUrl = env.translationProviderUrl;
  const originalApiKey = env.translationApiKey;
  env.translationProviderUrl = 'https://translation.example.test';
  env.translationApiKey = 'test-key';
  globalThis.fetch = (input, init) => String(input).startsWith(env.translationProviderUrl)
    ? Promise.resolve(new Response('', { status: 200 }))
    : originalFetch(input, init);

  try {
    const response = await fetch(`${baseUrl}/ai/translate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'Hello', targetLanguage: 'am' })
    });
    assert.equal(response.status, 502);
    const payload = await response.json();
    assert.equal(payload.code, 'TRANSLATION_PROVIDER_ERROR');
    assert.match(payload.message, /empty response \(HTTP 200\)/);
  } finally {
    globalThis.fetch = originalFetch;
    env.translationProviderUrl = originalProviderUrl;
    env.translationApiKey = originalApiKey;
  }
});

test('profile photo upload validates images and uses configured cloud storage', async (t) => {
  const baseUrl = await start(t);
  const account = await register(baseUrl, 'Photo Upload Tester');
  const headers = { Authorization: `Bearer ${account.body.data.token}`, 'Content-Type': 'image/png' };
  const cloudinaryConfig = {
    cloudName: env.cloudinaryCloudName,
    apiKey: env.cloudinaryApiKey,
    apiSecret: env.cloudinaryApiSecret
  };
  const originalFetch = globalThis.fetch;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  env.cloudinaryCloudName = 'test-cloud';
  env.cloudinaryApiKey = 'test-key';
  env.cloudinaryApiSecret = 'test-secret';
  globalThis.fetch = (input, init) => {
    if (String(input).includes('/image/upload')) {
      return Promise.resolve(new Response(JSON.stringify({
        secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/profile.png',
        public_id: 'bglove/profiles/test/profile',
        bytes: png.length
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    if (String(input).includes('/image/destroy')) {
      return Promise.resolve(new Response(JSON.stringify({ result: 'ok' }), { status: 200 }));
    }
    return originalFetch(input, init);
  };

  try {
    const invalid = await fetch(`${baseUrl}/me/photos/upload`, {
      method: 'POST',
      headers,
      body: Buffer.from('not an image')
    });
    assert.equal(invalid.status, 400);

    const uploaded = await fetch(`${baseUrl}/me/photos/upload`, {
      method: 'POST',
      headers,
      body: png
    });
    assert.equal(uploaded.status, 201);
    const profile = (await uploaded.json()).data;
    assert.equal(profile.photos.length, 1);
    assert.equal(profile.photos[0].publicId, 'bglove/profiles/test/profile');

    const removed = await fetch(`${baseUrl}/me/photos/${profile.photos[0].id}`, {
      method: 'DELETE',
      headers: { Authorization: headers.Authorization }
    });
    assert.equal(removed.status, 200);
    assert.equal((await removed.json()).data.photos.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    env.cloudinaryCloudName = cloudinaryConfig.cloudName;
    env.cloudinaryApiKey = cloudinaryConfig.apiKey;
    env.cloudinaryApiSecret = cloudinaryConfig.apiSecret;
  }
});

test('verification, translation provider boundary, and bank payments have real state', async (t) => {
  const baseUrl = await start(t);
  const account = await register(baseUrl, 'Upgrade Tester');
  const token = account.body.data.token;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const suggestions = await fetch(`${baseUrl}/ai/profile-suggestions`, { headers }).then((response) => response.json());
  assert.equal(suggestions.success, true);
  assert.ok(Array.isArray(suggestions.data.suggestions));

  const translation = await fetch(`${baseUrl}/ai/translate`, { method: 'POST', headers, body: JSON.stringify({ text: 'Hello', targetLanguage: 'am' }) });
  assert.equal(translation.status, 200);
  assert.equal((await translation.json()).data.translated, false);

  const verification = await fetch(`${baseUrl}/verification/request`, { method: 'POST', headers, body: JSON.stringify({ method: 'identity-selfie', consent: true }) });
  assert.equal(verification.status, 201);
  assert.equal((await verification.json()).data.status, 'PENDING');

  const payment = await fetch(`${baseUrl}/payments/initiate`, { method: 'POST', headers, body: JSON.stringify({ provider: 'bank-transfer', planId: 'premium', amount: 1, currency: 'USD', proofUrl: 'https://example.test/proof.jpg' }) });
  assert.equal(payment.status, 201);
  const paymentBody = await payment.json();
  assert.equal(paymentBody.data.status, 'PENDING');
  assert.match(paymentBody.data.providerReference, /^BANK-/);
});

test('admin operations require role and never activate unverified provider payments', async (t) => {
  const baseUrl = await start(t);
  const regular = await register(baseUrl, 'Regular Member');
  const regularHeaders = { Authorization: `Bearer ${regular.body.data.token}` };
  const forbidden = await fetch(`${baseUrl}/admin/statistics`, { headers: regularHeaders });
  assert.equal(forbidden.status, 403);

  const admin = await register(baseUrl, 'Admin Member');
  const adminUser = store.users.get(admin.body.data.user.id);
  adminUser.role = 'ADMIN';
  const adminHeaders = { Authorization: `Bearer ${admin.body.data.token}` };
  const stats = await fetch(`${baseUrl}/admin/statistics`, { headers: adminHeaders }).then((response) => response.json());
  assert.equal(stats.success, true);
  assert.equal(typeof stats.data.users, 'number');

  const providerPayment = await fetch(`${baseUrl}/payments/initiate`, { method: 'POST', headers: { Authorization: `Bearer ${admin.body.data.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'paypal', planId: 'premium', amount: 1, currency: 'USD' }) });
  assert.equal(providerPayment.status, 503);
  assert.equal((await providerPayment.json()).code, 'PROVIDER_NOT_CONFIGURED');
});
