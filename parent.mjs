import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const logDir = path.resolve(process.env.LOG_DIR ?? 'logs');
const port = String(process.env.PORT ?? '41230');
const bindHost = process.env.BIND_HOST ?? '';
const waitTarget = process.env.WAIT_TARGET ?? `http-get://localhost:${port}`;
const waitTimeoutMs = String(process.env.WAIT_TIMEOUT_MS ?? '5000');
const startupDelayMs = String(process.env.STARTUP_DELAY_MS ?? '0');
const randomStartupDelayMaxMs = String(process.env.RANDOM_STARTUP_DELAY_MAX_MS ?? '0');
const attempt = String(process.env.ATTEMPT ?? '1');

const serverLogPath = path.join(logDir, 'server.log');
const parentLogPath = path.join(logDir, 'parent.log');
const summaryPath = path.join(logDir, 'summary.txt');
const pidPath = path.join(logDir, 'server.pid');

fs.mkdirSync(logDir, { recursive: true });

function append(filePath, message) {
  fs.appendFileSync(filePath, `${message}\n`);
}

function runCommand(command, args) {
  return spawnSync(command, args, {
    cwd: here,
    encoding: 'utf8',
    env: process.env
  });
}

function writeCommandLog(fileName, command, args) {
  const result = runCommand(command, args);
  const fullCommand = [command, ...args].join(' ');
  const filePath = path.join(logDir, fileName);
  const content = [
    `$ ${fullCommand}`,
    '',
    result.stdout || '',
    result.stderr || '',
    `exit_code=${result.status ?? 'null'}`
  ].join('\n');
  fs.writeFileSync(filePath, content);
  return result.status ?? 1;
}

function killServer() {
  if (!fs.existsSync(pidPath)) {
    return;
  }

  const pid = fs.readFileSync(pidPath, 'utf8').trim();
  if (!pid) {
    return;
  }

  try {
    process.kill(Number(pid), 'SIGTERM');
  } catch {}

  spawnSync('bash', ['-lc', 'sleep 0.5'], { encoding: 'utf8' });

  try {
    process.kill(Number(pid), 'SIGKILL');
  } catch {}
}

function writeSummary(lines) {
  fs.writeFileSync(summaryPath, `${lines.join('\n')}\n`);
}

const serverOut = fs.openSync(serverLogPath, 'a');
const childEnv = {
  ...process.env,
  PORT: port,
  STARTUP_DELAY_MS: startupDelayMs,
  RANDOM_STARTUP_DELAY_MAX_MS: randomStartupDelayMaxMs
};

if (bindHost) {
  childEnv.BIND_HOST = bindHost;
} else {
  delete childEnv.BIND_HOST;
}

writeSummary([
  `attempt=${attempt}`,
  `bind_host=${bindHost || '<omitted>'}`,
  `wait_target=${waitTarget}`,
  `wait_timeout_ms=${waitTimeoutMs}`,
  `startup_delay_ms=${startupDelayMs}`,
  `random_startup_delay_max_ms=${randomStartupDelayMaxMs}`,
  'mode=detached-parent'
]);

append(parentLogPath, `starting detached child for ${waitTarget}`);

const child = spawn(process.execPath, ['server.mjs'], {
  cwd: here,
  detached: true,
  env: childEnv,
  stdio: ['ignore', serverOut, serverOut]
});

child.unref();
fs.closeSync(serverOut);
fs.writeFileSync(pidPath, `${child.pid}\n`);
append(parentLogPath, `spawned pid=${child.pid}`);

const cleanup = () => killServer();
process.on('exit', cleanup);
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});

const waitStatus = writeCommandLog('wait-on.log', 'npx', [
  'wait-on',
  '--verbose',
  '--timeout',
  waitTimeoutMs,
  waitTarget
]);

append(summaryPath, `wait_on_status=${waitStatus}`);

if (waitStatus !== 0) {
  append(parentLogPath, 'wait-on failed, collecting diagnostics');
  writeCommandLog('wait-on-tcp-localhost.log', 'npx', [
    'wait-on',
    '--verbose',
    '--timeout',
    '1000',
    `tcp:localhost:${port}`
  ]);
  writeCommandLog('wait-on-tcp-127.log', 'npx', [
    'wait-on',
    '--verbose',
    '--timeout',
    '1000',
    `tcp:127.0.0.1:${port}`
  ]);
  writeCommandLog('curl-localhost.log', 'curl', [
    '-v',
    '--max-time',
    '2',
    `http://localhost:${port}`
  ]);
  writeCommandLog('curl-127.log', 'curl', [
    '-v',
    '--max-time',
    '2',
    `http://127.0.0.1:${port}`
  ]);
  writeCommandLog('ss.log', 'bash', ['-lc', `ss -ltnp "( sport = :${port} )"`]);
  writeCommandLog('ps.log', 'ps', ['-fp', String(child.pid)]);
  process.exit(1);
}

append(parentLogPath, 'wait-on succeeded');
process.exit(0);
