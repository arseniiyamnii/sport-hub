let prefix = 'app.';
let appId = 'app';

export function initStore(id) {
  appId = id;
  prefix = `${id}.`;
}

export function scope(ns) {
  const p = `${prefix}${ns}.`;
  return {
    get(key, def) {
      const raw = localStorage.getItem(p + key);
      if (raw === null) return def;
      try { return JSON.parse(raw); } catch { return def; }
    },
    set(key, value) { localStorage.setItem(p + key, JSON.stringify(value)); },
    remove(key) { localStorage.removeItem(p + key); },
  };
}

export function exportAll() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(prefix)) data[k] = localStorage.getItem(k);
  }
  return { app: appId, exportedAt: new Date().toISOString(), data };
}

export function importAll(dump) {
  if (dump?.app !== appId) throw new Error(`файл от другого приложения: ${dump?.app}`);
  let n = 0;
  for (const [k, v] of Object.entries(dump.data || {})) {
    if (!k.startsWith(prefix)) continue;
    localStorage.setItem(k, v);
    n++;
  }
  return n;
}
