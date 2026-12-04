#!/usr/bin/env node
/* This repo is public. Fails if anything that identifies money, access or a real person is about to
   be committed: Apps Script deployment URLs, sheet links, tokens, keys, data exports, SSN-shaped numbers.
   Optional: list private words (your own name, your kids' names, account numbers) one per line in
   .private-terms — that file is git-ignored, so the list itself never becomes public. */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let files;
try { files = execSync('git ls-files --cached --others --exclude-standard', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); }
catch { files = []; }
const BANNED_EXT = /\.(csv|tsv|xlsx|xlsm|xls|ods|ofx|qfx|qif|pdf|numbers)$/i;
const PATTERNS = [
  [/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}/, 'Apps Script deployment URL'],
  [/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{25,}/, 'Google Sheet link'],
  [/[?&]token=[A-Za-z0-9_-]{8,}/, 'literal token in a URL'],
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/gh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\b\d{3}-\d{2}-\d{4}\b/, 'SSN-shaped number'],
];
const privFile = path.join(ROOT, '.private-terms');
const PRIVATE = fs.existsSync(privFile) ? fs.readFileSync(privFile, 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [];
const problems = [];
for (const f of files) {
  if (BANNED_EXT.test(f)) { problems.push(`${f}: data export files do not belong in the repo`); continue; }
  if (/\.(png|jpe?g|gif|ico|webp)$/i.test(f) || f === 'scripts/check-secrets.mjs' || f === '.private-terms') continue;
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  for (const [re, what] of PATTERNS) if (re.test(text)) problems.push(`${f}: ${what}`);
  for (const w of PRIVATE) if (new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) problems.push(`${f}: contains a private term from .private-terms`);
}
if (problems.length) { console.error('Refusing — sensitive content found:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`secrets check: ${files.length} files clean${PRIVATE.length ? `, ${PRIVATE.length} private terms checked` : ''}`);
