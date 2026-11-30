// "Turn everything on" setup, for comparison with the hand-picked instrumentation list.
import { register } from 'node:module';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { shutdownHooks } from '../src/shutdown-hooks.js';

register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter(),
  logRecordProcessors: [],
  metricReaders: [],
  instrumentations: [getNodeAutoInstrumentations()],
});
sdk.start();
shutdownHooks.push(() => sdk.shutdown());
