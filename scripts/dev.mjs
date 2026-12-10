/**
 * Start the API (http://127.0.0.1:5000) and the React dev server (http://127.0.0.1:8080) together.
 *   npm run dev
 * Ctrl+C stops both.
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const run = (name, folder) => {
  const child = spawn(npm, ['run', 'dev'], { cwd: join(root, folder), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const tag = `[${name}] `;
  const pipe = (stream, out) => stream.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) if (line.trim()) out.write(`${tag}${line}\n`);
  });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    process.stdout.write(`${tag}stopped${code ? ` (exit ${code})` : ''}\n`);
    stop();
  });
  return child;
};

const children = [run('api', 'backend'), run('web', 'frontend')];
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (!c.killed) c.kill();
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
