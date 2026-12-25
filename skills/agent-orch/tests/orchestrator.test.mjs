import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(SKILL_DIR, 'scripts', 'orchestrator.mjs');

function runOrchestrator(args) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: SKILL_DIR,
    encoding: 'utf8',
  });
  let json = null;
  try {
    json = JSON.parse(result.stdout);
  } catch {
    // Leave json null so assertions can include raw output in the message.
  }
  return { ...result, json };
}

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-orch-test-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function initTask(taskRoot) {
  const result = runOrchestrator([
    'init',
    '--slug',
    'needs-decision-flow',
    '--task-root',
    taskRoot,
    '--date',
    '20261225',
  ]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.ok, true);
  return result.json.task_dir;
}

function upsert(taskDir, payload, name) {
  const inputPath = path.join(os.tmpdir(), `agent-orch-${process.pid}-${Date.now()}-${name}.json`);
  fs.writeFileSync(inputPath, JSON.stringify(payload), 'utf8');
  try {
    return runOrchestrator(['ledger', 'upsert-task', '--task-dir', taskDir, '--input', inputPath]);
  } finally {
    fs.rmSync(inputPath, { force: true });
  }
}

test('init creates an empty valid ledger in the task directory', () => {
  withTempDir((root) => {
    const taskDir = initTask(root);
    const ledger = JSON.parse(fs.readFileSync(path.join(taskDir, 'ledger.json'), 'utf8'));
    assert.deepEqual(ledger.tasks, []);

    const validate = runOrchestrator(['ledger', 'validate', '--task-dir', taskDir]);
    assert.equal(validate.status, 0, validate.stderr || validate.stdout);
    assert.equal(validate.json.valid, true);
    assert.equal(validate.json.counts.needs_decision, 0);

    const report = runOrchestrator(['report', '--task-dir', taskDir]);
    assert.equal(report.status, 0, report.stderr || report.stdout);
    assert.equal(report.json.preflight_present, false);
    assert.match(report.json.markdown, /`needs_decision` 0/);
  });
});

test('ledger accepts needs_decision, validates it, and report counts it', () => {
  withTempDir((root) => {
    const taskDir = initTask(root);
    const created = upsert(
      taskDir,
      {
        id: 'T1',
        goal: 'Clarify the target branch before implementing',
        status: 'needs_decision',
        blocker: 'Q1: deploy from main or release branch?',
      },
      'create',
    );
    assert.equal(created.status, 0, created.stderr || created.stdout);
    assert.equal(created.json.task.status, 'needs_decision');
    assert.equal(created.json.task.blocker, 'Q1: deploy from main or release branch?');

    const validate = runOrchestrator(['ledger', 'validate', '--task-dir', taskDir]);
    assert.equal(validate.status, 0, validate.stderr || validate.stdout);
    assert.equal(validate.json.counts.needs_decision, 1);
    assert.equal(validate.json.counts.pending, 0);

    const report = runOrchestrator(['report', '--task-dir', taskDir]);
    assert.equal(report.status, 0, report.stderr || report.stdout);
    assert.equal(report.json.counts.needs_decision, 1);
    assert.match(report.json.markdown, /`needs_decision` 1/);
    assert.match(report.json.markdown, /T1（`needs_decision`/);
    assert.match(report.json.markdown, /deploy from main or release branch/);

    const resolved = upsert(
      taskDir,
      { id: 'T1', status: 'pending', blocker: null },
      'resolve',
    );
    assert.equal(resolved.status, 0, resolved.stderr || resolved.stdout);
    assert.equal(resolved.json.task.status, 'pending');
    assert.equal(resolved.json.task.blocker, null);
  });
});

test('unknown status is still rejected', () => {
  withTempDir((root) => {
    const taskDir = initTask(root);
    const created = upsert(
      taskDir,
      { id: 'T1', goal: 'Reject unknown status', status: 'waiting_for_magic' },
      'invalid',
    );
    assert.equal(created.status, 1);
    assert.equal(created.json.ok, false);
    assert.equal(created.json.error.code, 'INVALID_TASK');
  });
});
