import { randomUUID } from 'node:crypto';
import { requestContext } from '../context.js';

// Accept an upstream ID only if it is short and boring; never log arbitrary input.
const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

export function withRequestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  const requestId = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  req.id = requestId;
  res.setHeader('x-request-id', requestId);
  requestContext.run({ requestId }, next);
}
