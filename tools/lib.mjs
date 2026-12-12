import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

export const rel = (p) => relative(ROOT, p).split(sep).join('/');

export function appFiles() {
  const roots = ['index.html', 'catalog.json', 'manifest.webmanifest'];
  const dirs = ['core', 'packs', 'icons'].map((d) => join(ROOT, d));
  const files = dirs.flatMap(walk).map(rel).filter((f) => !f.endsWith('.md'));
  return [...roots, ...files].sort();
}
