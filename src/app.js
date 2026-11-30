import express from 'express';
import { withRequestContext } from './middleware/requestContext.js';
import { httpLogger } from './middleware/httpLogger.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { ordersRouter } from './routes/orders.js';

export function createApp({ logger, inventoryUrl }) {
  const app = express();
  app.disable('x-powered-by');

  app.use(withRequestContext); // 1. context first, so everything below sees it
  app.use(httpLogger(logger)); // 2. one access-log line per request

  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use(ordersRouter({ logger, inventoryUrl }));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
