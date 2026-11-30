# node-express-observability

Structured logging and distributed tracing for an Express 5 service, using
**Pino**, **AsyncLocalStorage** and **OpenTelemetry JS SDK 3**, with benchmarks
and runnable reproductions of the ways this setup fails quietly.

Companion code for a tutorial on [habitualcs.io](https://habitualcs.io).

## Setup

Requires Node.js 22.15 or newer (tested on 22.23, 24.22 and 26.13).

    git clone https://github.com/deepakrout/node-express-observability.git
    cd node-express-observability
    npm install
    npm test

Terminal 1, a minimal trace receiver that prints spans:

    node scripts/otlp-sink.js

Terminal 2:

    npm start
    curl -i -H 'x-request-id: demo-request-0001' http://localhost:3000/orders/42

You should see three log lines sharing one `requestId` and `trace_id`, and a set
of spans in terminal 1. For a UI, run `docker compose up -d` instead of the sink
and open http://localhost:16686. (The compose file is the one part of this repo
that has not been run by the author.)

`.env.example` lists the settings. It is not loaded automatically; use
`node --env-file=.env ...` or export the variables.

## Layout

    src/
      instrumentation.js     OpenTelemetry bootstrap (load with --import)
      server.js              listen, graceful shutdown, flush
      app.js                 middleware order
      logger.js              Pino config, redaction, context mixin
      context.js             AsyncLocalStorage instance
      shutdown-hooks.js      cleanup registry
      middleware/            request context, access log, errors
      routes/orders.js       fetch() hop and a manual span
    test/                    node:test suite
    scripts/otlp-sink.js     tiny OTLP/HTTP JSON receiver
    bench/                   benchmark harness and RESULTS.md
    gotchas/                 one script per failure mode

## Gotchas (`npm run gotchas`)

| # | Situation | Observed |
|---|---|---|
| 1 | ESM app, no loader hook | only generic `GET` spans, no route names |
| 1 | Libraries loaded before instrumentation, no hook | zero spans |
| 2 | 2.x `new SimpleSpanProcessor(exporter)` on SDK 3 | no throw, zero spans |
| 2 | 2.x `new BatchSpanProcessor(exporter)`, then flush | zero spans, process lingers 30 s |
| 2 | `OTEL_TRACES_SAMPLER` with a bare `TracerProvider` | ignored (honoured by `NodeSDK`) |
| 3 | SIGTERM without `sdk.shutdown()` | 0 spans delivered after 50 requests |
| 4 | Callback queue in a resource pool | 95 of 100 requests saw another ID |
| 5 | Async Pino destination, unhandled SIGTERM or SIGKILL | 47 of 1000 lines kept |
| 6 | `pino-http` default serializers | bearer token and cookie written to logs |

Results for gotchas 1-5 were the same on Node 22, 24 and 26.

## Benchmarks

See [bench/RESULTS.md](bench/RESULTS.md).

## Notes

- `LOG_SYNC=false` buffers log writes. A handled shutdown flushes them; a kill does not.
- On Node 26, `module.register()` prints deprecation DEP0205. `OTEL_SYNC_HOOKS=1`
  uses synchronous hooks instead. It worked in testing on 22.23, 24.22 and 26.13,
  but OpenTelemetry documents only `hook.mjs` as supported.
- `/inventory/:sku` lives in the same process so one command shows a two-hop trace.
- Versions are pinned in `package.json`; no lockfile is committed.

## License

MIT
