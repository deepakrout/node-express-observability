import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';

const lines = [];
const logger = createLogger({ write: (s) => lines.push(JSON.parse(s)) });
let server;
let base;

before(async () => {
  const app = createApp({ logger, inventoryUrl: () => base });
  await new Promise((resolve) => (server = app.listen(0, resolve)));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('reuses a safe x-request-id and puts it on every line, across hops', async () => {
  lines.length = 0;
  const res = await fetch(`${base}/orders/42`, { headers: { 'x-request-id': 'test-request-0001' } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-request-id'), 'test-request-0001');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => l.requestId === 'test-request-0001'));
});

test('replaces an unsafe x-request-id', async () => {
  const res = await fetch(`${base}/healthz`, { headers: { 'x-request-id': 'bad id <script>' } });
  assert.match(res.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
});

test('concurrent requests never share an ID', async () => {
  lines.length = 0;
  const ids = Array.from({ length: 50 }, (_, i) => `concurrent-${String(i).padStart(4, '0')}`);
  await Promise.all(
    ids.map((id, i) => fetch(`${base}/orders/${i + 1}`, { headers: { 'x-request-id': id } }).then((r) => r.json())),
  );
  await new Promise((r) => setTimeout(r, 50));
  for (const line of lines.filter((l) => l.msg === 'order priced')) {
    assert.equal(line.requestId, ids[Number(line.orderId) - 1]);
  }
});

test('4xx logs at warn, health checks are not logged, secrets are redacted', async () => {
  lines.length = 0;
  await fetch(`${base}/orders/abc`);
  await fetch(`${base}/healthz`);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].level, 40);
  logger.info({ user: { password: 'hunter2' } }, 'login');
  assert.equal(lines.at(-1).user.password, '[redacted]');
});
