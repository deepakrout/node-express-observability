// What does pino-http write for an authenticated request if you accept the defaults?
import express from 'express';
import pino from 'pino';
import { pinoHttp } from 'pino-http';

const lines = [];
const app = express();
app.use(pinoHttp({ logger: pino({}, { write: (s) => lines.push(s) }) }));
app.get('/', (req, res) => res.send('ok'));

const server = app.listen(0, async () => {
  await fetch(`http://127.0.0.1:${server.address().port}/`, {
    headers: { authorization: 'Bearer demo-not-a-real-token', cookie: 'sid=demo-session' },
  });
  setTimeout(() => {
    const out = lines.join('');
    console.log(`bearer token in the log: ${out.includes('demo-not-a-real-token')}`);
    console.log(`session cookie in the log: ${out.includes('demo-session')}`);
    server.close(() => process.exit(0));
  }, 100);
});
