// Counts how many spans reach the collector when the app is stopped right after traffic.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startSink } from '../scripts/otlp-sink.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const REQUESTS = 50;

for (const [label, script, handler] of [
  ['no SIGTERM handler', './naive-server.js', ''],
  ['process.exit() in handler', './naive-server.js', 'exit'],
  ['drain + sdk.shutdown() (src/server.js)', '../src/server.js', ''],
]) {
  const sink = await startSink(0);
  const port = 3300;
  const child = spawn(process.execPath, ['--import', here('../src/instrumentation.js'), here(script)], {
    env: { ...process.env, PORT: String(port), HANDLER: handler,
      OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${sink.port}` },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => child.stdout.on('data', (d) => d.includes('listening') && resolve()));
  for (let i = 1; i <= REQUESTS; i++) await (await fetch(`http://127.0.0.1:${port}/orders/${i}`)).json();
  const exited = new Promise((r) => child.once('exit', r));
  child.kill('SIGTERM');
  await exited;
  await new Promise((r) => setTimeout(r, 300));
  const servers = sink.spans.filter((s) => s.kind === 2).length;
  console.log(`${label.padEnd(40)} ${String(sink.spans.length).padStart(4)} spans received (${servers}/${REQUESTS * 2} server spans)`);
  sink.server.close();
}
