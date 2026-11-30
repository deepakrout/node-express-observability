// What happens to 2.x-style code and env-var config on the OpenTelemetry JS SDK 3.x.
import { context, trace, diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { TracerProvider, SimpleSpanProcessor, BatchSpanProcessor, InMemorySpanExporter } from '@opentelemetry/sdk-trace';
import { NodeSDK } from '@opentelemetry/sdk-node';

const mode = process.argv[2];
const exporter = new InMemorySpanExporter();

if (mode === 'old-ctor-simple' || mode === 'old-ctor-batch') {
  if (process.env.DIAG) diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.ERROR);
  const Processor = mode === 'old-ctor-simple' ? SimpleSpanProcessor : BatchSpanProcessor;
  const processor = new Processor(exporter); // 2.x signature
  const provider = new TracerProvider({ spanProcessors: [processor] });
  provider.getTracer('t').startSpan('work').end();
  await provider.forceFlush().catch((e) => console.log('forceFlush rejected:', e.message));
  console.log(`${mode}: constructed without throwing, exported spans = ${exporter.getFinishedSpans().length}`);
}

if (mode === 'env-provider' || mode === 'env-nodesdk') {
  process.env.OTEL_TRACES_SAMPLER = 'always_off';
  const processor = new SimpleSpanProcessor({ exporter });
  let tracer;
  if (mode === 'env-provider') {
    tracer = new TracerProvider({ spanProcessors: [processor] }).getTracer('t');
  } else {
    new NodeSDK({ spanProcessors: [processor], instrumentations: [] }).start();
    tracer = trace.getTracer('t');
  }
  for (let i = 0; i < 100; i++) tracer.startSpan('work').end();
  await new Promise((r) => setTimeout(r, 200));
  console.log(`${mode}: OTEL_TRACES_SAMPLER=always_off, exported ${exporter.getFinishedSpans().length}/100`);
}
