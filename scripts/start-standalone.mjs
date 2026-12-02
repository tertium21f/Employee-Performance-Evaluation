// Runs the Next.js standalone build locally (E2E / smoke tests): copies static assets next to
// the server as the Docker image does, then starts it.
import { cpSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';

const root = '.next/standalone';
for (const [from, to] of [
  ['public', `${root}/public`],
  ['.next/static', `${root}/.next/static`],
]) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}
const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
