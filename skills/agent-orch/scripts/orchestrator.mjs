#!/usr/bin/env node
// Agent Orch task ledger / ignore / preflight / report helper.
// Zero third-party dependencies. Requires Node.js >= 18.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';

const DEFAULT_SKILL = 'agent-orch';
const SCHEMA_VERSION = 1;
const MAX_BATCH = 5;
const STATUSES = [
  'pending',
  'in_progress',
  'done',
  'done_with_concerns',
  'needs_context',
  'needs_decision',
  'blocked',
];
const DONE_STATUS = 'done';
const TASK_FIELDS = [
  'id',
  'goal',
  'status',
  'depends_on',
  'write_scope',
  'forbidden',
  'shared_resources',
  'acceptance',
  'verify_commands',
  'session_id',
  'retries',
  'blocker',
  'artifacts',
];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

const USAGE = `node scripts/orchestrator.mjs <command> [options]

Commands:
  init       --slug <kebab-slug> [--skill <skill-name>] [--task-root <dir>] [--project-root <dir>] [--date YYYYMMDD]
  preflight  --task-dir <dir>
  ledger     <validate|upsert-task> --task-dir <dir> [--input <json-file|->]
  report     --task-dir <dir> [--out <relative-file>]
  help

Output: JSON on stdout, short human messages on stderr.
Exit codes: 0 ok, 1 validation/git failure, 2 usage/environment error.`;

class CliError extends Error {
  constructor(exitCode, code, message, details = undefined) {
    super(message);
    this.exitCode = exitCode;
    this.code = code;
    this.details = details;
  }
}

function usageError(message) {
  return new CliError(2, 'USAGE_ERROR', message);
}

function validationError(code, message, details = undefined) {
  return new CliError(1, code, message, details);
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseOptions(argv, valueOpts = [], boolOpts = []) {
  const opts = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    let key = arg.slice(2);
    let value;
    const eq = key.indexOf('=');
    if (eq >= 0) {
      value = key.slice(eq + 1);
      key = key.slice(0, eq);
    }
    if (valueOpts.includes(key)) {
      if (value === undefined) {
        value = argv[i + 1];
        i += 1;
      }
      if (value === undefined) {
        throw usageError(`Missing value for --${key}`);
      }
      opts[key] = value;
    } else if (boolOpts.includes(key)) {
      opts[key] = value === undefined ? true : value !== 'false';
    } else {
      throw usageError(`Unknown option --${key}`);
    }
  }
  return { opts, positional };
}

function runGit(args, cwd) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new CliError(2, 'GIT_NOT_FOUND', 'git executable was not found in PATH');
    }
    throw new CliError(2, 'GIT_ERROR', `Failed to execute git: ${result.error.message}`);
  }
  return result;
}

function gitToplevel(dir) {
  const result = runGit(['rev-parse', '--show-toplevel'], dir);
  if (result.status !== 0) {
    return null;
  }
  const top = result.stdout.trim();
  return top ? path.resolve(top) : null;
}

function gitExcludePath(repoRoot) {
  const abs = runGit(['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude'], repoRoot);
  if (abs.status === 0 && abs.stdout.trim()) {
    return path.resolve(abs.stdout.trim());
  }
  const gitDir = runGit(['rev-parse', '--git-dir'], repoRoot);
  if (gitDir.status !== 0 || !gitDir.stdout.trim()) {
    throw validationError('GIT_ERROR', 'Unable to locate git exclude path');
  }
  let dir = gitDir.stdout.trim();
  if (!path.isAbsolute(dir)) {
    dir = path.resolve(repoRoot, dir);
  }
  return path.join(dir, 'info', 'exclude');
}

function readTextFile(file) {
  return fs.readFileSync(file, 'utf8');
}

function writeTextFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

function appendLineIfMissing(file, line, matcher) {
  let existing = '';
  try {
    if (fs.existsSync(file)) {
      existing = readTextFile(file);
    }
  } catch (error) {
    throw validationError('FILE_READ_FAILED', `Cannot read ${file}: ${error.message}`);
  }
  const lines = existing.split(/\r?\n/);
  if (lines.some((entry) => matcher(entry.trim()))) {
    return { changed: false, file };
  }
  const nl = existing.includes('\r\n') ? '\r\n' : '\n';
  const prefix = existing.length > 0 && !existing.endsWith('\n') && !existing.endsWith('\r') ? nl : '';
  writeTextFile(file, `${existing}${prefix}${line}${nl}`);
  return { changed: true, file };
}

function ensureTaskRootGitignore(taskRoot) {
  const file = path.join(taskRoot, '.gitignore');
  try {
    return appendLineIfMissing(file, '*', (line) => line === '*');
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    throw validationError('GITIGNORE_WRITE_FAILED', `Cannot write ${file}: ${error.message}`);
  }
}

function ensureRepoIgnore(repoRoot, relTaskRoot) {
  const entry = `${relTaskRoot.replace(/\/+$/, '')}/`;
  const matcher = (line) => {
    const normalized = toPosix(line).replace(/^\.\//, '');
    return normalized.replace(/\/+$/, '') === entry.replace(/\/+$/, '');
  };
  // Prefer .git/info/exclude: shared by all worktrees, never dirties tracked files.
  let excludePath = null;
  let excludeError = null;
  try {
    excludePath = gitExcludePath(repoRoot);
    const result = appendLineIfMissing(excludePath, entry, matcher);
    return {
      target: 'git-info-exclude',
      path: excludePath,
      entry,
      changed: result.changed,
      fallback: false,
    };
  } catch (error) {
    excludeError = error;
  }
  // Fall back to the project .gitignore only when .git/info/exclude cannot be written.
  const gitignorePath = path.join(repoRoot, '.gitignore');
  try {
    const result = appendLineIfMissing(gitignorePath, entry, matcher);
    return {
      target: 'project-gitignore',
      path: gitignorePath,
      entry,
      changed: result.changed,
      fallback: true,
      fallback_reason: excludeError.message,
    };
  } catch (gitignoreError) {
    throw validationError(
      'GITIGNORE_WRITE_FAILED',
      `Cannot write ${gitignorePath} or ${excludePath || '.git/info/exclude'}: ${gitignoreError.message}`,
      { gitignore: gitignorePath, exclude: excludePath },
    );
  }
}

function checkIgnored(repoRoot, relTaskDir) {
  const probe = `${relTaskDir.replace(/\/+$/, '')}/ledger.json`;
  const result = runGit(['check-ignore', '-v', '--', probe], repoRoot);
  if (result.status === 0) {
    return result.stdout.trim();
  }
  return null;
}

function trackedFilesUnder(repoRoot, relTaskRoot) {
  const result = runGit(['ls-files', '--', relTaskRoot], repoRoot);
  if (result.status !== 0) {
    throw validationError('GIT_ERROR', `git ls-files failed: ${result.stderr.trim()}`);
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function localDateStamp(date = new Date()) {
  const y = String(date.getFullYear());
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function normalizeRelativePath(value, fieldName) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw validationError('INVALID_TASK', `${fieldName} entries must be non-empty strings`);
  }
  let normalized = toPosix(value.trim());
  normalized = normalized.replace(/^\.\//, '').replace(/\/+$/, '');
  if (
    normalized === '' ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((segment) => segment === '..')
  ) {
    throw validationError('INVALID_TASK', `${fieldName} entries must be relative paths inside the project: ${value}`);
  }
  return normalized;
}

function normalizeStringArray(value, fieldName, { paths = false, lower = false, unique = false } = {}) {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw validationError('INVALID_TASK', `${fieldName} must be an array of strings`);
  }
  let items = value.map((item) => {
    if (typeof item !== 'string' || item.trim() === '') {
      throw validationError('INVALID_TASK', `${fieldName} entries must be non-empty strings`);
    }
    if (paths) {
      return normalizeRelativePath(item, fieldName);
    }
    let text = item.trim();
    if (lower) {
      text = text.toLowerCase();
    }
    return text;
  });
  if (unique) {
    items = [...new Set(items)];
  }
  return items;
}

function normalizeNullableString(value, fieldName) {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw validationError('INVALID_TASK', `${fieldName} must be a string or null`);
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function normalizeTaskPatch(payload) {
  if (!isPlainObject(payload)) {
    throw validationError('INVALID_TASK', 'Task input must be a JSON object');
  }
  const unknown = Object.keys(payload).filter((key) => !TASK_FIELDS.includes(key));
  if (unknown.length > 0) {
    throw validationError('INVALID_TASK', `Unknown task field(s): ${unknown.join(', ')}`, { unknown });
  }
  const patch = {};
  if ('id' in payload) {
    if (typeof payload.id !== 'string' || !ID_RE.test(payload.id)) {
      throw validationError('INVALID_TASK', 'id must match ^[A-Za-z][A-Za-z0-9_-]{0,63}$');
    }
    patch.id = payload.id;
  }
  if ('goal' in payload) {
    if (typeof payload.goal !== 'string' || payload.goal.trim() === '') {
      throw validationError('INVALID_TASK', 'goal must be a non-empty string');
    }
    patch.goal = payload.goal.trim();
  }
  if ('status' in payload) {
    if (!STATUSES.includes(payload.status)) {
      throw validationError('INVALID_TASK', `status must be one of: ${STATUSES.join(', ')}`);
    }
    patch.status = payload.status;
  }
  if ('depends_on' in payload) {
    patch.depends_on = normalizeStringArray(payload.depends_on, 'depends_on', { unique: true });
  }
  if ('write_scope' in payload) {
    patch.write_scope = normalizeStringArray(payload.write_scope, 'write_scope', { paths: true, unique: true });
  }
  if ('forbidden' in payload) {
    patch.forbidden = normalizeStringArray(payload.forbidden, 'forbidden', { paths: true, unique: true });
  }
  if ('shared_resources' in payload) {
    patch.shared_resources = normalizeStringArray(payload.shared_resources, 'shared_resources', {
      lower: true,
      unique: true,
    });
  }
  if ('acceptance' in payload) {
    if (typeof payload.acceptance !== 'string') {
      throw validationError('INVALID_TASK', 'acceptance must be a string');
    }
    patch.acceptance = payload.acceptance.trim();
  }
  if ('verify_commands' in payload) {
    patch.verify_commands = normalizeStringArray(payload.verify_commands, 'verify_commands');
  }
  if ('session_id' in payload) {
    patch.session_id = normalizeNullableString(payload.session_id, 'session_id');
  }
  if ('retries' in payload) {
    if (!Number.isInteger(payload.retries) || payload.retries < 0) {
      throw validationError('INVALID_TASK', 'retries must be a non-negative integer');
    }
    patch.retries = payload.retries;
  }
  if ('blocker' in payload) {
    patch.blocker = normalizeNullableString(payload.blocker, 'blocker');
  }
  if ('artifacts' in payload) {
    patch.artifacts = normalizeStringArray(payload.artifacts, 'artifacts');
  }
  return patch;
}

function newTaskDefaults(id) {
  return {
    id,
    goal: '',
    status: 'pending',
    depends_on: [],
    write_scope: [],
    forbidden: [],
    shared_resources: [],
    acceptance: '',
    verify_commands: [],
    session_id: null,
    retries: 0,
    blocker: null,
    artifacts: [],
  };
}

function validateStoredTask(task, index) {
  if (!isPlainObject(task)) {
    throw validationError('LEDGER_INVALID', `tasks[${index}] must be an object`);
  }
  const patch = normalizeTaskPatch(task);
  if (!patch.id) {
    throw validationError('LEDGER_INVALID', `tasks[${index}] is missing id`);
  }
  if (typeof patch.goal !== 'string' || patch.goal === '') {
    throw validationError('LEDGER_INVALID', `Task ${patch.id} is missing goal`);
  }
  return { ...newTaskDefaults(patch.id), ...patch };
}

function detectDependencyCycles(tasks) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const state = new Map(); // 0 unvisited, 1 visiting, 2 done
  const stack = [];
  const cycles = [];
  const seenCycleKeys = new Set();

  function visit(id) {
    state.set(id, 1);
    stack.push(id);
    const task = byId.get(id);
    for (const dep of task.depends_on) {
      if (!byId.has(dep)) {
        continue;
      }
      const depState = state.get(dep) || 0;
      if (depState === 1) {
        const idx = stack.indexOf(dep);
        const cycle = [...stack.slice(idx), dep];
        const key = [...cycle].sort().join('|');
        if (!seenCycleKeys.has(key)) {
          seenCycleKeys.add(key);
          cycles.push(cycle);
        }
      } else if (depState === 0) {
        visit(dep);
      }
    }
    stack.pop();
    state.set(id, 2);
  }

  for (const task of tasks) {
    if (!state.get(task.id)) {
      visit(task.id);
    }
  }
  return cycles;
}

function validateLedgerObject(ledger, { checkRefs = true, checkCycles = true } = {}) {
  if (!isPlainObject(ledger)) {
    throw validationError('LEDGER_INVALID', 'ledger.json must contain a JSON object');
  }
  if (ledger.schema_version !== SCHEMA_VERSION) {
    throw validationError('LEDGER_INVALID', `Unsupported schema_version: ${ledger.schema_version}`);
  }
  if (typeof ledger.skill !== 'string' || !SLUG_RE.test(ledger.skill)) {
    throw validationError('LEDGER_INVALID', 'ledger.skill must be a kebab-case skill name');
  }
  if (typeof ledger.slug !== 'string' || ledger.slug.trim() === '') {
    throw validationError('LEDGER_INVALID', 'ledger.slug must be a non-empty string');
  }
  if (!Array.isArray(ledger.tasks)) {
    throw validationError('LEDGER_INVALID', 'ledger.tasks must be an array');
  }
  const seen = new Set();
  const tasks = ledger.tasks.map((task, index) => {
    const normalized = validateStoredTask(task, index);
    if (seen.has(normalized.id)) {
      throw validationError('LEDGER_INVALID', `Duplicate task id: ${normalized.id}`);
    }
    seen.add(normalized.id);
    return normalized;
  });
  if (checkRefs) {
    for (const task of tasks) {
      for (const dep of task.depends_on) {
        if (!seen.has(dep)) {
          throw validationError('UNKNOWN_DEPENDENCY', `Task ${task.id} depends on unknown task ${dep}`, {
            task: task.id,
            depends_on: dep,
          });
        }
      }
    }
  }
  if (checkRefs && checkCycles) {
    const cycles = detectDependencyCycles(tasks);
    if (cycles.length > 0) {
      throw validationError('DEPENDENCY_CYCLE', 'Dependency cycle detected', { cycles });
    }
  }
  return { ...ledger, tasks };
}

function readLedger(taskDir, options = {}) {
  const ledgerPath = path.join(taskDir, 'ledger.json');
  if (!fs.existsSync(ledgerPath)) {
    throw validationError('LEDGER_NOT_FOUND', `ledger.json not found in ${taskDir}`);
  }
  let raw;
  try {
    raw = readTextFile(ledgerPath);
  } catch (error) {
    throw validationError('LEDGER_READ_FAILED', `Cannot read ${ledgerPath}: ${error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw validationError('LEDGER_INVALID_JSON', `Invalid JSON in ${ledgerPath}: ${error.message}`);
  }
  return validateLedgerObject(parsed, options);
}

function writeLedger(taskDir, ledger) {
  const ledgerPath = path.join(taskDir, 'ledger.json');
  const tmpPath = path.join(taskDir, `.ledger.json.tmp-${process.pid}`);
  const text = `${JSON.stringify(ledger, null, 2)}\n`;
  fs.writeFileSync(tmpPath, text, 'utf8');
  fs.renameSync(tmpPath, ledgerPath);
}

function resolveTaskDir(opts) {
  if (!opts['task-dir']) {
    throw usageError('--task-dir <dir> is required');
  }
  const taskDir = path.resolve(process.cwd(), opts['task-dir']);
  if (!fs.existsSync(taskDir) || !fs.statSync(taskDir).isDirectory()) {
    throw new CliError(2, 'TASK_DIR_NOT_FOUND', `Task directory does not exist: ${taskDir}`);
  }
  return taskDir;
}

function scopeSegments(pattern) {
  const normalized = toPosix(pattern).replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase();
  if (normalized === '') {
    return [];
  }
  const segments = normalized.split('/').filter(Boolean);
  const prefix = [];
  for (const segment of segments) {
    if (/[*?[\]]/.test(segment)) {
      break;
    }
    prefix.push(segment);
  }
  return prefix;
}

function scopesOverlap(a, b) {
  const left = scopeSegments(a);
  const right = scopeSegments(b);
  if (left.length === 0 || right.length === 0) {
    return true;
  }
  const limit = Math.min(left.length, right.length);
  for (let i = 0; i < limit; i += 1) {
    if (left[i] !== right[i]) {
      return false;
    }
  }
  return true;
}

function findScopeOverlaps(tasksA, tasksB) {
  const overlaps = [];
  for (const a of tasksA.write_scope) {
    for (const b of tasksB.write_scope) {
      if (scopesOverlap(a, b)) {
        overlaps.push([a, b]);
      }
    }
  }
  return overlaps;
}

function dependencyReachability(activeTasks) {
  const depAdj = new Map(activeTasks.map((task) => [task.id, []]));
  const activeIds = new Set(activeTasks.map((task) => task.id));
  for (const task of activeTasks) {
    for (const dep of task.depends_on) {
      if (activeIds.has(dep)) {
        depAdj.get(dep).push(task.id);
      }
    }
  }
  const cache = new Map();
  function reaches(from, to) {
    const key = `${from}->${to}`;
    if (cache.has(key)) {
      return cache.get(key);
    }
    const visited = new Set();
    const queue = [...depAdj.get(from)];
    let found = false;
    while (queue.length > 0) {
      const current = queue.shift();
      if (current === to) {
        found = true;
        break;
      }
      if (visited.has(current)) {
        continue;
      }
      visited.add(current);
      queue.push(...depAdj.get(current));
    }
    cache.set(key, found);
    return found;
  }
  return { depAdj, reaches };
}

function computePreflight(ledger) {
  const tasks = ledger.tasks;
  const indexById = new Map(tasks.map((task, index) => [task.id, index]));
  const active = tasks.filter((task) => task.status !== DONE_STATUS);
  const activeById = new Map(active.map((task) => [task.id, task]));
  const { reaches } = dependencyReachability(active);

  const conflicts = [];
  const dependencies = [];
  const extraEdges = []; // [from, to] enforced by resource conflict serialization

  for (const task of active) {
    for (const dep of task.depends_on) {
      if (activeById.has(dep)) {
        dependencies.push({ from: dep, to: task.id });
      }
    }
  }

  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const first = active[i];
      const second = active[j];
      const recordConflict = (type, detail) => {
        let ordered;
        if (reaches(first.id, second.id)) {
          ordered = [first.id, second.id];
        } else if (reaches(second.id, first.id)) {
          ordered = [second.id, first.id];
        } else {
          ordered = [first.id, second.id];
          extraEdges.push([first.id, second.id]);
        }
        conflicts.push({
          tasks: [first.id, second.id],
          type,
          detail,
          resolution: `serialize: ${ordered[0]} before ${ordered[1]}`,
        });
      };

      const overlaps = findScopeOverlaps(first, second);
      if (overlaps.length > 0) {
        const detail = overlaps
          .slice(0, 5)
          .map(([a, b]) => `${a} <-> ${b}`)
          .join('; ');
        recordConflict('write_scope_overlap', detail);
      }

      const shared = first.shared_resources.filter((resource) => second.shared_resources.includes(resource));
      if (shared.length > 0) {
        recordConflict('shared_resource', shared.join(', '));
      }
    }
  }

  // Build combined constraint graph over active tasks.
  const activeIds = active.map((task) => task.id);
  const adjacency = new Map(activeIds.map((id) => [id, new Set()]));
  const indegree = new Map(activeIds.map((id) => [id, 0]));
  const addEdge = (from, to) => {
    if (!adjacency.has(from) || !adjacency.has(to)) {
      return;
    }
    if (from === to) {
      return;
    }
    if (!adjacency.get(from).has(to)) {
      adjacency.get(from).add(to);
      indegree.set(to, indegree.get(to) + 1);
    }
  };
  for (const edge of dependencies) {
    addEdge(edge.from, edge.to);
  }
  for (const [from, to] of extraEdges) {
    addEdge(from, to);
  }

  const queue = activeIds.filter((id) => indegree.get(id) === 0);
  queue.sort((a, b) => indexById.get(a) - indexById.get(b));
  const level = new Map(activeIds.map((id) => [id, 0]));
  const processed = [];
  while (queue.length > 0) {
    const id = queue.shift();
    processed.push(id);
    for (const next of adjacency.get(id)) {
      level.set(next, Math.max(level.get(next), level.get(id) + 1));
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) {
        // Insert keeping ledger order for deterministic processing.
        let pos = queue.findIndex((item) => indexById.get(item) > indexById.get(next));
        if (pos === -1) {
          pos = queue.length;
        }
        queue.splice(pos, 0, next);
      }
    }
  }

  if (processed.length !== activeIds.length) {
    const remaining = activeIds.filter((id) => !processed.includes(id));
    throw validationError('SCHEDULE_CYCLE', 'Conflict serialization constraints form a cycle', {
      remaining_tasks: remaining,
      conflicts,
    });
  }

  const levelBuckets = new Map();
  for (const id of activeIds) {
    const lvl = level.get(id);
    if (!levelBuckets.has(lvl)) {
      levelBuckets.set(lvl, []);
    }
    levelBuckets.get(lvl).push(id);
  }
  const sortedLevels = [...levelBuckets.keys()].sort((a, b) => a - b);
  const batches = [];
  for (const lvl of sortedLevels) {
    const ids = levelBuckets.get(lvl).sort((a, b) => indexById.get(a) - indexById.get(b));
    for (let start = 0; start < ids.length; start += MAX_BATCH) {
      batches.push(ids.slice(start, start + MAX_BATCH));
    }
  }

  const maxLevelWidth = sortedLevels.reduce(
    (max, lvl) => Math.max(max, levelBuckets.get(lvl).length),
    0,
  );
  const maxParallel = Math.min(MAX_BATCH, maxLevelWidth);
  const warnings = [];
  if (active.length > 1 && maxParallel <= 1) {
    warnings.push({
      code: 'NO_PARALLELISM',
      message: `All ${active.length} active tasks are serialized (max_parallel=1); inspect depends_on, shared_resources, and write_scope isolation.`,
      tasks: activeIds,
    });
  }
  if (active.length > 1) {
    const commonResources = active[0].shared_resources.filter((resource) =>
      active.every((task) => task.shared_resources.includes(resource)),
    );
    if (commonResources.length > 0) {
      warnings.push({
        code: 'SHARED_RESOURCE_ALL',
        message: `All active tasks share shared_resources token(s): ${commonResources.join(', ')}; they can never run concurrently.`,
        tasks: activeIds,
        resources: commonResources,
      });
    }
    const depOut = new Map(activeIds.map((id) => [id, []]));
    const depIn = new Map(activeIds.map((id) => [id, 0]));
    for (const edge of dependencies) {
      if (depOut.has(edge.from) && depIn.has(edge.to)) {
        depOut.get(edge.from).push(edge.to);
        depIn.set(edge.to, depIn.get(edge.to) + 1);
      }
    }
    const heads = activeIds.filter((id) => depIn.get(id) === 0);
    let chainOrder = null;
    if (
      dependencies.length === activeIds.length - 1 &&
      heads.length === 1 &&
      activeIds.every((id) => depOut.get(id).length <= 1 && depIn.get(id) <= 1)
    ) {
      const order = [];
      let current = heads[0];
      while (current) {
        order.push(current);
        const next = depOut.get(current);
        current = next.length === 1 ? next[0] : null;
      }
      if (order.length === activeIds.length) {
        chainOrder = order;
      }
    }
    if (chainOrder) {
      warnings.push({
        code: 'CHAINED_DEPENDENCIES',
        message: `Active tasks form a single dependency chain (${chainOrder.join(' -> ')}); no tasks can run in parallel.`,
        tasks: chainOrder,
      });
    }
  }

  return {
    active_count: active.length,
    batches,
    conflicts,
    dependencies,
    max_parallel: maxParallel,
    warnings,
  };
}

function cmdInit(argv) {
  const { opts, positional } = parseOptions(
    argv,
    ['slug', 'skill', 'task-root', 'project-root', 'date'],
    ['help'],
  );
  if (opts.help) {
    return { command: 'help', usage: USAGE };
  }
  if (positional.length > 0) {
    throw usageError(`init takes no positional arguments: ${positional.join(' ')}`);
  }
  const slug = opts.slug;
  if (!slug) {
    throw usageError('init requires --slug <slug>');
  }
  if (!SLUG_RE.test(slug) || slug.length > 64) {
    throw usageError('slug must be kebab-case (lowercase letters, digits, single hyphens), max 64 characters');
  }
  const skill = opts.skill || DEFAULT_SKILL;
  if (!SLUG_RE.test(skill) || skill.length > 64) {
    throw usageError('skill must be kebab-case, max 64 characters');
  }
  const date = opts.date || localDateStamp();
  if (!/^\d{8}$/.test(date)) {
    throw usageError('--date must be YYYYMMDD');
  }

  const cwd = process.cwd();
  const explicitTaskRoot = Boolean(opts['task-root']);
  let resolvedProjectRoot = null;
  let taskRoot;
  if (explicitTaskRoot) {
    taskRoot = path.resolve(cwd, opts['task-root']);
  } else {
    resolvedProjectRoot = opts['project-root']
      ? path.resolve(cwd, opts['project-root'])
      : gitToplevel(cwd) || path.resolve(cwd);
    taskRoot = path.join(resolvedProjectRoot, '.agent', skill);
  }

  fs.mkdirSync(taskRoot, { recursive: true });

  const repoRoot = gitToplevel(taskRoot);
  let relTaskRoot = null;
  if (repoRoot) {
    const rel = toPosix(path.relative(repoRoot, taskRoot));
    if (rel === '' || rel === '.') {
      throw usageError('Task root cannot be the repository root itself; use a dedicated subdirectory');
    }
    if (!rel.startsWith('../') && rel !== '..' && !path.isAbsolute(rel)) {
      relTaskRoot = rel;
    }
  }

  const trackedBefore = relTaskRoot ? trackedFilesUnder(repoRoot, relTaskRoot) : [];
  if (trackedBefore.length > 0) {
    throw validationError('TASK_ROOT_TRACKED', `Task root already contains tracked files: ${relTaskRoot}`, {
      tracked: trackedBefore.slice(0, 20),
      next_actions: [`git rm -r --cached -- ${relTaskRoot}`],
    });
  }

  let dirName = `${date}-${slug}`;
  let suffix = 1;
  while (fs.existsSync(path.join(taskRoot, dirName))) {
    suffix += 1;
    dirName = `${date}-${slug}-${suffix}`;
  }
  const taskDir = path.join(taskRoot, dirName);
  fs.mkdirSync(path.join(taskDir, 'briefs'), { recursive: true });
  fs.mkdirSync(path.join(taskDir, 'reports'), { recursive: true });
  fs.mkdirSync(path.join(taskDir, 'verify'), { recursive: true });
  fs.mkdirSync(path.join(taskDir, 'inputs'), { recursive: true });

  const rootGitignoreResult = ensureTaskRootGitignore(taskRoot);

  const now = new Date().toISOString();
  const ledger = {
    schema_version: SCHEMA_VERSION,
    skill,
    slug,
    date,
    created_at: now,
    updated_at: now,
    tasks: [],
  };
  writeLedger(taskDir, ledger);

  let gitInfo;
  if (repoRoot && relTaskRoot) {
    const relTaskDir = `${relTaskRoot}/${dirName}`;
    const repoIgnore = ensureRepoIgnore(repoRoot, relTaskRoot);
    const ignoredBy = checkIgnored(repoRoot, relTaskDir);
    if (!ignoredBy) {
      throw validationError('NOT_IGNORED', `Task directory is not ignored by git: ${relTaskDir}`, {
        next_actions: [`git check-ignore -v -- ${relTaskDir}/ledger.json`],
      });
    }
    const tracked = trackedFilesUnder(repoRoot, relTaskRoot);
    if (tracked.length > 0) {
      throw validationError('TASK_ROOT_TRACKED', `Task root became tracked: ${relTaskRoot}`, { tracked });
    }
    const gitignoreTracked = runGit(['ls-files', '--', '.gitignore'], repoRoot).stdout.trim() !== '';
    gitInfo = {
      is_repo: true,
      repo_root: repoRoot,
      task_root_rel: relTaskRoot,
      root_gitignore: repoIgnore,
      task_root_gitignore: {
        path: rootGitignoreResult.file,
        changed: rootGitignoreResult.changed,
      },
      ignored: true,
      ignored_by: ignoredBy,
      tracked: false,
      project_gitignore_tracked: gitignoreTracked,
    };
  } else {
    gitInfo = {
      is_repo: false,
      repo_root: null,
      ignored: null,
      tracked: false,
      note: 'Task root is not inside a git repository; skip ignore setup.',
    };
  }

  const nextActions = [
    `node scripts/orchestrator.mjs ledger upsert-task --task-dir "${taskDir}" --input <task.json|->`,
    `node scripts/orchestrator.mjs preflight --task-dir "${taskDir}"`,
  ];
  if (
    gitInfo.root_gitignore &&
    gitInfo.root_gitignore.target === 'project-gitignore' &&
    gitInfo.root_gitignore.changed &&
    gitInfo.project_gitignore_tracked
  ) {
    nextActions.push(`Commit or explain the .gitignore change: ${gitInfo.root_gitignore.path}`);
  }

  return {
    command: 'init',
    skill,
    slug,
    date,
    project_root: repoRoot || resolvedProjectRoot || path.resolve(cwd),
    task_root: taskRoot,
    task_dir: taskDir,
    task_dir_name: dirName,
    collision_suffix: suffix,
    files: {
      ledger: path.join(taskDir, 'ledger.json'),
      briefs_dir: path.join(taskDir, 'briefs'),
      reports_dir: path.join(taskDir, 'reports'),
      verify_dir: path.join(taskDir, 'verify'),
      inputs_dir: path.join(taskDir, 'inputs'),
    },
    git: gitInfo,
    next_actions: nextActions,
  };
}

function readJsonInput(inputPath) {
  let raw;
  try {
    if (inputPath === '-') {
      raw = fs.readFileSync(0, 'utf8');
    } else {
      raw = readTextFile(path.resolve(process.cwd(), inputPath));
    }
  } catch (error) {
    throw new CliError(2, 'INPUT_READ_FAILED', `Cannot read input ${inputPath}: ${error.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw validationError('INVALID_TASK_JSON', `Input is not valid JSON: ${error.message}`);
  }
}

function cmdLedger(argv) {
  if (argv.length === 0 || argv[0] === '-h' || argv[0] === '--help') {
    return { command: 'help', usage: USAGE };
  }
  const action = argv[0];
  if (!['validate', 'upsert-task'].includes(action)) {
    throw usageError(`Unknown ledger action: ${action} (expected validate or upsert-task)`);
  }
  const valueOpts = action === 'upsert-task' ? ['task-dir', 'input'] : ['task-dir'];
  const { opts, positional } = parseOptions(argv.slice(1), valueOpts, ['help']);
  if (opts.help) {
    return { command: 'help', usage: USAGE };
  }
  if (positional.length > 0) {
    throw usageError(`ledger ${action} takes no positional arguments: ${positional.join(' ')}`);
  }
  const taskDir = resolveTaskDir(opts);
  const ledger = readLedger(
    taskDir,
    action === 'upsert-task' ? { checkRefs: false, checkCycles: false } : { checkRefs: true, checkCycles: true },
  );

  if (action === 'validate') {
    const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
    for (const task of ledger.tasks) {
      counts[task.status] += 1;
    }
    return {
      command: 'ledger',
      action,
      task_dir: taskDir,
      task_count: ledger.tasks.length,
      valid: true,
      counts,
    };
  }

  if (!opts.input) {
    throw usageError('ledger upsert-task requires --input <json-file|->');
  }
  const payload = readJsonInput(opts.input);
  const patch = normalizeTaskPatch(payload);
  if (!patch.id) {
    throw validationError('INVALID_TASK', 'Task input must include id');
  }
  const index = ledger.tasks.findIndex((task) => task.id === patch.id);
  let created = false;
  let fullTask;
  if (index >= 0) {
    fullTask = { ...ledger.tasks[index], ...patch, id: patch.id };
  } else {
    created = true;
    if (!patch.goal) {
      throw validationError('INVALID_TASK', 'New task requires a non-empty goal');
    }
    fullTask = { ...newTaskDefaults(patch.id), ...patch };
  }
  validateStoredTask(fullTask, index >= 0 ? index : ledger.tasks.length);

  if (index >= 0) {
    ledger.tasks[index] = fullTask;
  } else {
    ledger.tasks.push(fullTask);
  }
  ledger.updated_at = new Date().toISOString();
  delete ledger.preflight;
  writeLedger(taskDir, ledger);

  return {
    command: 'ledger',
    action,
    task_dir: taskDir,
    created,
    task: fullTask,
    preflight_stale: true,
    next_actions: [`node scripts/orchestrator.mjs preflight --task-dir "${taskDir}"`],
  };
}

function cmdPreflight(argv) {
  const { opts, positional } = parseOptions(argv, ['task-dir'], ['help']);
  if (opts.help) {
    return { command: 'help', usage: USAGE };
  }
  if (positional.length > 0) {
    throw usageError(`preflight takes no positional arguments: ${positional.join(' ')}`);
  }
  const taskDir = resolveTaskDir(opts);
  const ledger = readLedger(taskDir);
  const result = computePreflight(ledger);
  const now = new Date().toISOString();
  ledger.preflight = {
    computed_at: now,
    valid: true,
    schedule_basis: 'non_done_tasks',
    dispatch_mode: 'rolling',
    max_batch_size: MAX_BATCH,
    max_parallel: result.max_parallel,
    batches: result.batches,
    conflicts: result.conflicts,
    dependencies: result.dependencies,
    warnings: result.warnings,
  };
  ledger.updated_at = now;
  writeLedger(taskDir, ledger);

  return {
    command: 'preflight',
    task_dir: taskDir,
    task_count: ledger.tasks.length,
    active_task_count: result.active_count,
    valid: true,
    dispatch_mode: 'rolling',
    max_parallel: result.max_parallel,
    batches: result.batches,
    conflicts: result.conflicts,
    dependencies: result.dependencies,
    warnings: result.warnings,
  };
}

function escapeCell(text) {
  return String(text)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function buildReportMarkdown(ledger, taskDir) {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const task of ledger.tasks) {
    counts[task.status] += 1;
  }
  const preflight = ledger.preflight;
  const batchById = new Map();
  if (preflight && Array.isArray(preflight.batches)) {
    preflight.batches.forEach((batch, index) => {
      for (const id of batch) {
        batchById.set(id, index + 1);
      }
    });
  }
  const lines = [];
  lines.push('## 调度结果');
  lines.push('');
  lines.push(`- 技能：\`${ledger.skill}\``);
  lines.push(`- 任务：\`${ledger.slug}\`（${ledger.date}）`);
  lines.push(`- 任务目录：\`${taskDir}\``);
  lines.push(
    `- 状态计数：${STATUSES.map((status) => `\`${status}\` ${counts[status]}`).join(' · ')}`,
  );
  if (preflight && typeof preflight.max_parallel === 'number') {
    lines.push(`- 最大并发：\`${preflight.max_parallel}\`（滚动调度，上限 ${MAX_BATCH}）`);
  }
  lines.push('');
  if (!preflight) {
    lines.push('**冲突预检**：未运行（台账变更后需重新运行 `preflight`）');
    lines.push('');
  }
  lines.push('| 批次 | 任务 | 状态 | 依赖 | 报告/产物 | 验证 |');
  lines.push('|------|------|------|------|-----------|------|');
  if (ledger.tasks.length === 0) {
    lines.push('| - | - | - | - | - | - |');
  } else {
    for (const task of ledger.tasks) {
      const batch = batchById.get(task.id);
      const deps = task.depends_on.length > 0 ? task.depends_on.join(', ') : '-';
      const artifacts = [...new Set([`reports/${task.id}.md`, ...task.artifacts])];
      const verify = task.verify_commands.length > 0 ? task.verify_commands.join('<br>') : '-';
      lines.push(
        `| ${batch ?? '-'} | ${escapeCell(task.id)}: ${escapeCell(task.goal)} | \`${task.status}\` | ${escapeCell(
          deps,
        )} | ${escapeCell(artifacts.join('<br>'))} | ${escapeCell(verify)} |`,
      );
    }
  }
  lines.push('');
  if (preflight && Array.isArray(preflight.conflicts) && preflight.conflicts.length > 0) {
    lines.push('**冲突预检**：');
    for (const conflict of preflight.conflicts) {
      lines.push(
        `- ${conflict.tasks[0]} ↔ ${conflict.tasks[1]}：\`${conflict.type}\` — ${conflict.detail}（${conflict.resolution}）`,
      );
    }
  } else if (preflight) {
    lines.push('**冲突预检**：无冲突');
  }
  lines.push('');
  if (preflight && Array.isArray(preflight.warnings) && preflight.warnings.length > 0) {
    lines.push('**并发提示**：');
    for (const warning of preflight.warnings) {
      lines.push(`- \`${warning.code}\`：${warning.message}`);
    }
    lines.push('');
  }
  const blockers = ledger.tasks.filter(
    (task) => task.status === 'blocked' || (task.status !== 'done' && task.blocker),
  );
  if (blockers.length === 0) {
    lines.push('**阻塞项**：无');
  } else {
    lines.push('**阻塞项**：');
    for (const task of blockers) {
      const detail = task.blocker ? task.blocker : '（未填写原因）';
      lines.push(`- ${task.id}（\`${task.status}\`，retries=${task.retries}）：${detail}`);
    }
  }
  lines.push('');
  return { markdown: lines.join('\n'), counts };
}

function cmdReport(argv) {
  const { opts, positional } = parseOptions(argv, ['task-dir', 'out'], ['help']);
  if (opts.help) {
    return { command: 'help', usage: USAGE };
  }
  if (positional.length > 0) {
    throw usageError(`report takes no positional arguments: ${positional.join(' ')}`);
  }
  const taskDir = resolveTaskDir(opts);
  const ledger = readLedger(taskDir);
  const { markdown, counts } = buildReportMarkdown(ledger, taskDir);
  let outPath = null;
  if (opts.out) {
    const resolved = path.resolve(taskDir, opts.out);
    const relative = path.relative(taskDir, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative) || relative === '') {
      throw usageError('--out must resolve inside the task directory');
    }
    outPath = resolved;
    writeTextFile(outPath, markdown);
  }
  return {
    command: 'report',
    task_dir: taskDir,
    task_count: ledger.tasks.length,
    counts,
    preflight_present: Boolean(ledger.preflight),
    markdown,
    out_path: outPath,
  };
}

function run(argv) {
  if (argv.length === 0 || argv[0] === '-h' || argv[0] === '--help' || argv[0] === 'help') {
    return { command: 'help', usage: USAGE };
  }
  const command = argv[0];
  if (command === 'init') {
    return cmdInit(argv.slice(1));
  }
  if (command === 'preflight') {
    return cmdPreflight(argv.slice(1));
  }
  if (command === 'ledger') {
    return cmdLedger(argv.slice(1));
  }
  if (command === 'report') {
    return cmdReport(argv.slice(1));
  }
  throw usageError(`Unknown command: ${command}`);
}

const rawArgs = process.argv.slice(2);
const requestedCommand = rawArgs[0] && !rawArgs[0].startsWith('-') ? rawArgs[0] : null;
try {
  const payload = run(rawArgs);
  if (payload.usage && payload.command === 'help') {
    process.stdout.write(`${JSON.stringify({ ok: true, ...payload }, null, 2)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify({ ok: true, ...payload }, null, 2)}\n`);
  }
  process.exitCode = 0;
} catch (error) {
  const exitCode = error instanceof CliError ? error.exitCode : 1;
  const code = error instanceof CliError ? error.code : 'INTERNAL_ERROR';
  const message = error instanceof Error ? error.message : String(error);
  const errorPayload = { code, message };
  if (error instanceof CliError && error.details !== undefined) {
    errorPayload.details = error.details;
  }
  process.stdout.write(
    `${JSON.stringify({ ok: false, command: requestedCommand, error: errorPayload }, null, 2)}\n`,
  );
  process.stderr.write(`[orchestrator] ${message}\n`);
  process.exitCode = exitCode;
}
