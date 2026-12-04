// A spoken line is a claim. Each claim names a test, a command, or a person and a date.
import { spawnSync } from 'node:child_process';

// test:<path or node id>  runs pytest in the project
// cmd:<shell command>     runs a shell command in the project
// manual:<who> <date>     a person checked it, dated within the last 90 days
const MAX_MANUAL_DAYS = 90;

export function parseProof(proof) {
  const [kind, ...rest] = String(proof).trim().split(':');
  return { kind: kind.trim(), value: rest.join(':').trim() };
}

export function runProof(row, dir, { run = spawnSync, now = Date.now() } = {}) {
  const proof = String(row.proof ?? '').trim();
  if (!proof) return { row: row.id, state: 'missing' };

  const { kind, value } = parseProof(proof);
  if (kind === 'test') {
    const result = run(process.env.PROOF_TEST ?? 'python3', ['-m', 'pytest', value, '-q'], { cwd: dir, encoding: 'utf8' });
    return { row: row.id, state: result.status === 0 ? 'ok' : 'failed', detail: proof };
  }
  if (kind === 'cmd') {
    const result = run(value, { cwd: dir, encoding: 'utf8', shell: true });
    return { row: row.id, state: result.status === 0 ? 'ok' : 'failed', detail: proof };
  }
  if (kind === 'manual') {
    const when = /(\d{4}-\d{2}-\d{2})\s*$/.exec(value)?.[1];
    if (!when) return { row: row.id, state: 'failed', detail: `${proof} (no date)` };
    const days = (now - Date.parse(when)) / 86_400_000;
    if (days > MAX_MANUAL_DAYS) return { row: row.id, state: 'failed', detail: `${proof} (older than ${MAX_MANUAL_DAYS} days)` };
    return { row: row.id, state: 'ok', detail: proof };
  }
  return { row: row.id, state: 'failed', detail: `${proof} (use test:, cmd:, or manual:)` };
}

export function runProofs(rows, dir, options) {
  const results = rows.filter((row) => row.line).map((row) => runProof(row, dir, options));
  return {
    checked: results.filter((r) => r.state !== 'missing').length,
    missing: results.filter((r) => r.state === 'missing').length,
    failed: results.filter((r) => r.state === 'failed'),
    results,
  };
}
