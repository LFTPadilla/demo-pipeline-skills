#!/usr/bin/env node
// One question per chapter, built from the cues. Answer the quiz with the video closed.
// A quiz is the cheap form of the activity that made animation help in the studies.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readConfig } from './lib.mjs';

const project = path.resolve(process.argv[2] ?? '.');
const cfg = readConfig(project);
const timingFile = path.join(project, 'out', 'timing.json');
if (!existsSync(timingFile)) {
  console.error(`quiz: ${timingFile} is missing. Run sync.mjs before quiz.mjs.`);
  process.exit(1);
}
const timing = JSON.parse(readFileSync(timingFile, 'utf8'));
const only = JSON.parse(readFileSync(path.join(project, 'voice', 'cues.json'), 'utf8')).cues;

const rows = [];
for (const chapter of timing.chapters) {
  const cues = timing.cues.filter((cue) => cue.at >= chapter.at && cue.at < chapter.end);
  if (!cues.length) continue;
  // The first cue of a chapter states what the chapter adds. The last one states the outcome.
  const first = cues[0];
  const last = cues[cues.length - 1];
  const where = first.screen || chapter.title;
  rows.push({
    chapter: chapter.label,
    prompt: `In "${where}", what does the change do?`,
    answer: first.text,
    followUp: last === first ? '' : `And what is the result at the end of this part? ${last.text}`,
  });
}

const lines = [
  `# Quiz: ${cfg.title ?? cfg.name ?? 'demo'}`,
  '',
  'Close the video and the diff before you read the answers.',
  'Say each answer out loud in your own words. A line you cannot say is a line to read again.',
  '',
];
for (const [index, row] of rows.entries()) {
  lines.push(`## ${index + 1}. ${row.chapter}`);
  lines.push('');
  lines.push(row.prompt);
  lines.push('');
  lines.push('> Answer: ' + row.answer);
  if (row.followUp) { lines.push('>'); lines.push('> ' + row.followUp); }
  lines.push('');
}

const out = path.join(project, 'out', 'quiz.md');
writeFileSync(out, lines.join('\n'));
console.log(`quiz: ${rows.length} questions, ${out}`);
if (!rows.length) process.exitCode = 1;
