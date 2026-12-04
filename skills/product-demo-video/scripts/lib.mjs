import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export function readConfig(project) {
  return JSON.parse(readFileSync(path.join(project, 'demo.config.json'), 'utf8'));
}

// Columns come from the header row when it exists, so a new column never shifts the old ones.
// An old table with no header keeps the first four positions.
export function parseNarration(markdown) {
  const cells = markdown.split('\n').map((line) => line.split('|').map((cell) => cell.trim()));
  const header = cells.find((row) => /^id$/i.test(row[1] ?? ''));
  const at = (name, fallback) => {
    if (!header) return fallback;
    const index = header.findIndex((cell) => cell.toLowerCase().replace(/\s*\(.*\)$/, '') === name);
    return index > 0 ? index : fallback;
  };
  const col = { id: at('id', 1), start: at('start', 2), screen: at('on screen', 3), line: at('line', 4), proof: at('proof', 5), audio: at('audio', 6) };
  return cells
    .filter((row) => /^[A-Z]\.\d+$/.test(row[col.id] ?? ''))
    .map((row) => ({
      id: row[col.id],
      start: row[col.start] ?? '',
      screen: row[col.screen] ?? '',
      line: row[col.line] ?? '',
      proof: row[col.proof] ?? '',
      audio: row[col.audio] ?? '',
    }));
}

export function loadNarration(project) {
  const rows = parseNarration(readFileSync(path.join(project, 'narration.md'), 'utf8'));
  if (!rows.length) throw new Error('narration.md has no lines. Use rows like | A.1 |  | screen | spoken line |');
  return rows;
}

export function probeDuration(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
}

export function wordsOf(text) {
  return text.toLowerCase().replace(/([a-z])-([a-z])/g, '$1$2').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
