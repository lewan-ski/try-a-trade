// Shared by every page: the "For parents", "About" and "Log in" tabs (shown in a dialog). Text is added with textContent only.
import { t, loadJson } from './i18n.js';
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v);
  }
  (Array.isArray(kids) ? kids : [kids]).forEach((c) => c && n.append(c));
  return n;
}

function ensureDialog() {
  if ($('dlg')) return $('dlg');
  const dlg = el('dialog', { class: 'dlg', id: 'dlg', 'aria-labelledby': 'dlg-title' }, [
    el('div', { class: 'dlg-head' }, [el('h2', { id: 'dlg-title' }), el('button', { class: 'btn ghost', id: 'dlg-close', type: 'button', 'aria-label': t('Close'), text: t('Close') })]),
    el('div', { class: 'dlg-body', id: 'dlg-body' }),
  ]);
  document.body.append(dlg);
  $('dlg-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

function openTab(title, build) {
  const dlg = ensureDialog();
  $('dlg-title').textContent = title;
  const body = $('dlg-body');
  body.replaceChildren();
  build(body);
  if (!dlg.open) dlg.showModal();
  body.scrollTop = 0;
}

function sourceList(items) {
  const ol = el('ol');
  items.forEach((s) => ol.append(el('li', {}, el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.label }))));
  return ol;
}

let parents = null;
async function openParents() {
  try {
    if (!parents) parents = await loadJson('content/parents.json', { cache: 'no-cache' });
  } catch (e) {
    openTab(t('For parents'), (b) => b.append(el('p', { text: t('This page could not load. Please refresh and try again.') })));
    return;
  }
  openTab(parents.title, (b) => {
    b.append(el('p', { class: 'tab-lead', text: parents.lead }));
    for (const s of parents.sections) {
      const sec = el('section', { class: 'tab-section' }, [el('h3', { text: s.title })]);
      (s.paragraphs || []).forEach((x) => sec.append(el('p', { text: x })));
      if (s.bullets && s.bullets.length) sec.append(el('ul', {}, s.bullets.map((x) => el('li', { text: x }))));
      if (s.after) sec.append(el('p', { text: s.after }));
      b.append(sec);
    }
    b.append(el('details', { class: 'tab-sources' }, [el('summary', { text: t('Sources ({n})', { n: parents.sources.length }) }), sourceList(parents.sources), el('p', { class: 'note', text: parents.sourcesNote })]));
  });
}

function openAbout() {
  openTab(t('About'), (b) => {
    b.append(
      el('p', { class: 'tab-lead', text: t('Try-a-Trade lets young people see a skilled trade in 3D before choosing it. Each part and tool links to the official facts it comes from. It is a demo by Team Meow for the ATOX x TAMAPUSC Malaysia AI Hackathon 2026.') }),
      el('section', { class: 'tab-section' }, [
        el('h3', { text: t('How we use AI') }),
        el('ul', {}, [
          'The 3D models are AI-generated illustrations made with Hi3D. They are not engineering models and are not linked to any brand.',
          'Meow answers from notes we checked against official and news sources. Questions you type are sent to Google\'s Gemini service to write the answer, so please do not type personal details.',
          'Pay and demand figures are small examples, not promises. Check the official course page before you apply.',
          'No accounts and no tracking.',
        ].map((x) => el('li', { text: t(x) }))),
      ]),
    );
  });
}

function openLogin() {
  openTab(t('Log in'), (b) => {
    b.append(el('div', { class: 'soon-box' }, [el('strong', { text: t('Coming soon') }), el('span', { text: t('Accounts are not ready yet. For now you can use everything without logging in.') })]));
  });
}

// module scripts run after the page is parsed, so the buttons already exist
const btnParents = $('btn-parents'); if (btnParents) btnParents.addEventListener('click', openParents);
const btnAbout = $('btn-about'); if (btnAbout) btnAbout.addEventListener('click', openAbout);
const btnLogin = $('btn-login'); if (btnLogin) btnLogin.addEventListener('click', openLogin);
