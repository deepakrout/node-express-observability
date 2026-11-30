import { AsyncLocalStorage } from 'node:async_hooks';

/** Per-request values that every log line should carry. */
export const requestContext = new AsyncLocalStorage();
