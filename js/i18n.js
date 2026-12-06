// Language layer: English (default) and Bahasa Melayu (BM). The choice is remembered in this browser.
// t('English text', {values}) returns the Malay line when the page is in Malay, else the English. Missing lines stay English.
import { MS } from './ms.js';

const params = new URLSearchParams(location.search);
const asked = params.get('lang');
let saved = null;
try { saved = localStorage.getItem('tat-lang'); } catch (e) { /* private mode */ }
export const LANG = ((asked === 'ms' || asked === 'en') ? asked : saved) === 'ms' ? 'ms' : 'en';
try { if (asked === 'ms' || asked === 'en') localStorage.setItem('tat-lang', LANG); } catch (e) { /* ignore */ }
export const isMs = LANG === 'ms';
document.documentElement.lang = isMs ? 'ms' : 'en';

export function t(text, vars) {
  let out = isMs && Object.prototype.hasOwnProperty.call(MS, text) ? MS[text] : text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}

// data files: chat/kb.json becomes chat/kb.ms.json in Malay; if that file is missing the English one is used
export const dataUrl = (path) => (isMs ? path.replace(/\.json$/, '.ms.json') : path);
export async function loadJson(path, init) {
  if (isMs) {
    try { const r = await fetch(dataUrl(path), init); if (r.ok) return await r.json(); } catch (e) { /* fall back */ }
  }
  const r = await fetch(path, init);
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

// translate the text already in the page (nav, buttons, notes). Dynamic text uses t() where it is created.
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
export function translateDom(root = document.body) {
  if (!isMs) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue; const key = raw.trim().replace(/\s+/g, ' ');
    if (key && Object.prototype.hasOwnProperty.call(MS, key)) n.nodeValue = raw.replace(raw.trim(), MS[key]);
  }
  root.querySelectorAll('*').forEach((e) => {
    for (const a of ATTRS) { const v = e.getAttribute(a); if (v && Object.prototype.hasOwnProperty.call(MS, v)) e.setAttribute(a, MS[v]); }
  });
  const title = document.title; if (Object.prototype.hasOwnProperty.call(MS, title)) document.title = MS[title];
}

// the EN | BM switch in the top bar
function addSwitch() {
  const bar = document.querySelector('.top-actions');
  if (!bar || bar.querySelector('.lang')) return;
  const wrap = document.createElement('div');
  wrap.className = 'lang'; wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', t('Language'));
  const make = (code, label, name) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('lang', code); b.setAttribute('title', name); b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', String(LANG === code));
    b.addEventListener('click', () => {
      if (LANG === code) return;
      try { localStorage.setItem('tat-lang', code); } catch (e) { /* ignore */ }
      const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString();
    });
    return b;
  };
  wrap.append(make('en', 'EN', 'English'), make('ms', 'BM', 'Bahasa Melayu'));
  const login = bar.querySelector('#btn-login');
  bar.insertBefore(wrap, login || null);
}

function boot() { translateDom(); addSwitch(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
