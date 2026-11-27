import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../server/src/app.js';
import { store } from '../server/src/store.js';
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
