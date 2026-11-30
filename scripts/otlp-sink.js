// A tiny stand-in for a collector: accepts OTLP/HTTP JSON and counts spans.
import { createServer } from 'node:http';

export function startSink(port = 4318, onSpan = () => {}) {
  const spans = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/v1/traces') {
        const body = JSON.parse(Buffer.concat(chunks).toString());
        for (const rs of body.resourceSpans ?? [])
          for (const ss of rs.scopeSpans ?? [])
            for (const span of ss.spans ?? []) {
              spans.push(span);
              onSpan(span);
            }
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
  });
  return new Promise((resolve) =>
    server.listen(port, () => resolve({ server, spans, port: server.address().port })),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await startSink(Number(process.env.PORT || 4318), (s) =>
    console.log(s.traceId.slice(0, 8), s.spanId, s.parentSpanId?.slice(0, 8) || '-'.repeat(8), s.name),
  );
  console.log('OTLP sink listening on :4318');
}
