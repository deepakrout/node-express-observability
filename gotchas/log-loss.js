// How many lines survive when a process with a buffered Pino destination dies?
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import pino from 'pino';

const [role, ending, sync, file] = process.argv.slice(2);

if (role === 'child') {
  const dest = pino.destination({ dest: file, sync: sync === 'true', minLength: sync === 'true' ? 0 : 4096 });
  const log = pino(dest);
  const die = () => {
    for (let i = 0; i < 1000; i++) log.info({ i }, 'order priced');
    if (ending === 'process.exit') process.exit(0);
    if (ending === 'uncaught throw') throw new Error('boom');
    if (ending === 'SIGTERM, no handler') process.kill(process.pid, 'SIGTERM');
    if (ending === 'SIGKILL (OOM killer)') process.kill(process.pid, 'SIGKILL');
    setTimeout(() => {}, 1000);
  };
  dest.once('ready', die);
  if (sync === 'true') die();
} else {
  for (const mode of ['true', 'false']) {
    for (const end of ['process.exit', 'uncaught throw', 'SIGTERM, no handler', 'SIGKILL (OOM killer)']) {
      const path = `${tmpdir()}/loss-${process.pid}.log`;
      rmSync(path, { force: true });
      spawnSync(process.execPath, [process.argv[1], 'child', end, mode, path]);
      const n = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((l) => l.endsWith('}')).length : 0;
      console.log(`sync=${mode.padEnd(5)} ${end.padEnd(22)} ${String(n).padStart(4)}/1000 lines on disk`);
    }
  }
}
