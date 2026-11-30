import { trace, SpanStatusCode } from '@opentelemetry/api';

export function notFound(req, res) {
  res.status(404).json({ error: 'not_found', requestId: req.id });
}

export function errorHandler(logger) {
  return (err, req, res, next) => {
    const status = err.status || 500;
    if (status >= 500) {
      const span = trace.getActiveSpan();
      span?.recordException(err);
      span?.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      logger.error({ err }, 'request failed');
    }
    if (res.headersSent) return next(err);
    res.status(status).json({
      error: status >= 500 ? 'internal_error' : err.code || 'bad_request',
      requestId: req.id,
    });
  };
}
