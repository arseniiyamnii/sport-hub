import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { ROOT, walk, rel, appFiles } from './lib.mjs';

const errors = [];
const SPEC = /(?:\bimport\s*\(\s*|\bfrom\s+|\bimport\s+)['"]([^'"]+)['"]/g;

function specs(file) {
  return [...readFileSync(file, 'utf8').matchAll(SPEC)].map((m) => m[1]);
}

function inside(child, parent) {
  const r = rel(child);
  const p = rel(parent);
  return r === p || r.startsWith(`${p}/`);
}

function checkSpec(file, spec, allowedDir, label) {
  if (spec.startsWith('@core/')) {
    if (label === 'core') errors.push(`${rel(file)}: внутри ядра импорт через относительный путь, не через @core/: ${spec}`);
    const target = join(ROOT, 'core', spec.slice('@core/'.length));
    if (!existsSync(target)) errors.push(`${rel(file)}: нет файла ${spec}`);
    return;
  }
  if (/^[a-z]+:/i.test(spec) || spec.startsWith('/')) {
    errors.push(`${rel(file)}: абсолютный путь запрещён: ${spec}`);
    return;
  }
  const target = resolve(dirname(file), spec);
  if (!inside(target, allowedDir)) errors.push(`${rel(file)}: выходит за пределы ${rel(allowedDir)}: ${spec}`);
  else if (!existsSync(target)) errors.push(`${rel(file)}: нет файла ${spec}`);
}

const coreDir = join(ROOT, 'core');
for (const f of walk(coreDir).filter((f) => f.endsWith('.js'))) {
  for (const s of specs(f)) checkSpec(f, s, coreDir, 'core');
}

const packsDir = join(ROOT, 'packs');
for (const id of existsSync(packsDir) ? walk(packsDir).filter((f) => f.endsWith('/pack.json')) : []) {
  const dir = dirname(id);
  const pack = JSON.parse(readFileSync(id, 'utf8'));
  if (rel(dir) !== `packs/${pack.id}`) errors.push(`${rel(id)}: id "${pack.id}" не совпадает с каталогом`);
  if (pack.id === 'core') errors.push(`${rel(id)}: id "core" зарезервирован ядром`);
  for (const f of walk(dir).filter((f) => f.endsWith('.js'))) {
    for (const s of specs(f)) checkSpec(f, s, dir, 'pack');
  }
  for (const ex of pack.exercises || []) {
    checkSpec(id, ex.module, dir, 'pack');
    for (const p of Object.values(ex.data || {})) checkSpec(id, p, dir, 'pack');
  }
}

const catalog = JSON.parse(readFileSync(join(ROOT, 'catalog.json'), 'utf8'));
for (const p of catalog.packs) {
  if (!existsSync(join(ROOT, p.url))) errors.push(`catalog.json: нет пакета ${p.url}`);
}

const want = JSON.stringify(appFiles(), null, 1) + '\n';
const have = existsSync(join(ROOT, 'files.json')) ? readFileSync(join(ROOT, 'files.json'), 'utf8') : '';
if (want !== have) errors.push('files.json устарел: запусти node tools/files.mjs');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('ok');
