// npm run gotchas : reproduces every failure described in the README.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
function run(title, file, args = [], env = {}) {
  const started = Date.now();
  const r = spawnSync(process.execPath, [here(file), ...args], {
    env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60_000,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (title) console.log(`\n## ${title}`);
  process.stdout.write(r.stdout);
  if (r.status !== 0) process.stdout.write(r.stderr);
  return seconds;
}

run('1a. ESM: no loader hook', './esm-probe.js', [], { HOOK: '0' });
run('1b. ESM: module.register() hook', './esm-probe.js', [], { HOOK: '1' });
run('1c. ESM: no hook, express/http imported first', './esm-probe.js', [], { HOOK: '0', LATE: '1' });
run('1d. CommonJS: instrumented before require', './cjs-probe.cjs', [], { LATE: '0' });
run('1e. CommonJS: required before instrumentation', './cjs-probe.cjs', [], { LATE: '1' });
const a = run('2a. SDK 3: 2.x SimpleSpanProcessor signature', './sdk3-api.js', ['old-ctor-simple']);
console.log(`(process took ${a}s)`);
const b = run('2b. SDK 3: 2.x BatchSpanProcessor signature', './sdk3-api.js', ['old-ctor-batch']);
console.log(`(process took ${b}s)`);
run('2c. SDK 3: env sampler with a bare TracerProvider', './sdk3-api.js', ['env-provider']);
run('2d. SDK 3: env sampler with NodeSDK', './sdk3-api.js', ['env-nodesdk']);
run('3. Spans lost on shutdown', './sigterm-spans.js');
run('4. Request IDs crossing over', './batching-context.js');
run('5. Buffered log lines lost', './log-loss.js');
run('6. pino-http defaults and secrets', './default-headers.js');
