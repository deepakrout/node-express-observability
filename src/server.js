import { createApp } from './app.js';
import { logger, destination } from './logger.js';
import { shutdownHooks } from './shutdown-hooks.js';

const port = Number(process.env.PORT || 3000);
const inventoryUrl = () => process.env.INVENTORY_URL || `http://127.0.0.1:${port}`;
const server = createApp({ logger, inventoryUrl }).listen(port, (err) => {
  if (err) throw err;
  logger.info({ port }, 'listening');
});

let closing = false;
async function shutdown(reason, exitCode = 0) {
  if (closing) return;
  closing = true;
  logger.info({ reason }, 'shutting down');
  // Never outlive the platform's grace period (Cloud Run and Docker default to ~10s).
  setTimeout(() => process.exit(1), 8000).unref();
  await new Promise((resolve) => server.close(resolve)); // drain requests
  try {
    await Promise.all(shutdownHooks.map((hook) => hook())); // flush buffered spans
  } catch (err) {
    logger.error({ err }, 'telemetry shutdown failed');
    exitCode = 1;
  }
  destination.flushSync(); // flush buffered log lines
  process.exit(exitCode);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  shutdown('uncaughtException', 1);
});
