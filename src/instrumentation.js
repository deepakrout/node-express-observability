// Load this BEFORE the app:  node --import ./src/instrumentation.js src/server.js
import { register } from 'node:module';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { ExpressInstrumentation, ExpressLayerType } from '@opentelemetry/instrumentation-express';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino';
import { shutdownHooks } from './shutdown-hooks.js';

// ESM loader hook. Without it, `import express from 'express'` is never patched
// and you silently get generic HTTP spans with no route names.
if (process.env.OTEL_SYNC_HOOKS === '1') {
  // Node 26 deprecates module.register(). This in-thread alternative worked in our
  // tests, but OpenTelemetry only documents hook.mjs as supported.
  const hooks = await import('import-in-the-middle/register-hooks.mjs');
  hooks.register();
} else {
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
}

process.env.OTEL_SERVICE_NAME ||= 'orders-api';

const sdk = new NodeSDK({
  // Reads OTEL_EXPORTER_OTLP_ENDPOINT (default http://localhost:4318).
  traceExporter: new OTLPTraceExporter(),
  // This project exports traces only; logs go to stdout.
  logRecordProcessors: [],
  metricReaders: [],
  instrumentations: [
    new HttpInstrumentation({
      ignoreIncomingRequestHook: (req) => req.url === '/healthz',
    }),
    new ExpressInstrumentation({
      // The route handler span is useful; middleware and router spans are mostly noise.
      ignoreLayersType: [ExpressLayerType.MIDDLEWARE, ExpressLayerType.ROUTER],
    }),
    new UndiciInstrumentation(), // covers global fetch()
    // Adds trace_id, span_id and trace_flags to every Pino line.
    new PinoInstrumentation({ disableLogSending: true }),
  ],
});

sdk.start();
shutdownHooks.push(() => sdk.shutdown()); // flushes buffered spans
