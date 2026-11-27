import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../server/src/app.js';

async function startServer(t) {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${server.address().port}/api`;
}

async function register(baseUrl, firstName, email) {
  const response = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName, email, password: 'SecurePass123!', dateOfBirth: '1990-01-01', country: 'US', city: 'Austin', relationshipGoal: 'Serious relationship', confirmAdult: true })
  });
  return { status: response.status, body: await response.json() };
}

test('block and report restrict discovery and are validated', async (t) => {
  const baseUrl = await startServer(t);
  const first = await register(baseUrl, 'Block Tester', `block-${Date.now()}@example.test`);
  const candidate = await fetch(`${baseUrl}/ai/recommendations?limit=1`, { headers: { Authorization: `Bearer ${first.body.data.token}` } }).then((response) => response.json());
  assert.equal(candidate.data.length, 1);
  const candidateId = candidate.data[0].userId;

  const block = await fetch(`${baseUrl}/blocks`, { method: 'POST', headers: { Authorization: `Bearer ${first.body.data.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: candidateId }) });
  assert.equal(block.status, 201);
  const after = await fetch(`${baseUrl}/ai/recommendations?limit=50`, { headers: { Authorization: `Bearer ${first.body.data.token}` } }).then((response) => response.json());
  assert.equal(after.data.some((item) => item.userId === candidateId), false);

  const report = await fetch(`${baseUrl}/reports`, { method: 'POST', headers: { Authorization: `Bearer ${first.body.data.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: candidateId, category: 'harassment', details: 'Repeated unwanted contact' }) });
  assert.equal(report.status, 201);
});

test('mutual match creates one conversation and authorized text messages', async (t) => {
  const baseUrl = await startServer(t);
  const a = await register(baseUrl, 'Match Alpha', `alpha-${Date.now()}@example.test`);
  const b = await register(baseUrl, 'Match Beta', `beta-${Date.now()}@example.test`);
  const aToken = a.body.data.token;
  const bToken = b.body.data.token;

  await fetch(`${baseUrl}/likes`, { method: 'POST', headers: { Authorization: `Bearer ${aToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: b.body.data.user.id }) });
  const mutual = await fetch(`${baseUrl}/likes`, { method: 'POST', headers: { Authorization: `Bearer ${bToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: a.body.data.user.id }) });
  assert.equal((await mutual.json()).data.matched, true);

  const conversations = await fetch(`${baseUrl}/conversations`, { headers: { Authorization: `Bearer ${aToken}` } }).then((response) => response.json());
  assert.equal(conversations.data.length, 1);
  const conversationId = conversations.data[0].id;

  const sent = await fetch(`${baseUrl}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${aToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId, body: 'Hello from BGLove' }) });
  assert.equal(sent.status, 201);
  const thread = await fetch(`${baseUrl}/messages?conversationId=${encodeURIComponent(conversationId)}`, { headers: { Authorization: `Bearer ${bToken}` } }).then((response) => response.json());
  assert.equal(thread.data.length, 1);
  assert.equal(thread.data[0].body, 'Hello from BGLove');
});
