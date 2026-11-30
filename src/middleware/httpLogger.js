import { pinoHttp } from 'pino-http';

export function httpLogger(logger) {
  return pinoHttp({
    logger,
    // requestId already arrives on every line through the logger mixin.
    genReqId: (req) => req.id,
    autoLogging: { ignore: (req) => req.url === '/healthz' },
    customLogLevel: (req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    // The default serializers log every header. Keep what you will actually query.
    serializers: {
      req: (req) => ({ method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  });
}
