import pino from 'pino';
import { requestContext } from './context.js';

export function createLogger(destination) {
  return pino(
    {
      level: process.env.LOG_LEVEL || 'info',
      base: { service: process.env.OTEL_SERVICE_NAME || 'orders-api' },
      timestamp: pino.stdTimeFunctions.isoTime,
      // Runs on every log call: copy the current request's context onto the line.
      mixin: () => ({ ...requestContext.getStore() }),
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          '*.password',
          '*.token',
        ],
        censor: '[redacted]',
      },
    },
    destination,
  );
}

// sync: true is Pino's default for stdout. It costs some throughput but a crash
// cannot take buffered lines with it. See the README before changing it.
export const destination = pino.destination({
  dest: 1,
  sync: process.env.LOG_SYNC !== 'false',
});

export const logger = createLogger(destination);
