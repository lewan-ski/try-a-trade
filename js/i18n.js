// Language layer: English (default), Bahasa Melayu (BM) and Simplified Chinese (中文). The choice is remembered in this browser.
// t('English text', {values}) returns the translated line when the page is not in English. Missing lines stay English.
import { MS } from './ms.js';
import { ZH } from './zh.js';

const LANGS = [
  { code: 'en', short: 'EN', tag: 'EN', name: 'English', html: 'en' },
  { code: 'ms', short: 'BM', tag: 'BM', name: 'Bahasa Melayu', html: 'ms' },
  { code: 'zh', short: '中文', tag: 'ZH', name: '中文', html: 'zh-Hans' },
];
const DICTS = { ms: MS, zh: ZH };

const params = new URLSearchParams(location.search);
const asked = params.get('lang');
let saved = null;
try { saved = localStorage.getItem('tat-lang'); } catch (e) { /* private mode */ }
const valid = (c) => LANGS.some((l) => l.code === c);
export const LANG = valid(asked) ? asked : valid(saved) ? saved : 'en';
try { if (valid(asked)) localStorage.setItem('tat-lang', LANG); } catch (e) { /* ignore */ }
export const isMs = LANG === 'ms';
export const isZh = LANG === 'zh';
const DICT = DICTS[LANG] || null;
document.documentElement.lang = LANGS.find((l) => l.code === LANG).html;

const has = (text) => DICT && Object.prototype.hasOwnProperty.call(DICT, text);
export function t(text, vars) {
  let out = has(text) ? DICT[text] : text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}

// data files: chat/kb.json becomes chat/kb.ms.json or chat/kb.zh.json; if that file is missing the English one is used
export const dataUrl = (path) => (LANG === 'en' ? path : path.replace(/\.json$/, '.' + LANG + '.json'));
export async function loadJson(path, init) {
  if (LANG !== 'en') {
    try { const r = await fetch(dataUrl(path), init); if (r.ok) return await r.json(); } catch (e) { /* fall back */ }
  }
  const r = await fetch(path, init);
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

// translate the text already in the page (nav, buttons, notes). Dynamic text uses t() where it is created.
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
export function translateDom(root = document.body) {
  if (!DICT) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue; const key = raw.trim().replace(/\s+/g, ' ');
    if (key && has(key)) n.nodeValue = raw.replace(raw.trim(), DICT[key]);
  }
  root.querySelectorAll('*').forEach((e) => {
    for (const a of ATTRS) { const v = e.getAttribute(a); if (v && has(v)) e.setAttribute(a, DICT[v]); }
  });
  if (has(document.title)) document.title = DICT[document.title];
}

// the language dropdown in the top bar
function addDropdown() {
  const bar = document.querySelector('.top-actions');
  if (!bar || bar.querySelector('.lang-dd')) return;
  const cur = LANGS.find((l) => l.code === LANG);
  const mk = (tag, cls, attrs = {}, text) => { const n = document.createElement(tag); if (cls) n.className = cls; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text) n.textContent = text; return n; };
  const btn = mk('button', 'dd-btn', { type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': t('Language') + ': ' + cur.name });
  btn.append(mk('span', 'dd-label', {}, cur.short), mk('span', 'dd-caret', { 'aria-hidden': 'true' }));
  const list = mk('ul', 'dd-list', { role: 'listbox', tabindex: '-1', 'aria-label': t('Language') });
  const items = LANGS.map((l) => {
    const li = mk('li', 'dd-item', { role: 'option', id: 'lang-' + l.code, 'aria-selected': String(l.code === LANG), lang: l.html });
    li.append(mk('span', '', {}, l.name), mk('span', 'dd-code', {}, l.tag));
    li.addEventListener('click', () => {
      if (l.code === LANG) { close(true); return; }
      try { localStorage.setItem('tat-lang', l.code); } catch (e) { /* ignore */ }
      const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString();
    });
    list.append(li);
    return li;
  });
  const dd = mk('div', 'dd lang-dd');
  dd.append(btn, list);
  const login = bar.querySelector('#btn-login');
  bar.insertBefore(dd, login || null);
  let idx = Math.max(0, LANGS.findIndex((l) => l.code === LANG));
  const mark = (i) => { idx = i; items.forEach((li, k) => li.classList.toggle('is-active', k === i)); list.setAttribute('aria-activedescendant', items[i].id); };
  const isOpen = () => dd.classList.contains('open');
  const open = () => { dd.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); mark(idx); list.focus({ preventScroll: true }); };
  function close(refocus) { dd.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); }
  btn.addEventListener('click', () => (isOpen() ? close(true) : open()));
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); mark((idx + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mark((idx - 1 + items.length) % items.length); }
    else if (e.key === 'Home') { e.preventDefault(); mark(0); }
    else if (e.key === 'End') { e.preventDefault(); mark(items.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); items[idx].click(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { close(e.key === 'Escape'); }
  });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !dd.contains(e.target)) close(false); });
}

function boot() { translateDom(); addDropdown(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
