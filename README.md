# Try-a-Trade

**See the job before you choose it.** Try-a-Trade lets Malaysian school leavers look inside an electric car, a CNC machining centre and a carpenter's workbench in see-through 3D, tap each part to learn what a worker does with it, and meet **Meow**, a chat guide who helps them find the career path that suits them.

Built by **Team Meow** for the **ATOX x TAMAPUSC Malaysia AI Hackathon 2026** (Education, Skills and Employment).

- **Live demo:** https://try-a-trade.vercel.app
- **Languages:** English, Bahasa Melayu and 中文 (Simplified Chinese, as used in Malaysia)
- **No accounts. No tracking.** Typed questions to Meow go to Google's Gemini service; the About page says so.

---

## What it does

### Meow, the career guide (home page)
- A full-screen blue welcome: "Hi, I'm Meow. Where would you like your future to go?" Type your interest and press Enter (or the arrow) and the page glides into a chat.
- **Path A, you know what you like:** say "I like working with my hands" and Meow introduces the matching career, with a button to explore it in 3D.
- **Path B, you are not sure:** Meow asks three short questions (tap an answer or type your own) and ranks all three paths with a reason for each: *Best match, Next best, Also an option*.
- **General interests:** puzzles, maths, gadgets, making things, people, being active, creativity. Meow replies warmly, asks one follow-up that fits the interest, then ranks the paths. Any other hobby goes to the three questions.
- **Path C, a career we do not cover yet** (for example doctor or coding): Meow says so honestly and offers the three paths.
- Also handles: "what other jobs do you have?", off-topic questions (politely refused), changing your mind, and starting over. Understands typed English, Malay and Chinese.
- Short answers (what the job involves, pay, training, years to move up, demand) come from checked notes with **no AI call**. Free questions go to the AI, which may answer **only** from those notes.

### Three careers in see-through 3D
| Career | The 3D model | Parts you can tap |
|---|---|---|
| **EV technician** | A glass electric car with the real drivetrain inside | 6: battery pack, motor and gearbox, power electronics, charging port, orange high-voltage cables, battery electronics |
| **CNC operator** | A glass machining centre with its parts placed inside | 8: spindle and motor, automatic tool changer, tool holder, vise, table rails and ball screw, control panel, coolant nozzles, chip conveyor |
| **Carpenter** | A faint-glass workbench with tools laid on it | 8: jack plane, chisels, back saw, wooden mallet, bar clamp, try square, marking gauge, bench vise |

Every part opens a card with *what it does*, *what a worker does*, *where to learn* (national skill standard) and **linked sources**. A **Career panel** adds *Pay and prospects* (entry-level pay, future roles, years to move up as a range, training time, demand), each with its sources. Pay and demand figures are small examples, never promises, and say so.

### For parents
Three short, warm sections (job security and AI, what AI cannot easily replace, future roles linked to our three paths) with a collapsed list of the real sources behind every claim.

### Courses page
A course-page layout for the "Try-a-Trade Explorer" with Overview, Course material and Career tracks tabs.

### Everywhere
- An animated blue header, smooth transitions, a typing indicator and Meow's logo.
- **EN / BM / ZH language dropdown** that switches the whole site, including the 3D part cards and Meow's answers.
- Built for accessibility: keyboard use, visible focus, 44px touch targets, high-contrast text and reduced-motion support.
- Works on phones and laptops.

---

## Coming soon

These are already marked "Coming soon" or "we plan to add" on the site.

- **Course lessons.** The Courses page shows the course layout; the lessons themselves are still being built.
- **Accounts and log in.** The Log in button opens a "Coming soon" window. For now everything works without logging in.
- **More careers.** Meow already tells visitors that careers such as healthcare, coding or teaching are "something we plan to add".

Ideas that are not promised: more skilled trades with their own 3D models, more languages, and a shared rate limiter for the chat.

---

## How it is built

- **Front end:** plain HTML, CSS and JavaScript modules with no build step. 3D uses three.js 0.160 (local copy in `vendor/`, no CDN). Models are Meshopt-compressed GLB files of about 8 to 11 MB each.
- **Chat function:** one Vercel serverless function, `api/chat.js`. It searches the notes by keyword (BM25), **refuses without calling the AI when nothing matches** (so "weather in KL" never reaches the model), and otherwise asks Gemini to answer only from the matching notes, in the visitor's language. Questions are cut to 300 characters, with a small per-IP limit and a 20-question cap per page load.
- **Content:** every fact lives in JSON files with its sources: the card text in `packs/`, the chat notes in `chat/`, the parents page in `content/`. Each has an English file and Malay and Chinese twins.
- **Languages:** `js/i18n.js` is the language layer; `js/ms.js` and `js/zh.js` hold the interface text. The twin files are `*.ms.json` and `*.zh.json`. Chinese questions are matched by words against the Chinese notes.

### Files
```
index.html            Meow home (full-screen welcome, then the chat)
trade.html            3D viewer for one career (?trade=ev-technician | cnc-operator | carpenter-bench)
courses.html          Courses page
api/chat.js           the chat function (English, Malay, Chinese)
vercel.json           includes the notes in the function
js/                   app.js (3D viewer and cards), chat.js (Meow), site.js (parents, about, log in),
                      courses.js, i18n.js, ms.js, zh.js
css/                  style.css, site.css
packs/<trade>/        pack.json (+ .ms.json, .zh.json): models, part positions, card text, sources, career
chat/                 kb.json, outlook.json (+ .ms/.zh twins): the notes Meow answers from
content/              parents.json (+ .ms/.zh twins)
models/               the six web-ready 3D models
img/meow.jpg          Meow's logo
vendor/               three.js and the add-ons used
```

---

## Run and deploy

**Look at it on your computer** (the 3D files need a small web server; double-clicking `index.html` will not work):
```
python -m http.server 8000
```
Then open http://localhost:8000. The pages, 3D models, parents page and Meow's prepared answers all work this way. Free questions to Meow need the chat function, which runs on Vercel.

**Deploy on Vercel** (the repo is already set up for it: static files plus `api/chat.js`, no build step, framework preset "Other"):
1. Import the repo in Vercel, or run `npx vercel --prod` from this folder.
2. Add the environment variable **`GEMINI_API_KEY`** (Project, Settings, Environment Variables), then redeploy once. `GEMINI_MODEL` is optional (default `gemini-3.5-flash-lite`). Never put the key in a file.
3. Without a key the site still works; Meow's typed questions answer "resting" and the suggestion buttons keep working.

**Edit content:** change the text in the JSON files, keep each card's `sources`, and update the Malay and Chinese twins too. Only add a fact with a source someone has actually opened and read.

---

## Honest limits

- The 3D models are **AI-generated illustrations** (made with Hi3D), not engineering models and not linked to any brand. The captions say so.
- Pay and demand numbers are **small examples from official figures and job ads, not promises**. Job-portal figures are marked as such and ads change.
- The "what it does" lines are team-written general explanations; the "what a worker does" lines come from official Malaysian skills documents linked on each card.
- The Malay translation was checked by a Malay speaker. The Chinese translation still needs a Chinese speaker's proofread.
- Part markers are hidden by a simple "which side is the camera on" rule, so at odd angles a marker can sit over a part that is behind another.
- The chat's rate limit is best effort, because serverless instances do not share memory.
- Checked on laptop and in phone-sized frames. Test on a real phone and on the venue Wi-Fi before presenting.

---

## Credits and licences
- 3D models generated with **Hi3D** (hi3d.ai).
- **three.js** is MIT licensed (`vendor/THREE_LICENSE.txt`).
- Answers are written with **Google Gemini** from the notes in this repo.
- Facts come from the sources linked in the site: MySPIKE and JPK (national skill standards), TVET Madani, DOSM, MIDA and others, as listed on each card and in the For parents page.
- Colour palette follows the Lucia Protocol brand.
