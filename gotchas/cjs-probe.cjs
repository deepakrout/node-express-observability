const { NodeSDK } = require('@opentelemetry/sdk-node');
const { InMemorySpanExporter, SimpleSpanProcessor } = require('@opentelemetry/sdk-trace');
const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
// LATE=1: the app grabs express and http before any instrumentation exists.
let early;
if (process.env.LATE === '1') early = { express: require('express'), http: require('node:http') };
const exporter = new InMemorySpanExporter();
const sdk = new NodeSDK({
  spanProcessors: [new SimpleSpanProcessor({ exporter })],
  instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation()],
});
sdk.start();
const express = early ? early.express : require('express');
const http = early ? early.http : require('node:http');
const app = express();
app.get('/orders/:id', (req, res) => res.json({ id: req.params.id }));
const server = app.listen(0, () => {
  http.get(`http://127.0.0.1:${server.address().port}/orders/1`, (res) => {
    res.resume();
    res.on('end', () => setTimeout(() => {
      console.log(JSON.stringify(exporter.getFinishedSpans().map((s) => s.name)));
      process.exit(0);
    }, 100));
  });
});
