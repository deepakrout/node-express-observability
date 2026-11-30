# Benchmark results (30 November 2026)

One Express 5 route returning a small JSON body, one request log line per request.
Server pinned to one vCPU (Intel Xeon 2.10 GHz, 2 vCPU VM, Linux 6.18); load
generator (autocannon, 50 connections) and OTLP trace sink share the other.
stdout goes to a file on tmpfs. Median of 5 rounds, config order rotated.
"CPU" is server process CPU time per request, read from /proc.

## Main run (8 s measured after 5 s warm-up)

| Configuration | 22: req/s | 22: CPU us | 22: p99 ms | 24: req/s | 24: CPU us | 24: p99 ms | Bytes/line |
|---|---|---|---|---|---|---|---|
| baseline, no logging | 7352 | 134.8 | 20 | 19494 | 49.6 | 7 | - |
| morgan, JSON format function | 4550 | 208.3 | 30 | 12646 | 76.2 | 11 | 186 |
| winston, console JSON | 5822 | 166.8 | 23 | 12657 | 76.5 | 10 | 194 |
| pino, sync | 6132 | 161.0 | 24 | 13733 | 70.9 | 9 | 181 |
| pino, async 4 KB buffer | 5824 | 167.2 | 23 | 14685 | 66.0 | 8 | 181 |
| pino-http, default serializers | 4365 | 226.2 | 33 | 13865 | 69.0 | 8 | 443 |
| app stack (ALS + slim pino-http) | 3259 | 300.7 | 42 | 11735 | 83.2 | 10 | 231 |
| app stack + OTel, 100% sampled | 2006 | 487.2 | 66 | 4107 | 234.4 | 53 | 325 |
| app stack + OTel, 10% sampled | 1967 | 491.2 | 71 | 4595 | 214.3 | 32 | 325 |
| app stack + OTel, always_off | 2156 | 453.4 | 57 | 5312 | 185.0 | 25 | 325 |
| app stack + OTel auto-instrumentations, 100% | 1404 | 695.3 | 91 | 2081 | 456.0 | 125 | 325 |

Node versions: 22.23.5 and 24.22.3.

Spread matters: on Node 22 the min-max req/s ranges were wide (for example
pino sync 4761-6586, winston 4065-6199). Treat small gaps as noise.

With auto-instrumentations, only 76% (Node 22) and 83% (Node 24) of server
spans reached the sink. A separate 10 s run with debug logging reported
"Dropped N spans because maxQueueSize reached" (about 77-78% delivered).

## Attribution run (6 s measured after 5 s warm-up, compare within this table only)

| Configuration | 22: CPU us | 24: CPU us |
|---|---|---|
| baseline | 145.5 | 45.0 |
| request context only (UUID, header, AsyncLocalStorage) | 162.2 | 50.8 |
| pino-http, default serializers | 237.3 | 63.3 |
| pino-http, slim serializers, no ALS | 225.7 | 59.3 |
| app stack (ALS + slim pino-http) | 260.6 | 71.2 |

## Reproduce

    npm run bench                      # current Node
    SERVER_NODE=/path/to/node OUT=node24 LOG_DIR=/dev/shm npm run bench

Linux only (uses taskset and /proc). Needs at least 2 CPUs.
