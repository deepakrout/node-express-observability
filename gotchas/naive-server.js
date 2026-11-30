// The common shutdown mistake: exit on SIGTERM without flushing telemetry.
import { createApp } from '../src/app.js';
import { logger } from '../src/logger.js';

const port = Number(process.env.PORT);
createApp({ logger, inventoryUrl: () => `http://127.0.0.1:${port}` }).listen(port, () => logger.info('listening'));
if (process.env.HANDLER === 'exit') process.on('SIGTERM', () => process.exit(0));
