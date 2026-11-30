// Callback queues silently attach one request's ID to another request's log lines.
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';

const context = new AsyncLocalStorage();

/** A minimal resource pool, the shape found in many drivers and rate limiters. */
class Pool {
  free;
  waiting = [];
  constructor(size) { this.free = size; }
  acquire(callback) {
    if (this.free > 0) { this.free--; setImmediate(callback); }
    else this.waiting.push(callback);
  }
  release() {
    const next = this.waiting.shift();
    if (next) next(); // runs in the context of whoever called release()
    else this.free++;
  }
}

async function run({ bind }) {
  const pool = new Pool(5);
  let wrong = 0;
  const handle = (id) =>
    context.run({ id }, () => new Promise((resolve) => {
      const job = () => setTimeout(() => {
        if (context.getStore().id !== id) wrong++; // what your logger would print
        pool.release();
        resolve();
      }, 5);
      pool.acquire(bind ? AsyncResource.bind(job) : job);
    }));
  await Promise.all(Array.from({ length: 100 }, (_, i) => handle(i)));
  console.log(`${bind ? 'with AsyncResource.bind' : 'plain callback queue   '}: ${wrong}/100 requests logged the wrong ID`);
}

// Promise-based queues do not have this problem: await resumes in the caller's context.
async function runPromises() {
  let free = 5, wrong = 0;
  const waiting = [];
  const acquire = () => free > 0 ? (free--, Promise.resolve()) : new Promise((r) => waiting.push(r));
  const release = () => { const n = waiting.shift(); if (n) n(); else free++; };
  await Promise.all(Array.from({ length: 100 }, (_, id) => context.run({ id }, async () => {
    await acquire();
    await new Promise((r) => setTimeout(r, 5));
    if (context.getStore().id !== id) wrong++;
    release();
  })));
  console.log(`promise-based queue     : ${wrong}/100 requests logged the wrong ID`);
}

await run({ bind: false });
await run({ bind: true });
await runPromises();
