import { version } from './version.js';
import { satisfies } from './semver.js';
import { initStore, scope, exportAll, importAll } from './store.js';
import * as ui from './ui.js';
import * as sound from './sound.js';
import { keepAwake } from './wakelock.js';
import { runSequence } from './timer.js';
import { getProfile, renderProfile } from './profile.js';
import * as body from './body.js';

const { h } = ui;

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

function resolveSpec(spec, base) {
  return spec.startsWith('@core/') ? spec : new URL(spec, base).href;
}

export async function boot(catalogUrl, root = document.getElementById('app')) {
  const catalogHref = new URL(catalogUrl, location.href);
  const catalog = await fetchJson(catalogHref);
  initStore(catalog.id);
  document.title = catalog.name;

  const app = { catalog, packs: [], problems: [], root, modules: new Map(), data: new Map(), routeId: 0, cleanup: null };

  for (const entry of catalog.packs) {
    const packUrl = new URL(entry.url, catalogHref);
    try {
      const pack = await fetchJson(packUrl);
      pack.url = packUrl.href;
      if (!satisfies(version, pack.core)) {
        app.problems.push(`${pack.name}: нужно ядро ${pack.core}, установлено ${version}`);
        continue;
      }
      app.packs.push(pack);
    } catch (e) {
      app.problems.push(`${entry.url}: ${e.message}`);
    }
  }

  window.addEventListener('hashchange', () => route(app));
  await route(app);
  return app;
}

function exercises(app) {
  return app.packs.flatMap((pack) => pack.exercises.map((ex) => ({ pack, ex })));
}

async function loadModule(app, pack, ex) {
  const spec = resolveSpec(ex.module, pack.url);
  if (!app.modules.has(spec)) app.modules.set(spec, import(spec));
  const mod = await app.modules.get(spec);
  if (ex.moduleVersion && !satisfies(mod.version, ex.moduleVersion)) {
    throw new Error(`модуль ${ex.module} ${mod.version}, пакету нужен ${ex.moduleVersion}`);
  }
  return mod;
}

async function loadData(app, pack, ex) {
  const out = {};
  for (const [name, path] of Object.entries(ex.data || {})) {
    const url = new URL(path, pack.url).href;
    if (!app.data.has(url)) app.data.set(url, fetchJson(url));
    out[name] = await app.data.get(url);
  }
  return out;
}

async function makeCtx(app, pack, ex, args) {
  const base = `#/x/${encodeURIComponent(pack.id)}/${encodeURIComponent(ex.id)}`;
  return {
    pack,
    exercise: ex,
    params: ex.params || {},
    data: await loadData(app, pack, ex),
    store: scope(`${pack.id}.${ex.id}`),
    args,
    ui,
    h,
    sound,
    keepAwake,
    runSequence,
    profile: getProfile(),
    body,
    editProfile() { sessionStorage.setItem('core.profile.back', location.hash); location.hash = '#/profile'; },
    go(path = '') {
      const to = path ? `${base}/${path}` : base;
      if (location.hash === to) route(app);
      else location.hash = to;
    },
    home() { location.hash = '#/'; },
  };
}

async function route(app) {
  const id = ++app.routeId;
  try { app.cleanup?.(); } catch {}
  app.cleanup = null;
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const screen = h('div', { class: 'screen' });
  app.root.replaceChildren(screen);
  window.scrollTo(0, 0);
  try {
    if (parts[0] === 'x' && parts.length >= 3) await openExercise(app, screen, id, parts[1], parts[2], parts.slice(3));
    else if (parts[0] === 'data') renderData(app, screen);
    else if (parts[0] === 'profile') renderProfileScreen(screen);
    else renderHome(app, screen, id);
  } catch (e) {
    if (id !== app.routeId) return;
    screen.replaceChildren(
      ui.topBar('Ошибка', { back: () => { location.hash = '#/'; } }),
      h('p', { class: 'problem' }, e.message),
    );
  }
}

async function openExercise(app, screen, id, packId, exId, args) {
  const pack = app.packs.find((p) => p.id === packId);
  const ex = pack?.exercises.find((e) => e.id === exId);
  if (!ex) {
    location.hash = '#/';
    return;
  }
  const mod = await loadModule(app, pack, ex);
  if (mod.needs?.includes('profile') && !getProfile()) {
    sessionStorage.setItem('core.profile.back', location.hash);
    location.replace('#/profile');
    return;
  }
  const ctx = await makeCtx(app, pack, ex, args);
  if (id !== app.routeId) return;
  const cleanup = mod.render(screen, ctx);
  if (typeof cleanup === 'function') app.cleanup = cleanup;
}

function renderHome(app, screen, id) {
  const list = h('ul', { class: 'cards' });
  screen.append(
    ui.topBar(app.catalog.name),
    h('div', null, app.problems.length ? h('div', { class: 'problem' }, app.problems.map((p) => h('div', null, p))) : null),
    list,
    h('footer', { class: 'foot' },
      h('span', { class: 'row' }, h('a', { href: '#/profile' }, 'Профиль'), h('a', { href: '#/data' }, 'Данные')),
      h('span', { class: 'muted' }, `ядро ${version}`),
    ),
  );
  for (const { pack, ex } of exercises(app)) {
    const sub = h('div', { class: 'card-sub' }, pack.name);
    const href = `#/x/${encodeURIComponent(pack.id)}/${encodeURIComponent(ex.id)}`;
    list.append(h('li', null,
      h('a', { class: 'card', href },
        h('span', { class: 'card-icon' }, ex.icon || '•'),
        h('span', { class: 'card-body' }, h('div', { class: 'card-title' }, ex.title), sub),
      ),
    ));
    fillSummary(app, pack, ex, sub, id);
  }
  if (!list.children.length) list.append(h('li', { class: 'muted' }, 'Пакетов пока нет'));
}

async function fillSummary(app, pack, ex, el, id) {
  try {
    const mod = await loadModule(app, pack, ex);
    if (!mod.summary) return;
    const text = mod.summary(await makeCtx(app, pack, ex, []));
    if (id === app.routeId && text) el.textContent = `${pack.name} · ${text}`;
  } catch (e) {
    if (id === app.routeId) {
      el.textContent = e.message;
      el.classList.add('problem-text');
    }
  }
}

function renderData(app, screen) {
  const status = h('p', { class: 'muted' });
  const file = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: async () => {
      const f = file.files[0];
      if (!f) return;
      try {
        const n = importAll(JSON.parse(await f.text()));
        status.textContent = `Импортировано записей: ${n}`;
      } catch (e) {
        status.textContent = `Ошибка: ${e.message}`;
      }
      file.value = '';
    },
  });
  screen.append(
    ui.topBar('Данные', { back: () => { location.hash = '#/'; } }),
    h('p', null, 'Весь прогресс хранится только на этом устройстве. Экспорт сохраняет его в файл, импорт загружает обратно.'),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn',
        onclick: () => {
          const blob = new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `${app.catalog.id}-${ui.localDate()}.json` });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        },
      }, 'Экспорт'),
      h('button', { class: 'btn btn-ghost', onclick: () => file.click() }, 'Импорт'),
    ),
    file,
    status,
  );
}

function renderProfileScreen(screen) {
  const back = () => {
    const to = sessionStorage.getItem('core.profile.back') || '#/';
    sessionStorage.removeItem('core.profile.back');
    location.hash = to;
  };
  renderProfile(screen, { onDone: back, onBack: back });
}
