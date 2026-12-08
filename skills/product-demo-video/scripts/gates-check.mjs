#!/usr/bin/env node
// Checks the comprehension gates without a browser, a voice key, or a video.
// Run: node scripts/gates-check.mjs
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNarration } from './lib.mjs';
import { runProofs } from './proofs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok    ${name}`); } catch (error) { failures += 1; console.log(`FAIL  ${name}\n      ${error.message}`); }
};
const dirs = [];
const temp = (files) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gates-'));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(dir, name), body);
  return dir;
};

// M1. The template carries the ask readback, and only one screen holds it.
check('template has the ask readback with five rows', () => {
  const html = readFileSync(path.join(here, '..', '..', 'mockup-review', 'assets', 'template', 'index.html'), 'utf8');
  if (!/data-screen="ask"/.test(html)) throw new Error('no ask screen');
  const rows = html.match(/<tr><td>\d<\/td>/g) ?? [];
  if (rows.length !== 5) throw new Error(`expected 5 rows, found ${rows.length}`);
  if (!/<th>Right\?<\/th>/.test(html)) throw new Error('no Right? column');
});

// M4. Parsing by header, so a new column never shifts the old ones.
check('narration reads columns by name', () => {
  const rows = parseNarration([
    '| id | start (s) | on screen | line | proof | audio |',
    '| A.1 | 2.5 | Intro | The line. | cmd:true | voice/a.wav |',
  ].join('\n'));
  if (rows[0].proof !== 'cmd:true') throw new Error(`proof was ${rows[0].proof}`);
  if (rows[0].audio !== 'voice/a.wav') throw new Error(`audio was ${rows[0].audio}`);
  if (rows[0].line !== 'The line.') throw new Error(`line was ${rows[0].line}`);
});

check('a table with no header still parses', () => {
  const rows = parseNarration('| A.1 | 2.5 | Intro | The line. |');
  if (rows[0].line !== 'The line.' || rows[0].screen !== 'Intro') throw new Error(JSON.stringify(rows[0]));
  if (rows[0].proof !== '' || rows[0].audio !== '') throw new Error('new columns must default to empty');
});

check('an unknown column does not shift the known ones', () => {
  const rows = parseNarration([
    '| id | start (s) | on screen | line | proof | audio | note |',
    '| A.1 | 1 | S | The line. | cmd:true |  | anything |',
  ].join('\n'));
  if (rows[0].proof !== 'cmd:true') throw new Error(`proof was ${rows[0].proof}`);
});

// M4. The proof runner, tested without a video or ffmpeg.
check('a failing command fails the proof', () => {
  const result = runProofs([{ id: 'A.1', line: 'A claim.', proof: 'cmd:exit 1' }], tmpdir());
  if (result.failed.length !== 1) throw new Error(JSON.stringify(result));
  if (result.failed[0].row !== 'A.1') throw new Error('the row id is not reported');
});

check('a passing command passes the proof', () => {
  const result = runProofs([{ id: 'A.1', line: 'A claim.', proof: 'cmd:exit 0' }], tmpdir());
  if (result.failed.length !== 0) throw new Error(JSON.stringify(result));
  if (result.checked !== 1) throw new Error('the proof was not counted');
});

check('an unknown proof kind is rejected with a hint', () => {
  const result = runProofs([{ id: 'A.1', line: 'A claim.', proof: 'because I said so' }], tmpdir());
  if (!/use test:, cmd:, or manual:/.test(result.failed[0]?.detail ?? '')) throw new Error(JSON.stringify(result));
});

check('a stale manual proof fails and a fresh one passes', () => {
  const stale = runProofs([{ id: 'A.1', line: 'L', proof: 'manual:Felipe 2020-01-01' }], tmpdir());
  if (stale.failed.length !== 1) throw new Error('a manual proof older than 90 days must fail');
  const fresh = runProofs([{ id: 'A.1', line: 'L', proof: 'manual:Felipe 2026-12-01' }], tmpdir(), { now: Date.parse('2026-12-04') });
  if (fresh.failed.length !== 0) throw new Error(JSON.stringify(fresh));
});

check('a manual proof without a date fails', () => {
  const result = runProofs([{ id: 'A.1', line: 'L', proof: 'manual:Felipe' }], tmpdir());
  if (!/no date/.test(result.failed[0]?.detail ?? '')) throw new Error(JSON.stringify(result));
});

check('a row with no proof is counted as missing, not failed', () => {
  const result = runProofs([{ id: 'A.1', line: 'L', proof: '' }], tmpdir());
  if (result.missing !== 1 || result.failed.length !== 0) throw new Error(JSON.stringify(result));
});

check('a cue with no spoken line needs no proof', () => {
  const result = runProofs([{ id: 'A.1', line: '', proof: '' }], tmpdir());
  if (result.missing !== 0) throw new Error(JSON.stringify(result));
});

// M5. A row whose audio file is missing fails before any provider call.
check('a missing owner recording stops the run and names the row', () => {
  const dir = temp({
    'narration.md': ['| id | start (s) | on screen | line | audio |', '| A.1 | 0 | S | A line. | voice/absent.wav |'].join('\n'),
    'demo.config.json': JSON.stringify({ name: 't', voice: { provider: 'silent' } }),
  });
  const result = spawnSync(process.execPath, [path.join(here, 'voice.mjs'), dir], { encoding: 'utf8' });
  if (result.status === 0) throw new Error('voice passed with a missing recording');
  if (!/A\.1: audio file not found/.test(result.stderr)) throw new Error(`unexpected error:\n${result.stderr}`);
});

// M2. The quiz is built from the timing file, one question per chapter.
check('quiz writes one question per chapter', () => {
  const dir = temp({
    'demo.config.json': JSON.stringify({ name: 'quiz-demo' }),
    'narration.md': ['| id | start (s) | on screen | line |', '| A.1 | 0 | Inbox | First claim. |', '| B.1 | 10 | Reply | Second claim. |'].join('\n'),
  });
  mkdirSync(path.join(dir, 'out'), { recursive: true });
  mkdirSync(path.join(dir, 'voice'), { recursive: true });
  writeFileSync(path.join(dir, 'out', 'timing.json'), JSON.stringify({
    chapters: [
      { id: 'A', label: '01  Inbox', at: 0, end: 9.9 },
      { id: 'B', label: '02  Reply', at: 10, end: 20 },
    ],
    cues: [
      { id: 'A.1', at: 1, dur: 2, text: 'First claim.', screen: 'Inbox' },
      { id: 'B.1', at: 11, dur: 2, text: 'Second claim.', screen: 'Reply' },
    ],
  }));
  writeFileSync(path.join(dir, 'voice', 'cues.json'), JSON.stringify({ cues: {} }));
  const result = spawnSync(process.execPath, [path.join(here, 'quiz.mjs'), dir], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  const quiz = readFileSync(path.join(dir, 'out', 'quiz.md'), 'utf8');
  if ((quiz.match(/^## /gm) ?? []).length !== 2) throw new Error(`expected 2 questions:\n${quiz}`);
  if (!quiz.includes('First claim.') || !quiz.includes('Second claim.')) throw new Error('answers missing');
});

// M3. record.mjs reads the flag and defaults to mocks on.
check('record defaults to mocks and honours useMocks false', () => {
  const source = readFileSync(path.join(here, 'record.mjs'), 'utf8');
  if (!/cfg\.useMocks !== false/.test(source)) throw new Error('the default is not mocks on');
  if (!/if \(useMocks && scenario\.mocks\)/.test(source)) throw new Error('the mocks are not gated by the flag');
  if (!/liveMisses\.push/.test(source) && !/liveMisses/.test(source)) throw new Error('a missing target is not recorded');
});

for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\ngates-check: ${failures} failed` : '\ngates-check: ok');
if (failures) process.exitCode = 1;
