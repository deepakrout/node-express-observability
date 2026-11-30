// One route, one config. MODE picks the logging setup; tracing is added via --import.
import express from 'express';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import winston from 'winston';
import morgan from 'morgan';
import { randomUUID } from 'node:crypto';
import { createLogger } from '../src/logger.js';
import { withRequestContext } from '../src/middleware/requestContext.js';
import { httpLogger } from '../src/middleware/httpLogger.js';
import { shutdownHooks } from '../src/shutdown-hooks.js';

const mode = process.env.MODE || 'none';
const app = express();
app.disable('x-powered-by');
let flush = () => {};

/** Same five fields for every hand-rolled variant, so we compare libraries, not payloads. */
function accessLog(write) {
  return (req, res, next) => {
    const start = performance.now();
    res.on('finish', () =>
      write({
        requestId: req.get('x-request-id') || randomUUID(),
        method: req.method,
        url: req.originalUrl,
        status: res.statusCode,
        ms: Math.round((performance.now() - start) * 100) / 100,
      }),
    );
    next();
  };
}

if (mode === 'morgan') {
  app.use(
    morgan((t, req, res) =>
      JSON.stringify({
        level: 'info',
        time: t.date(req, res, 'iso'),
        requestId: req.get('x-request-id') || randomUUID(),
        method: t.method(req, res),
        url: t.url(req, res),
        status: Number(t.status(req, res)),
        ms: Number(t['response-time'](req, res)),
        msg: 'request completed',
      }),
    ),
  );
} else if (mode === 'winston') {
  const log = winston.createLogger({
    format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
    transports: [new winston.transports.Console()],
  });
  app.use(accessLog((f) => log.info('request completed', f)));
} else if (mode === 'pino-sync' || mode === 'pino-async') {
  const dest = pino.destination({ dest: 1, sync: mode === 'pino-sync', minLength: mode === 'pino-sync' ? 0 : 4096 });
  const log = pino({ timestamp: pino.stdTimeFunctions.isoTime, base: undefined }, dest);
  app.use(accessLog((f) => log.info(f, 'request completed')));
  flush = () => dest.flushSync();
} else if (mode === 'pino-http-default') {
  const dest = pino.destination({ dest: 1, sync: true });
  app.use(pinoHttp({ logger: pino(dest) }));
} else if (mode === 'als-only') {
  // Request context with no logger at all, to price AsyncLocalStorage by itself.
  app.use(withRequestContext);
} else if (mode === 'pino-http-slim') {
  // The sample project's serializers, without AsyncLocalStorage.
  app.use(httpLogger(pino({ timestamp: pino.stdTimeFunctions.isoTime }, pino.destination({ dest: 1, sync: true }))));
} else if (mode === 'app') {
  // The sample project's stack: AsyncLocalStorage context + slim pino-http.
  app.use(withRequestContext);
  app.use(httpLogger(createLogger(pino.destination({ dest: 1, sync: true }))));
}

app.get('/orders/:id', (req, res) => res.json({ id: req.params.id, total: 62.5, inStock: true }));

const server = app.listen(Number(process.env.PORT || 3200), () => process.send?.('ready'));
process.on('SIGTERM', async () => {
  server.closeAllConnections();
  server.close();
  await Promise.allSettled(shutdownHooks.map((h) => h()));
  flush();
  process.exit(0);
});
