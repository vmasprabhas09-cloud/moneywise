'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

function runStep(label, command, args) {
  console.log(`\n==> ${label}: ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: false,
  });

  if (result.error) {
    return { ok: false, error: result.error, status: 1 };
  }
  if (result.signal) {
    console.error(`Process terminated by signal: ${result.signal}`);
    return { ok: false, status: 1 };
  }
  if (result.status !== 0) {
    return { ok: false, status: result.status ?? 1 };
  }
  return { ok: true, status: 0 };
}

function runPythonE2E() {
  const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  for (const cmd of candidates) {
    const args = cmd === 'py' ? ['-3', 'tests/e2e.py'] : ['tests/e2e.py'];
    const res = runStep('Browser E2E & Responsive Tests', cmd, args);
    if (res.error && res.error.code === 'ENOENT') {
      continue;
    }
    if (res.error) {
      console.error(`Failed to run ${cmd}: ${res.error.message}`);
    }
    return res.status;
  }
  console.error('Could not find a Python executable (tried: ' + candidates.join(', ') + ').');
  return 1;
}

function main() {
  const unitRes = runStep('Unit Tests', process.execPath, ['--test', 'tests/unit.test.js']);
  if (!unitRes.ok) {
    if (unitRes.error) {
      console.error(`Failed to run Node unit tests: ${unitRes.error.message}`);
    }
    process.exit(unitRes.status || 1);
  }

  const e2eStatus = runPythonE2E();
  if (e2eStatus !== 0) {
    process.exit(e2eStatus);
  }

  console.log('\nAll MoneyWise unit and E2E verification checks passed.');
}

main();
