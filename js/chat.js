// Meow, the Try-a-Trade career helper.
// Two looks, one brain: on the home page Meow is the whole screen (first screen, then a full chat view); on the 3D pages Meow is a
// floating "Ask Meow" panel. Tracks, descriptions and short answers all come from chat/kb.json (checked text, no AI call).
// Only free questions about the jobs go to /api/chat. Everything is added with textContent, never innerHTML.
import { t as tr, loadJson, LANG } from './i18n.js';
const PAGE = document.body.classList.contains('home-page');
const TRADE_ID = (new URLSearchParams(location.search).get('trade')) || 'ev-technician';
const API_CAP = 20;                          // AI questions per page load
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v);
  }
  (Array.isArray(kids) ? kids : [kids]).forEach((c) => c && n.append(c));
  return n;
}
const SVG = 'http://www.w3.org/2000/svg';
function icon(d, filled, size) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size || 18)); s.setAttribute('height', String(size || 18)); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', d);
  if (filled) p.setAttribute('fill', 'currentColor'); else { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); }
  s.append(p);
  return s;
}
const ICON_SEND = 'M12 19V5M5 12l7-7 7 7';
const ICON_X = 'M6 6l12 12M18 6L6 18';
const ICON_PLUS = 'M12 5v14M5 12h14';
const ICON_ARROW = 'M5 12h14M13 6l6 6-6 6';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------------------------------------------------ state */
let kb = null;
const els = { log: null, input: null, form: null, newBtn: null };
const S = { flow: 'idle', focus: null, answers: {}, bonus: {}, why: {}, gen: null, apiCount: 0, history: [], done: new Set(), pending: null };
let chain = Promise.resolve();                // bot messages are shown one after another
const run = (fn) => { chain = chain.then(fn).catch((e) => console.error(e)); return chain; };

async function loadKb() {
  if (kb) return kb;
  kb = await loadJson('chat/kb.json', { cache: 'no-cache' });
  return kb;
}
const trades = () => Object.values(kb.trades);
const tradeUrl = (id) => 'trade.html?trade=' + encodeURIComponent(id);

/* ------------------------------------------------------------- the words */
function norm(s) { return String(s).toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim(); }
function stem(w) { return w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w; }
const words = (s) => norm(s).split(' ').filter(Boolean).map(stem);

const RESTART = /\b(start over|restart|reset|begin again|new chat|from the start|from scratch|mula semula|mulakan semula|set semula|dari awal)\b/;
const CHANGE = /\b(actually|changed my mind|change my mind|something else|instead|on second thought|never mind|nevermind|scratch that|tukar|tukar fikiran|ubah fikiran|sebenarnya|lupakan|sebaliknya)\b/;
const UNSURE = /\b(not sure|unsure|don'?t know|dont know|no idea|anything|whatever|help me (choose|decide|pick|find)|confused|undecided|can'?t decide|cant decide|tak pasti|tidak pasti|belum pasti|keliru|entah|tak tahu|tidak tahu|bantu saya (memilih|pilih|memutuskan|putuskan)|apa-apa|mana-mana)\b/;
const OTHER_OPTIONS = /\b(other|another|more|different|else|alternative)\b.{0,25}\b(options?|jobs?|careers?|paths?|trades?|roles?|choices?|fields?|work|things?)\b|\bwhat else\b|\b(show|list|see) (me )?(all |the )?(options|paths|jobs|careers|trades)\b|\bany(thing)? else\b|\b(pilihan|kerja|pekerjaan|kerjaya|laluan|bidang) (yang )?lain\b|\bapa lagi\b|\bada lagi\b|\bapa (pilihan|kerja|pekerjaan|kerjaya|laluan) lagi\b/;
const ALL_PATHS = /\b(jobs?|careers?|paths?|trades?|roles?|options?|courses?)\b.{0,25}\b(you|u|meow|this (site|app|website))\b.{0,12}\b(have|offer|cover|got|provide|teach)\b|\bwhat (jobs?|careers?|paths?|trades?|roles?|options?)\b|\b(tell|show|explain|list)( me)?( about| all)?( the| your| all)? ?(jobs?|careers?|paths?|trades?|options)\b|\bwhat do you (offer|cover)\b|\b(kerja|pekerjaan|kerjaya|laluan|bidang|pilihan) (apa|yang) .{0,20}(ada|tawar|sediakan)\b|\bapa (kerja|pekerjaan|kerjaya|laluan|bidang|pilihan)\b|\b(ceritakan|terangkan|senaraikan) (tentang |semua )?(kerja|pekerjaan|kerjaya|laluan|bidang)\b|\btunjuk(kan)? (laluan|kerja|pekerjaan|pilihan)\b|\bapa yang (anda|awak|kamu) tawar\b/;
const GREET = /^(hi|hello|hey|hai|helo|salam|assalamualaikum|yo|hiya|selamat (pagi|petang|tengah hari|malam)|good (morning|afternoon|evening))\b[\s!.,?]*$/;
const YES = /^(yes|yeah|yep|yup|sure|ok|okay|please|let'?s go|go ahead|show me|sounds good|ya|ye|boleh|ok boleh|baiklah|baik|okey|jom|mahu|nak|tunjukkan|teruskan)\b/;
const NO = /^(no|nope|nah|not now|no thanks|no thank you|tak|tidak|taknak|tak nak|tak apa|tidak mengapa|bukan sekarang|tidak perlu)\b/;
const QUESTION = /\?|^(what|how|why|when|where|who|which|can|could|is|are|do|does|will|should|tell me|explain|berapa|apa|apakah|bagaimana|macam mana|kenapa|mengapa|siapa|bila|di mana|mana|adakah|bolehkah|boleh|ceritakan|terangkan|jelaskan)\b|\b(salary|pay|paid|earn|income|course|train|training|study|years|demand|future|career|job|jobs|gaji|upah|pendapatan|kursus|latihan|belajar|tahun|permintaan|masa depan|kerjaya|pekerjaan)\b/;
const INTEREST_PHRASE = /(?:\bi (?:really |just )?(?:like|love|enjoy|prefer)|\bi (?:want|wanna|would like|'d like) to (?:be|become|learn|study|do|work (?:as|in|with))|\bi am (?:interested in|into)|\bi'?m (?:interested in|into)|\binterested in|\bsaya (?:sangat |amat )?(?:suka|minat|gemar|berminat dengan|berminat dalam|berminat|mahu jadi|mahu menjadi|nak jadi|ingin jadi|ingin menjadi)|\bsuka|\bminat)\s+(.+)/;

// interests we do not offer yet: [pattern, name used in the reply]
const NOT_OFFERED = [
  [/\b(coding|coder|programming|programmer|software|app development|web ?dev\w*|website|games? dev\w*|game design|cyber ?security|data scien\w+|artificial intelligence|machine learning|pengaturcara|pengaturcaraan|pembangun (web|aplikasi)|keselamatan siber|sains data|kecerdasan buatan|perisian|laman web)\b/, 'coding and software'],
  [/\b(doctors?|nurses?|nursing|medicine|medical|dentist|pharmac\w+|surgeon|healthcare|doktor|jururawat|kejururawatan|perubatan|pakar bedah|farmasi|doktor gigi)\b/, 'medicine and healthcare'],
  [/\b(teacher|teaching|lecturer|tutor|guru|pensyarah|mengajar|pendidik)\b/, 'teaching'],
  [/\b(lawyer|law|legal|peguam|undang-undang|guaman)\b/, 'law'],
  [/\b(chef|cooking|cook|baker|baking|culinary|barista|tukang masak|memasak|masak|pembuat roti|kuliner)\b/, 'cooking and food'],
  [/\b(business|entrepreneur\w*|marketing|accountant|accounting|finance|banking|sales|perniagaan|usahawan|pemasaran|akauntan|perakaunan|kewangan|perbankan|jualan)\b/, 'business and finance'],
  [/\b(music|singer|singing|dancer|dancing|actor|acting|film|photograph\w*|fashion|makeup|graphic design|interior design|animation|drawing|painting|muzik|penyanyi|menyanyi|penari|menari|pelakon|lakonan|filem|jurugambar|fesyen|solekan|animasi|melukis|lukisan)\b/, 'the arts and creative media'],
  [/\b(football|footballer|athlete|sports?|gym|bola sepak|atlet|sukan|gim)\b/, 'sports'],
  [/\b(pilot|flight|cabin crew|driver|driving|truck|juruterbang|penerbangan|pemandu|memandu|lori|krew kabin)\b/, 'transport and aviation'],
  [/\b(police|army|soldier|firefighter|military|polis|tentera|askar|bomba|ketenteraan)\b/, 'public service and uniformed work'],
  [/\b(farmer|farming|agriculture|plantation|fishing|petani|pertanian|ladang|nelayan|perikanan)\b/, 'farming'],
  [/\b(scientist|research|biology|chemistry|physics|saintis|penyelidikan|biologi|kimia|fizik)\b/, 'science and research'],
  [/\b(journalist|youtuber|streamer|influencer|content creator|wartawan|pempengaruh|pencipta kandungan)\b/, 'media and content creation'],
  [/\b(electrician|plumber|plumbing|welder|welding|bricklayer|mason|painter|tiler|juru elektrik|tukang paip|paip|tukang las|kimpalan|tukang batu|tukang cat|tukang jubin)\b/, 'other building trades'],
];

// strong signals for each track on top of the keyword lists in the knowledge base
const TRACK_HINTS = {
  'ev-technician': /\b(ev|evs|electric|hybrid|tesla|byd|proton|perodua|charging|kereta elektrik|kenderaan elektrik|bateri|pengecasan|hibrid|juruteknik ev)\b/,
  'cnc-operator': /\b(cnc|machinist|machining|lathe|milling|metal ?work\w*|pemesinan|operator cnc|mesin|logam|gelendong)\b/,
  'carpenter-bench': /\b(carpent\w*|wood\w*|timber|furniture|joiner\w*|cabinet\w*|tukang kayu|kayu|pertukangan|perabot|ketam|pahat|gergaji|bumbung)\b/,
};

function trackScores(text) {
  const t = norm(text), toks = new Set(words(text));
  const out = {};
  for (const tr of trades()) {
    let s = 0;
    for (const k of words(tr.keywords || '')) if (toks.has(k)) s += 1;
    if (TRACK_HINTS[tr.id] && TRACK_HINTS[tr.id].test(t)) s += 3;
    out[tr.id] = s;
  }
  return out;
}

/* --------------------------------------------------------------- the UI */
function clock() { return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function scrollDown() { els.log.scrollTop = els.log.scrollHeight; }
function clearChips() { const old = $('chat-chips'); if (old) old.remove(); }

function showTop(node) { // long answers: show their first line, not their last
  const log = els.log; const chips = $('chat-chips');
  const used = node.offsetHeight + (chips ? chips.offsetHeight : 0) + 24;
  if (used > log.clientHeight) log.scrollTop = Math.max(0, node.offsetTop - 12); else scrollDown();
}

function say(who, text, sources, extraClass) {
  clearChips();
  const b = el('div', { class: 'chat-msg ' + who + (PAGE && who === 'bot' ? ' has-avatar' : '') + (extraClass ? ' ' + extraClass : '') });
  if (text) b.append(el('p', { text: tr(text) }));
  if (sources && sources.length) {
    const ul = el('ul', { class: 'chat-sources' });
    sources.forEach((s) => ul.append(el('li', {}, el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.label }))));
    b.append(el('details', { class: 'chat-src' }, [el('summary', { text: sources.length === 1 ? tr('Source') : tr('Sources ({n})', { n: sources.length }) }), ul]));
  }
  els.log.append(b);
  scrollDown();
  return b;
}

function typing() {
  clearChips();
  const b = el('div', { class: 'chat-msg bot wait' + (PAGE ? ' has-avatar' : ''), role: 'status', 'aria-label': tr('Meow is typing') }, [el('span', { class: 'chat-dots', 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')])]);
  els.log.append(b);
  scrollDown();
  return b;
}

// Meow speaks: typing dots first, then the message. `build(bubble)` can add buttons or cards inside it.
function bot(text, opts = {}) {
  return run(async () => {
    const t = typing();
    await sleep(reduced ? 0 : Math.min(1000, 360 + (text || '').length * 6));
    t.remove();
    const b = say('bot', text, opts.sources, opts.cards ? 'cards' : '');
    if (opts.build) opts.build(b);
    if (opts.show !== false) showTop(b);
  });
}

function chips(items) {
  return run(async () => {
    clearChips();
    const list = items.slice(0, 4);
    if (!list.length) return;
    const box = el('div', { class: 'chat-chips', id: 'chat-chips' });
    list.forEach(({ label, run: go, primary }) => {
      const b = el('button', { class: 'chat-chip' + (primary ? ' primary' : ''), type: 'button', text: tr(label) });
      b.addEventListener('click', () => { if (els.busy) return; go(); if (window.matchMedia('(pointer: fine)').matches && els.input) els.input.focus({ preventScroll: true }); });
      box.append(b);
    });
    els.log.append(box);
    const last = [...els.log.querySelectorAll('.chat-msg')].pop();
    if (last) showTop(last); else scrollDown();
  });
}

function link(href, label, disabled) {
  const a = el(disabled ? 'span' : 'a', { class: 'meow-btn' + (disabled ? ' off' : ''), text: tr(label) });
  if (!disabled) a.setAttribute('href', href);
  a.append(icon(ICON_ARROW, false, 16));
  return a;
}

/* ------------------------------------------------------- the conversation */
const OPENING = () => tr('Welcome! What kind of work are you curious about? We have three main paths: {list} and {last}.', { list: trades().map((x) => x.label).slice(0, -1).join(', '), last: trades().slice(-1)[0].label });
const trackChips = () => trades().map((t) => ({ label: t.label, run: () => pickTrack(t.id, t.label) })).concat([{ label: 'I\'m not sure', run: () => userSays('I\'m not sure') }]);

// typed text: the visitor's bubble joins the same queue, so it never lands above a message Meow is still typing
function userSays(text) { run(() => { say('user', text); }); route(text); }

function opening() {
  S.flow = 'idle'; S.focus = null;
  bot(OPENING());
  chips(trackChips());
}

function restart() {
  S.flow = 'idle'; S.focus = null; S.answers = {}; S.bonus = {}; S.why = {}; S.gen = null; S.history = []; S.done = new Set(); S.pending = null;
  els.log.replaceChildren(el('div', { class: 'chat-time', text: tr('Today, ') + clock() }));
  chain = Promise.resolve();
  opening();
}

function pickTrack(id, label) { say('user', label); trackFound(id); }

// path A: the visitor named something we offer
function trackFound(id, changed) {
  const t = kb.trades[id];
  S.focus = id; S.flow = 'afterA';
  if (typeof setContext === 'function') setContext();
  const here = PAGE ? false : id === TRADE_ID;
  bot((changed ? tr("No problem, let's switch. ") : '') + tr('Great choice! {label} is about {line}. People in it {work}. Want to see it in action?', { label: t.label, line: t.line, work: t.work }), {
    build: (b) => b.append(link(tradeUrl(id), here ? 'You are viewing this now' : 'Explore and try it', here)),
  });
  chips(followChips());
}

// path C: something we do not offer
function notOffered(what) {
  S.flow = 'confirmC';
  bot(tr("Sorry, we don't cover {what} yet. It's something we plan to add. Meanwhile, would you like to look at our three paths?", { what: tr(what) }));
  chips([{ label: 'Show me the three paths', primary: true, run: () => { say('user', 'Show me the three paths'); showPaths(); } }, { label: 'No thanks', run: () => { say('user', 'No thanks'); declinePaths(); } }]);
}
function showPaths() {
  S.flow = 'idle';
  bot('Here are our three paths. Tap one to try it.', { cards: true, build: (b) => b.append(cardList(trades().map((t) => ({ id: t.id, rank: '', reason: tr('It is about {line}.', { line: t.line }) })))) });
  chips([{ label: 'I\'m not sure', run: () => userSays('I\'m not sure') }]);
}
function declinePaths() {
  S.flow = 'idle';
  bot('No problem. Tell me another interest, or ask me anything about EV technicians, CNC operators or carpenters.');
  chips(trackChips());
}

// path B: the visitor is unsure, three short questions
const QUESTIONS = [
  { key: 'q1', text: 'Which sounds more fun: building things, solving puzzles, or designing how things look and feel?',
    options: [['building', 'Building things'], ['puzzles', 'Solving puzzles'], ['design', 'Designing how things look and feel']],
    match: { building: /\b(build\w*|make|making|craft\w*|hands?|fix\w*|construct\w*|assembl\w*|tools?|bina|membina|buat|membuat|tangan|baiki|membaiki|pasang|memasang|alat|kraf)\b/, puzzles: /\b(puzzle\w*|solv\w*|logic|think\w*|figure|debug\w*|problem\w*|teka\w*|teka-teki|selesai|menyelesaikan|logik|fikir|berfikir|masalah)\b/, design: /\b(design\w*|look\w*|feel\w*|visual\w*|style|art\w*|reka\w*|rupa|rasa|gaya|seni)\b/ } },
  { key: 'q2', text: 'What do you enjoy most: numbers, people, or creativity?',
    options: [['numbers', 'Numbers'], ['people', 'People'], ['creativity', 'Creativity']],
    match: { numbers: /\b(numbers?|math\w*|count\w*|data|calculat\w*|angka|measur\w*|nombor|matematik|mengira|kira|ukur|mengukur)\b/, people: /\b(people|person|talk\w*|help\w*|social|team\w*|customers?|friends?|orang|manusia|bantu|membantu|berbual|kawan|pasukan|pelanggan)\b/, creativity: /\b(creativ\w*|imagin\w*|ideas?|art\w*|kreatif|kreativiti|idea|imaginasi|reka|mereka|design\w*)\b/ } },
  { key: 'q3', text: 'Would you rather make something new or protect and improve what exists?',
    options: [['new', 'Make something new'], ['protect', 'Protect and improve what exists']],
    match: { new: /\b(new|create\w*|invent\w*|make|making|baru|baharu|cipta|mencipta|buat|membuat|bina|membina|build\w*)\b/, protect: /\b(protect\w*|improv\w*|maintain\w*|maintenance|repair\w*|fix\w*|keep|existing|jaga|menjaga|baiki|membaiki|memperbaik|penyelenggaraan|sedia ada|lindung|kekalkan)\b/ } },
];
const WEIGHTS = {
  q1: { building: { 'carpenter-bench': 2, 'cnc-operator': 1, 'ev-technician': 1 }, puzzles: { 'ev-technician': 2, 'cnc-operator': 2 }, design: { 'carpenter-bench': 2, 'cnc-operator': 1 } },
  q2: { numbers: { 'cnc-operator': 2, 'ev-technician': 1 }, people: { 'ev-technician': 2, 'carpenter-bench': 1 }, creativity: { 'carpenter-bench': 2, 'cnc-operator': 1 } },
  q3: { new: { 'carpenter-bench': 2, 'cnc-operator': 1 }, protect: { 'ev-technician': 2, 'cnc-operator': 1 } },
};
const REASONS = {
  'ev-technician': { 'q1:puzzles': 'you like solving puzzles, and tracing a fault in an electric car is exactly that', 'q3:protect': 'you like protecting and improving what already exists, which is what repair and maintenance are', 'q2:people': 'you enjoy people, and EV workshops also need service advisors who talk with customers' },
  'cnc-operator': { 'q1:puzzles': 'you like puzzles, and CNC work is about getting exact sizes right', 'q2:numbers': 'you like numbers, and CNC work means reading drawings and exact measurements' },
  'carpenter-bench': { 'q1:building': 'you like building things with your hands', 'q1:design': 'you care how things look and feel, and carpenters fit and finish what they build', 'q2:creativity': 'you like creativity, and the carpentry course page lists decoration and furniture making', 'q3:new': 'you like making something new, such as doors, windows and staircases' },
};

// general interests (hobbies and strengths): a warm reply, one tailored follow-up, then the shared question and the ranked paths
const EV = 'ev-technician', CNC = 'cnc-operator', CARP = 'carpenter-bench';
const GENERAL = [
  { rx: /\b(puzzles?|riddles?|sudoku|chess|logic|brain ?teasers?|problem.?solving|solving problems|teka-?teki|logik|catur|menyelesaikan masalah|selesaikan masalah)\b/, intro: 'Puzzles are a great clue! Solving them is a big part of fixing electric cars, setting up machines and planning wood joints.',
    q: 'Which kind of puzzle do you enjoy most?', opts: [
      ['Finding out why something stopped working', /\b(why|stopp\w*|broke\w*|fault|fix\w*|mystery|detective|find\w*|mengapa|kenapa|berhenti|rosak|kerosakan|baiki|membaiki|cari tahu|mencari)\b/, { [EV]: 3, [CNC]: 1 }, EV, 'you like finding out why something stopped working, which is everyday work for an EV technician'],
      ['Getting exact sizes and angles right', /\b(exact|size\w*|angle\w*|measure\w*|precis\w*|numbers?|tepat|saiz|sudut|ukur|mengukur|ukuran|nombor)\b/, { [CNC]: 3 }, CNC, 'you like getting things exactly right, which is what CNC work is about'],
      ['Fitting pieces together to build something', /\b(fit\w*|pieces?|build\w*|assembl\w*|jigsaw|lego|put together|padan|memadankan|kepingan|bina|membina|pasang|memasang)\b/, { [CARP]: 3, [CNC]: 1 }, CARP, 'you like fitting pieces together, which is what joints and frames are'] ] },
  { rx: /\b(maths?|mathematics|numbers?|calculat\w*|geometry|algebra|statistics|matematik|nombor|angka|mengira|geometri|algebra|statistik)\b/, intro: 'Good with numbers? Measuring and calculating matter in all three paths.',
    q: 'Where would you like to use numbers?', opts: [
      ['Reading meters and test results on a vehicle', /\b(meters?|test\w*|results?|vehicles?|cars?|read\w*|meter|ujian|keputusan|kenderaan|kereta|membaca)\b/, { [EV]: 3 }, EV, 'you like using numbers to read what a vehicle is telling you'],
      ['Programming exact cuts and measurements', /\b(program\w*|cuts?|exact|measure\w*|machine\w*|memprogram|potong|potongan|tepat|ukuran|mesin)\b/, { [CNC]: 3 }, CNC, 'you like using numbers for exact cuts and measurements'],
      ['Measuring and cutting materials to fit', /\b(materials?|wood|timber|fit\w*|measuring|bahan|kayu|muat|mengukur|memotong)\b/, { [CARP]: 3 }, CARP, 'you like using numbers to measure and cut materials to fit'] ] },
  { rx: /\b(gadgets?|electronics?|robots?|robotics|tech|technology|computers?|gaming|video games?|games?|drones?|circuits?|alat canggih|elektronik|robot|teknologi|komputer|permainan|dron|litar)\b/, intro: 'Technology fans often enjoy EV work and CNC machines, where computers and mechanics meet.',
    q: 'What sounds more exciting?', opts: [
      ['Electric vehicles and batteries', /\b(electric|vehicles?|cars?|batter\w+|ev|elektrik|kenderaan|kereta|bateri)\b/, { [EV]: 3 }, EV, 'you are curious about electric vehicles and batteries'],
      ['Machines that run on programmed instructions', /\b(machines?|program\w*|instructions?|cnc|robots?|mesin|arahan|robot)\b/, { [CNC]: 3 }, CNC, 'you like machines that follow programmed instructions'],
      ['Making things by hand, no screens needed', /\b(hands?|making|wood|build\w*|screens?|tangan|membuat|kayu|membina|skrin)\b/, { [CARP]: 3 }, CARP, 'you like making things by hand'] ] },
  { rx: /\b(lego|diy|crafting|making things|building things|tinker\w*|hands-?on|fixing things|membuat sesuatu|membina sesuatu|membaiki sesuatu|kraf|amali|tukang)\b/, intro: 'Love making and fixing things? That is a great sign for hands-on work.',
    q: 'What do you most like making or fixing?', opts: [
      ['Things with motors and wiring', /\b(motors?|wir\w+|electric\w*|engines?|bikes?|motor|pendawaian|elektrik|enjin|basikal)\b/, { [EV]: 3 }, EV, 'you like fixing things with motors and wiring'],
      ['Metal parts, exact and shiny', /\b(metal|parts?|exact|shiny|steel|logam|bahagian|tepat|berkilat|keluli)\b/, { [CNC]: 3 }, CNC, 'you like making exact metal parts'],
      ['Things made of wood', /\b(wood\w*|timber|furniture|tables?|chairs?|kayu|perabot|meja|kerusi)\b/, { [CARP]: 3 }, CARP, 'you like making things from wood'] ] },
  { rx: /\b(people|helping|help others|team ?work|teamwork|friends|social|customers?|orang|membantu|bantu|kerja berpasukan|pasukan|kawan|pelanggan|bergaul)\b/, intro: 'People skills matter in all three paths, because workshops work in teams and talk with customers.',
    q: 'How would you like to help people?', opts: [
      ['Get their vehicle safe and running', /\b(vehicles?|cars?|safe|running|drive\w*|kenderaan|kereta|selamat|berjalan|memandu)\b/, { [EV]: 3 }, EV, 'you like helping people, and EV workshops also need service advisors who talk with customers'],
      ['Make precise parts others rely on', /\b(parts?|precis\w*|rely|machines?|bahagian|tepat|bergantung|mesin)\b/, { [CNC]: 3 }, CNC, 'you like making parts other people rely on'],
      ['Build things they will live in or use', /\b(build\w*|homes?|houses?|doors?|furniture|live|bina|membina|rumah|pintu|perabot|diami|tinggal)\b/, { [CARP]: 3 }, CARP, 'you like building things people live in and use'] ] },
  { rx: /\b(outdoors?|nature|active|moving around|physical|exercise|hiking|camping|not sitting|luar|alam semula jadi|aktif|bergerak|fizikal|senaman|mendaki|berkhemah)\b/, intro: 'If you like being active, these are not desk jobs. You are on your feet and using your hands.',
    q: 'Which place do you picture working in?', opts: [
      ['A workshop full of cars', /\b(cars?|vehicles?|garage|workshop|kereta|kenderaan|garaj|bengkel)\b/, { [EV]: 3 }, EV, 'you picture yourself in a busy vehicle workshop'],
      ['A factory floor with machines', /\b(factory|machines?|floor|plant|kilang|mesin|lantai)\b/, { [CNC]: 3 }, CNC, 'you picture yourself on a factory floor with machines'],
      ['Building sites and wood workshops', /\b(building|sites?|wood\w*|outdoor\w*|pembinaan|tapak|kayu|luar)\b/, { [CARP]: 3 }, CARP, 'you like being active on building sites and in wood workshops'] ] },
  { rx: /\b(creative|creativity|artistic|imagin\w+|inventing|inventor|kreatif|kreativiti|artistik|imaginasi|mencipta|pencipta)\b/, intro: 'Creative people do well in trades, because every job needs a clever way to get it done.',
    q: 'Where would you use your creativity?', opts: [
      ['Finding clever fixes for vehicle problems', /\b(fix\w*|problems?|vehicles?|cars?|clever|baiki|membaiki|masalah|kenderaan|kereta|bijak)\b/, { [EV]: 3 }, EV, 'you like finding clever fixes for tricky problems'],
      ['Planning how to machine a tricky part', /\b(plan\w*|machine\w*|part|tricky|rancang|merancang|mesin|memesin|bahagian|rumit)\b/, { [CNC]: 3 }, CNC, 'you like planning how to make a tricky part'],
      ['Designing and finishing things in wood', /\b(design\w*|finish\w*|wood\w*|furniture|decorat\w*|reka|mereka|kayu|perabot|hias|hiasan|menyiapkan)\b/, { [CARP]: 3 }, CARP, 'you like creativity, and the carpentry course page lists decoration and furniture making'] ] },
];
function generalFound(g) {
  S.flow = 'gen'; S.gen = g; S.answers = {}; S.bonus = {}; S.why = {};
  bot(g.intro);
  bot(g.q);
  chips(g.opts.map((o, i) => ({ label: o[0], run: () => answerGen(i, o[0]) })));
}
function answerGen(i, label) {
  const o = S.gen.opts[i];
  say('user', label);
  for (const [id, n] of Object.entries(o[2])) S.bonus[id] = (S.bonus[id] || 0) + n;
  S.why[o[3]] = [o[4]];
  S.gen = null; S.flow = 'q3';
  bot('Thanks! One last question to sharpen the match.');
  askQ(2);
}
function unknownInterest(what) {
  S.answers = {}; S.bonus = {}; S.why = {};
  bot(tr('{what} sounds like a fun interest! I may not have a path built around it, but a few quick questions can show which of our paths could suit you.', { what: cap(what) }));
  askQ(0);
}

function startB() {
  S.flow = 'q1'; S.answers = {}; S.bonus = {}; S.why = {};
  bot('No problem, we can work it out together. I will ask three quick questions, one at a time. Tap an answer or type your own.');
  askQ(0);
}
function askQ(i) {
  const q = QUESTIONS[i];
  S.flow = q.key;
  bot(q.text);
  chips(q.options.map(([k, label]) => ({ label, run: () => answerQ(i, k, label) })));
}
function answerQ(i, key, label) {
  say('user', label);
  S.answers[QUESTIONS[i].key] = key;
  if (i + 1 < QUESTIONS.length) askQ(i + 1); else finishB();
}
function mapAnswer(i, text) {
  const t = norm(text), q = QUESTIONS[i];
  const hits = q.options.filter(([k]) => q.match[k].test(t));
  return hits.length === 1 ? hits[0] : null;
}
function finishB() {
  S.flow = 'idle';
  const score = { 'ev-technician': 0, 'cnc-operator': 0, 'carpenter-bench': 0, ...Object.fromEntries(Object.entries(S.bonus || {})) };
  const why = { 'ev-technician': [...((S.why || {})['ev-technician'] || [])], 'cnc-operator': [...((S.why || {})['cnc-operator'] || [])], 'carpenter-bench': [...((S.why || {})['carpenter-bench'] || [])] };
  for (const k of Object.keys(score)) score[k] = (score[k] || 0) + 0;
  for (const [qk, ans] of Object.entries(S.answers)) {
    const w = (WEIGHTS[qk] || {})[ans] || {};
    for (const [id, n] of Object.entries(w)) {
      score[id] += n;
      const r = (REASONS[id] || {})[qk + ':' + ans];
      if (r && n >= 2 && why[id].length < 2) why[id].push(r);
    }
  }
  const order = ['ev-technician', 'cnc-operator', 'carpenter-bench'].sort((a, b) => score[b] - score[a]);
  const RANK = ['Best match', 'Next best', 'Also an option'];
  const items = order.map((id, i) => {
    const t = kb.trades[id];
    const w = why[id];
    const reason = w.length ? tr('Because {a}.', { a: tr(w[0]) }) + (w[1] ? tr(' Also, {b}.', { b: tr(w[1]) }) : '') : tr('{label} is about {line}.', { label: t.label, line: t.line });
    return { id, rank: RANK[i], reason };
  });
  S.focus = order[0];
  bot('Thanks! Here are our three paths, with the most relevant one first. These suggestions are a starting point, not a test result.', { cards: true, build: (b) => b.append(cardList(items)) });
  chips([{ label: 'Start over', run: () => { say('user', 'Start over'); restart(); } }]);
}

function cardList(items) {
  const wrap = el('div', { class: 'meow-cards' });
  items.forEach(({ id, rank, reason }) => {
    const t = kb.trades[id];
    wrap.append(el('article', { class: 'meow-card', 'data-track': id }, [
      el('div', { class: 'meow-card-top' }, [el('strong', { text: t.label }), rank ? el('span', { class: 'meow-rank', text: tr(rank) }) : null]),
      el('div', { class: 'meow-card-body' }, [el('p', { text: reason }), link(tradeUrl(id), 'Try this path')]),
    ]));
  });
  return wrap;
}

/* short answers that need no AI call: what the job is, pay, training and so on */
const TOPICS = [
  ['do', 'What does the job involve?'], ['pay', 'How much does it pay?'], ['pathway', 'What can I become later?'],
  ['train', 'How do I train?'], ['years', 'How many years to move up?'], ['demand', 'Is there demand for it?'],
];
const faqFor = (trade, key) => kb.faq.find((f) => f.trade === trade && f.key === key);
function topicChip(key, label) {
  return { label, run: () => {
    const f = faqFor(S.focus, key); if (!f) return;
    S.done.add(S.focus + ':' + key);
    say('user', label);
    bot(f.a, { sources: f.sources });
    chips(followChips());
  } };
}
function followChips() {
  const left = TOPICS.filter(([k]) => S.focus && !S.done.has(S.focus + ':' + k) && faqFor(S.focus, k));
  const out = left.slice(0, 3).map(([k, l]) => topicChip(k, l));
  if (out.length < 3) out.push({ label: 'Explore another path', run: () => { say('user', 'Explore another path'); S.flow = 'idle'; bot('Which path would you like to look at?'); chips(trackChips()); } });
  return out;
}

/* what the visitor typed */
async function route(raw) {
  const text = raw.trim();
  const t = norm(text).replace(/\bi(like|love|enjoy|want|am|m)\b/g, 'i $1');   // "ilike puzzles"
  if (RESTART.test(t)) { return run(() => restart()); }
  const scores = trackScores(text);
  const top = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const best = top[0], second = top[1];
  const named = best[1] >= 3;                 // the visitor named a path outright

  // "what jobs do you have?" / "tell me about the jobs": show all three paths
  if (!named && ALL_PATHS.test(t) && !OTHER_OPTIONS.test(t) && S.flow !== 'q1' && S.flow !== 'q2' && S.flow !== 'q3') return showPaths();

  // "what other jobs / options do I have?": show the paths we offer, leaving out the one they are already looking at
  if (!named && OTHER_OPTIONS.test(t) && S.flow !== 'q1' && S.flow !== 'q2' && S.flow !== 'q3') {
    const others = trades().filter((x) => x.id !== S.focus);
    if (!S.focus || !others.length) return showPaths();
    S.flow = 'idle';
    bot(tr('Besides {label}, here are our other paths. Tap one to try it.', { label: kb.trades[S.focus].label }), { cards: true, build: (b) => b.append(cardList(others.map((x) => ({ id: x.id, rank: '', reason: tr('It is about {line}.', { line: x.line }) })))) });
    return chips([{ label: 'Help me choose', run: () => userSays('I\'m not sure') }]);
  }

  // answering the follow-up after a general interest
  if (S.flow === 'gen' && S.gen && !named) {
    const hits = S.gen.opts.map((o, i) => [o, i]).filter(([o]) => o[1].test(t));
    if (hits.length === 1) return answerGen(hits[0][1], hits[0][0][0]);
    bot('I did not quite catch that. Could you tap one of these answers, or say it another way?');
    return chips(S.gen.opts.map((o, i) => ({ label: o[0], run: () => answerGen(i, o[0]) })));
  }

  // answering one of the three questions
  if (/^q[123]$/.test(S.flow) && !named) {
    const i = Number(S.flow.slice(1)) - 1;
    const hit = mapAnswer(i, text);
    if (hit) return answerQ2(i, hit);
    bot('I did not quite catch that. Could you tap one of these answers, or say it another way?');
    return chips(QUESTIONS[i].options.map(([k, label]) => ({ label, run: () => answerQ(i, k, label) })));
  }
  if (S.flow === 'confirmC') {
    if (YES.test(t)) return showPaths();
    if (NO.test(t)) return declinePaths();
  }
  if (S.flow === 'afterA' && S.focus && YES.test(t)) {
    return bot('Great! Opening the demo for you.', { build: (b) => b.append(link(tradeUrl(S.focus), 'Explore and try it')) }).then(() => { setTimeout(() => { location.href = tradeUrl(S.focus); }, reduced ? 0 : 900); });
  }
  if (GREET.test(t)) { bot('Hi! Tell me what kind of work you are curious about, or pick a path.'); return chips(trackChips()); }

  const changed = CHANGE.test(t);
  if (!named && NOT_OFFERED.length) {
    for (const [re, label] of NOT_OFFERED) if (re.test(t)) return notOffered(label);
  }
  // a question about a path ("how much does a carpenter earn?") is answered, not just introduced
  if (best[1] > 0 && best[1] > second[1] && QUESTION.test(t)) { S.focus = best[0]; if (setContext) setContext(); return askAi(text); }
  if (best[1] > 0 && best[1] > second[1]) return trackFound(best[0], changed && S.focus && S.focus !== best[0]);
  if (best[1] > 0 && best[1] === second[1]) {
    const a = kb.trades[best[0]], b = kb.trades[second[0]];
    bot(tr('That could fit two of our paths: {a} and {b}. Which one sounds closer?', { a: a.label, b: b.label }));
    return chips([a, b].map((x) => ({ label: x.label, run: () => pickTrack(x.id, x.label) })).concat([{ label: 'I\'m not sure', run: () => userSays('I\'m not sure') }]));
  }
  if (!QUESTION.test(t) && !UNSURE.test(t) && !changed) {
    const g = GENERAL.find((x) => x.rx.test(t));
    if (g) return generalFound(g);
  }
  if (UNSURE.test(t) || (changed && !QUESTION.test(t))) {
    if (changed && !UNSURE.test(t)) { S.flow = 'idle'; bot('No problem, we can start fresh. What are you curious about now?'); return chips(trackChips()); }
    return startB();
  }
  if (!QUESTION.test(t)) {
    const m = t.match(INTEREST_PHRASE);
    if (m) {
      let what = m[1].replace(/^(to be |to |be |a |an |the |being )+/, '').replace(/[.!?,;:]+$/, '').slice(0, 40).trim();
      if (what) return unknownInterest(what);
    }
    bot('I am not sure I understood. Tell me what kind of work you like, or pick a path.');
    return chips(trackChips());
  }
  return askAi(text);
}
function answerQ2(i, hit) { answerQ(i, hit[0], hit[1]); }

async function askAi(text) {
  if (S.apiCount >= API_CAP) { bot('That is the limit for this demo session. Reload the page to start again.'); return; }
  S.apiCount += 1;
  els.busy = true;
  clearChips();
  const wait = typing();
  let data = null, ok = false;
  try {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: LANG, message: text, history: S.history.slice(-4), trade: S.focus || (PAGE ? '' : TRADE_ID) }) });
    try { data = await res.json(); } catch (e) { /* not json */ }
    ok = res.ok;
  } catch (e) { /* offline */ }
  wait.remove();
  els.busy = false;
  if (data && data.refused) {
    bot('That is outside what I can help with. I am Meow, and I only talk about careers in our three paths. Tell me what you are curious about, or pick one.');
    return chips(trackChips());
  }
  if (data && data.answer && ok) {
    S.history.push({ role: 'user', text }, { role: 'assistant', text: data.answer });
    bot(data.answer, { sources: data.sources });
    return chips(S.focus ? followChips() : trackChips());
  }
  bot('Meow is resting right now. Please try one of the buttons below, or open a path to read its sources.');
  chips(S.focus ? followChips() : trackChips());
}

/* ------------------------------------------------------ home page (full screen) */
function bindPage() {
  els.log = $('chat-log'); els.input = $('chat-input'); els.form = $('chat-form'); els.newBtn = $('chat-new');
  const note = $('composer-note');
  let enterP = null;
  const enter = () => enterP || (enterP = doEnter());
  const doEnter = async () => {
    await loadKb().catch(() => null);
    const f = els.form, first = f.getBoundingClientRect();
    document.body.classList.add('is-chat');
    const last = f.getBoundingClientRect();
    if (!reduced) f.animate([{ transform: `translate(${first.left - last.left}px, ${first.top - last.top}px)` }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(0.65, 0, 0.2, 1)' });
    els.log.replaceChildren(el('div', { class: 'chat-time', text: tr('Today, ') + clock() }));
    els.input.focus({ preventScroll: true });
    await sleep(reduced ? 0 : 420);
    if (kb) opening();
  };
  // the chat view opens only when the person presses Enter or the arrow button
  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = els.input.value.trim();
    if (!v) return;
    await enter();
    els.input.value = '';
    userSays(v);
  });
  els.newBtn.addEventListener('click', () => { say('user', 'Start over'); restart(); els.input.focus(); });
  if (note) note.hidden = false;
  loadKb().catch(() => null);
}

/* ------------------------------------------------ floating "Ask Meow" (3D pages) */
let setContext = null;
function bindPanel() {
  const fab = el('button', { class: 'chat-fab', id: 'chat-fab', type: 'button', 'aria-label': tr('Ask Meow'), 'aria-expanded': 'false', 'aria-controls': 'chat-panel' }, [
    el('span', { class: 'chat-fab-icon meow-img', 'aria-hidden': 'true' }), el('span', { class: 'chat-fab-text', text: tr('Ask Meow') }),
  ]);
  const close = el('button', { class: 'chat-close', type: 'button', 'aria-label': tr('Close Meow') }, icon(ICON_X));
  const fresh = el('button', { class: 'chat-new', type: 'button', 'aria-label': tr('Start a new chat'), title: tr('New chat') }, icon(ICON_PLUS));
  const send = el('button', { class: 'chat-send', type: 'submit', 'aria-label': tr('Send question') }, icon(ICON_SEND, false, 18));
  const ctx = el('span', { id: 'chat-context', text: tr('Verified sources only') });
  const log = el('div', { class: 'chat-log', id: 'chat-log', role: 'log', 'aria-live': 'polite' });
  const input = el('input', { class: 'chat-input', id: 'chat-input', type: 'text', maxlength: '300', placeholder: tr('Ask Meow about these jobs...'), 'aria-label': tr('Your question') });
  const form = el('form', { class: 'chat-form', autocomplete: 'off' }, [el('div', { class: 'chat-composer' }, [input, el('div', { class: 'chat-tools' }, [fresh, send])])]);
  const panel = el('section', { class: 'chat-panel', id: 'chat-panel', 'aria-label': tr('Meow, the career helper'), hidden: '' }, [
    el('header', { class: 'chat-head' }, [
      el('span', { class: 'chat-avatar meow-img', 'aria-hidden': 'true' }),
      el('div', { class: 'chat-title' }, [el('strong', { text: 'Meow' }), el('span', { class: 'chat-sub' }, [el('i', { class: 'chat-dot', 'aria-hidden': 'true' }), ctx])]),
      close,
    ]),
    log, form,
    el('p', { class: 'chat-note' }, [document.createTextNode(tr('Powered by ')), el('strong', { text: 'Gemini' })]),
  ]);
  document.body.append(fab, panel);
  els.log = log; els.input = input; els.form = form; els.newBtn = fresh;
  let open = false;
  setContext = () => { const x = kb && kb.trades[S.focus || TRADE_ID]; ctx.textContent = x ? tr('About {label}', { label: x.label }) : tr('Verified sources only'); };
  const toggle = async (force) => {
    const want = typeof force === 'boolean' ? force : !open;
    if (want === open) return;
    open = want;
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
    fab.classList.toggle('on', open);
    if (open) {
      try { await loadKb(); } catch (e) { log.append(el('p', { class: 'chat-msg bot', text: tr('Meow could not load its notes. Please refresh the page.') })); return; }
      if (!log.children.length) panelWelcome();
      input.focus();
    } else fab.focus();
  };
  const panelWelcome = () => {
    log.replaceChildren(el('div', { class: 'chat-time', text: tr('Today, ') + clock() }));
    S.focus = TRADE_ID; S.flow = 'afterA'; setContext();
    bot(tr("Hi, I'm Meow! You are looking at {label}. Ask me anything about it, or I can help you compare the other paths.", { label: kb.trades[TRADE_ID].label }));
    chips(followChips().concat([{ label: 'Help me choose a path', run: () => userSays('I\'m not sure') }]).slice(0, 3));
  };
  fab.addEventListener('click', () => toggle());
  close.addEventListener('click', () => toggle(false));
  fresh.addEventListener('click', () => { S.done = new Set(); S.history = []; chain = Promise.resolve(); panelWelcome(); input.focus(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (v) { input.value = ''; userSays(v); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !($('dlg') && $('dlg').open)) toggle(false); });
}

if (PAGE) bindPage(); else bindPanel();
