import { Router } from 'express';
import { trace } from '@opentelemetry/api';

const tracer = trace.getTracer('orders-api');

export function ordersRouter({ logger, inventoryUrl }) {
  const router = Router();

  router.get('/orders/:id', async (req, res) => {
    const { id } = req.params;
    if (!/^\d+$/.test(id)) {
      throw Object.assign(new Error('order id must be numeric'), {
        status: 400,
        code: 'invalid_order_id',
      });
    }

    // fetch() is traced by the undici instrumentation, which also injects the
    // W3C traceparent header so the callee joins the same trace.
    const upstream = await fetch(`${inventoryUrl()}/inventory/${id}`, {
      headers: { 'x-request-id': req.id },
      signal: AbortSignal.timeout(2000),
    });
    if (!upstream.ok) throw new Error(`inventory returned ${upstream.status}`);
    const stock = await upstream.json();

    // A manual span around business logic that no library can instrument for you.
    const total = tracer.startActiveSpan('order.price', (span) => {
      try {
        const value = Number(((Number(id) % 97) * 1.25 + 10).toFixed(2));
        span.setAttribute('order.total', value);
        return value;
      } finally {
        span.end();
      }
    });

    logger.info({ orderId: id, total }, 'order priced');
    res.json({ id, total, inStock: stock.available > 0 });
  });

  // Stands in for a second service so one command shows a multi-hop trace.
  router.get('/inventory/:sku', (req, res) => {
    logger.debug({ sku: req.params.sku }, 'inventory lookup');
    res.json({ sku: req.params.sku, available: 3 });
  });

  return router;
}
