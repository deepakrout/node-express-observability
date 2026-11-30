// Usage: npm run bench   (ROUNDS=5 DURATION=8 WARMUP=3). Linux only (taskset, /proc).
import { spawn, execFileSync } from 'node:child_process';
import { openSync, closeSync, statSync, readFileSync, writeFileSync, createReadStream, mkdirSync } from 'node:fs';
import { tmpdir, cpus, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import autocannon from 'autocannon';
import { startSink } from '../scripts/otlp-sink.js';

const ROUNDS = Number(process.env.ROUNDS || 5);
const DURATION = Number(process.env.DURATION || 8);
const WARMUP = Number(process.env.WARMUP || 5);
const CONNECTIONS = 50;
const NODE = process.env.SERVER_NODE || process.execPath;
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const otel = ['--import', here('../src/instrumentation.js')];

let configs = [
  { name: 'baseline (no logging)', MODE: 'none' },
  { name: 'morgan (JSON format fn)', MODE: 'morgan' },
  { name: 'winston (console, JSON)', MODE: 'winston' },
  { name: 'pino (sync)', MODE: 'pino-sync' },
  { name: 'pino (async, 4 KB buffer)', MODE: 'pino-async' },
  { name: 'pino-http (default serializers)', MODE: 'pino-http-default' },
  { name: 'ALS request context only (no logging)', MODE: 'als-only' },
  { name: 'pino-http, slim serializers (no ALS)', MODE: 'pino-http-slim' },
  { name: 'app stack: ALS + slim pino-http', MODE: 'app' },
  { name: 'app stack + OTel, 100% sampled', MODE: 'app', node: otel },
  { name: 'app stack + OTel, 10% sampled', MODE: 'app', node: otel,
    env: { OTEL_TRACES_SAMPLER: 'parentbased_traceidratio', OTEL_TRACES_SAMPLER_ARG: '0.1' } },
  { name: 'app stack + OTel, always_off', MODE: 'app', node: otel,
    env: { OTEL_TRACES_SAMPLER: 'always_off' } },
  { name: 'app stack + OTel auto-instrumentations, 100%', MODE: 'app', node: ['--import', here('./otel-auto.js')] },
];

// ONLY=substring,substring runs a subset.
if (process.env.ONLY) configs = configs.filter((c) => process.env.ONLY.split(',').some((o) => c.name.includes(o)));

// Pin the server to core 0, and this load generator + trace sink to core 1.
execFileSync('taskset', ['-a', '-p', '-c', '1', String(process.pid)], { stdio: 'ignore' });

let serverSpans = 0;
const sink = await startSink(4399, (s) => { if (s.kind === 2) serverSpans++; });
const hz = Number(execFileSync('getconf', ['CLK_TCK']).toString());
const cpuSeconds = (pid) => {
  const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
  return (Number(f[11]) + Number(f[12])) / hz; // utime + stime, all threads
};
const countLines = async (file) => {
  let n = 0;
  for await (const chunk of createReadStream(file)) for (const b of chunk) if (b === 10) n++;
  return n;
};
const load = (duration) =>
  autocannon({ url: 'http://127.0.0.1:3200/orders/42', connections: CONNECTIONS, duration });

async function runOnce(c) {
  const logFile = `${process.env.LOG_DIR || tmpdir()}/bench.log`;
  const fd = openSync(logFile, 'w');
  serverSpans = 0;
  const child = spawn('taskset', ['-c', '0', NODE, ...(c.node || []), here('./server.js')], {
    env: { PATH: process.env.PATH, MODE: c.MODE, NODE_ENV: 'production',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4399', ...c.env },
    stdio: ['ignore', fd, 'inherit', 'ipc'],
  });
  await new Promise((resolve, reject) => {
    child.once('message', resolve);
    child.once('exit', (code) => reject(new Error(`server exited ${code}`)));
  });
  const warm = await load(WARMUP);
  const before = cpuSeconds(child.pid);
  const res = await load(DURATION);
  const cpu = cpuSeconds(child.pid) - before;
  const exited = new Promise((r) => child.once('exit', r));
  child.kill('SIGTERM');
  await exited;
  await new Promise((r) => setTimeout(r, 300));
  closeSync(fd);
  const total = warm.requests.total + res.requests.total;
  const lines = await countLines(logFile);
  return {
    rps: res.requests.total / res.duration,
    p50: res.latency.p50,
    p99: res.latency.p99,
    cpuUs: (cpu / res.requests.total) * 1e6,
    cpuBusy: cpu / res.duration,
    bytesPerLine: lines ? statSync(logFile).size / lines : 0,
    linesPerReq: lines / total,
    traced: c.node ? serverSpans / total : null,
    errors: res.errors + res.non2xx,
  };
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const runs = new Map(configs.map((c) => [c.name, []]));
for (let round = 0; round < ROUNDS; round++) {
  // Rotate the order each round so slow drift does not favour any one config.
  const order = configs.map((_, i) => configs[(i + round * 3) % configs.length]);
  for (const c of order) {
    const r = await runOnce(c);
    runs.get(c.name).push(r);
    console.log(`round ${round + 1} ${c.name}: ${r.rps.toFixed(0)} req/s, ${r.cpuUs.toFixed(1)} us CPU/req`);
  }
}
sink.server.close();

const summary = configs.map(({ name }) => {
  const r = runs.get(name);
  const m = (k) => median(r.map((x) => x[k]));
  return {
    name, rps: Math.round(m('rps')),
    rpsMin: Math.round(Math.min(...r.map((x) => x.rps))),
    rpsMax: Math.round(Math.max(...r.map((x) => x.rps))),
    cpuUs: +m('cpuUs').toFixed(1), cpuBusy: +m('cpuBusy').toFixed(2),
    p50: m('p50'), p99: m('p99'),
    bytesPerLine: Math.round(m('bytesPerLine')), linesPerReq: +m('linesPerReq').toFixed(2),
    traced: r[0].traced === null ? null : +m('traced').toFixed(3),
    errors: r.reduce((n, x) => n + x.errors, 0),
  };
});
const env = { date: new Date().toISOString(), node: execFileSync(NODE, ['-v']).toString().trim(), kernel: release(),
  cpu: cpus()[0].model, cores: cpus().length, ROUNDS, DURATION, WARMUP, CONNECTIONS };
mkdirSync(here('./results'), { recursive: true });
writeFileSync(here(`./results/${process.env.OUT || 'latest'}.json`), JSON.stringify({ env, summary, runs: Object.fromEntries(runs) }, null, 2));
console.log(env);
console.table(summary);
process.exit(0);
