const parse = (v) => String(v).split('.').map(Number);

export function satisfies(v, range) {
  if (!range || range === '*') return true;
  const caret = range.startsWith('^');
  const r = parse(caret ? range.slice(1) : range);
  const x = parse(v);
  if (!caret) return x.join('.') === r.join('.');
  if (x[0] !== r[0]) return false;
  for (let i = 0; i < 3; i++) {
    if (x[i] > r[i]) return true;
    if (x[i] < r[i]) return false;
  }
  return true;
}
