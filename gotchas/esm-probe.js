// Starts a tiny Express app, makes one request, prints the span names that were produced.
import { NodeSDK } from '@opentelemetry/sdk-node';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
if (process.env.HOOK === 'sync') {
  // Synchronous hooks via module.registerHooks(). Not an officially supported OTel path yet.
  const { register } = await import('import-in-the-middle/register-hooks.mjs');
  register();
}
if (process.env.HOOK === '1') {
  const { register } = await import('node:module');
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
}
// LATE=1: express is loaded before the instrumentations are constructed.
if (process.env.LATE === '1') await import('express');
const exporter = new InMemorySpanExporter();
const sdk = new NodeSDK({
  spanProcessors: [new SimpleSpanProcessor({ exporter })],
  instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation()],
});
sdk.start();
const { default: express } = await import('express');
const { default: http } = await import('node:http');
const app = express();
app.get('/orders/:id', (req, res) => res.json({ id: req.params.id }));
const server = app.listen(0, () => {
  http.get(`http://127.0.0.1:${server.address().port}/orders/1`, (res) => {
    res.resume();
    res.on('end', () => setTimeout(() => {
      console.log(JSON.stringify(exporter.getFinishedSpans().map((s) => process.env.KIND ? `${s.kind}:${s.name}` : s.name)));
      server.close(() => process.exit(0));
    }, 100));
  });
});
