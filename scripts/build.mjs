#!/usr/bin/env node
/* Builds every page into dist/ as one self-contained index.html each.
   sites/<name>/index.html carries  /*@@include file@@*\/  markers: "x.js" is shared/engine/x.js,
   "ui/x" is shared/ui/x. Output layout (what GitHub Pages publishes):
     dist/index.html  -> sends visitors to app/
     dist/app/  dist/montecarlo/  dist/stay-or-go/  dist/tax/                                    */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MARK = /\/\*@@include ((?:ui\/)?[\w.-]+)@@\*\/(\n?)/g;

/* Links between pages carry ?v=@@V@@. The build swaps in a fingerprint of every page's contents, so each
   release changes the address the phone asks for and it can't show a stale copy from its browser cache
   (the pages other than the app aren't covered by the app's service worker). */
const VTOKEN = /@@V@@/g;
/* @@STAMP@@ becomes the version line the app shows under More, e.g. "CIO Pilots v2026.12.04 (build 7842b183e1)":
   the date of the commit being built, and the same fingerprint the page links carry. */
const STOKEN = /@@STAMP@@/g;
export function commitDate() {
  try { const d = execSync('git log -1 --format=%cs', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); if (/^\d{4}-\d\d-\d\d$/.test(d)) return d; } catch (e) {}
  return new Date().toISOString().slice(0, 10);
}
export function buildStamp(v, date) { return `CIO Pilots v${date.replace(/-/g, '.')} (build ${v})`; }
export function assemble(site, v, stamp) {
  const src = fs.readFileSync(path.join(ROOT, 'sites', site, 'index.html'), 'utf8');
  return src.replace(MARK, (_, file, nl) => {
    const p = file.startsWith('ui/') ? path.join(ROOT, 'shared', file) : path.join(ROOT, 'shared/engine', file);
    if (!fs.existsSync(p)) throw new Error(`${site}: missing ${path.relative(ROOT, p)}`);
    const body = fs.readFileSync(p, 'utf8');
    return body.endsWith('\n') ? body : body + nl;
  }).replace(VTOKEN, v || 'dev').replace(STOKEN, stamp || 'CIO Pilots (dev build)');
}
export function pagesVersion() {
  const h = crypto.createHash('sha256');
  for (const s of sites()) h.update(s + '\0' + assemble(s, ''));
  return h.digest('hex').slice(0, 10);
}
export function sites() {
  return fs.readdirSync(path.join(ROOT, 'sites')).filter(d => fs.existsSync(path.join(ROOT, 'sites', d, 'index.html')));
}
export function buildAll() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  const v = pagesVersion(), stamp = buildStamp(v, commitDate());
  for (const s of sites()) {
    const out = path.join(DIST, s);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'index.html'), assemble(s, v, stamp));
    for (const f of fs.readdirSync(path.join(ROOT, 'sites', s)))
      if (f !== 'index.html') fs.copyFileSync(path.join(ROOT, 'sites', s, f), path.join(out, f));
  }
  for (const f of fs.readdirSync(path.join(ROOT, 'shared/static')))
    fs.copyFileSync(path.join(ROOT, 'shared/static', f), path.join(DIST, 'app', f));
  fs.writeFileSync(path.join(DIST, 'index.html'),
    '<!DOCTYPE html><meta charset="utf-8"><title>CIO for pilots</title><meta http-equiv="refresh" content="0; url=app/"><a href="app/">Open the app</a>\n');
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
  return DIST;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildAll();
  console.log('built ' + sites().join(', ') + ' -> dist/');
}
