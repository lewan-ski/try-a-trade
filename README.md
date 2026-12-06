# Try-a-Trade: EV Technician (demo)

Team Meow, ATOX x TAMAPUSC Malaysia AI Hackathon 2026. A static website: no build step, no server code, no accounts, no tracking. Everything it needs is in this folder, so it also runs with no internet.

## What is in this folder
```
index.html                 page structure
css/style.css              look and feel
js/app.js                  viewer, hotspots, cards, panels
packs/ev-technician/pack.json   ALL content: models, hotspot positions, card text, sources, career, parents, about
models/                    the two web-ready 3D models (Meshopt-compressed GLB, about 10 MB each)
vendor/                    three.js 0.160.0 and the add-ons used (local copies, no CDN)
```

## Run it on your computer
It must be opened through a small local web server (browsers block 3D files opened by double-clicking `index.html`).

```powershell
cd "D:\z codes\Hacakthon\demo"
python -m http.server 8000
```
Then open http://localhost:8000 in Chrome. Stop the server with Ctrl+C.

## Deploy to Vercel (you do this; nothing is published until you run it)
Prerequisite: a Vercel account and Node.js (already installed on this computer).

```powershell
cd "D:\z codes\Hacakthon\demo"
npx vercel login
npx vercel
npx vercel --prod
```
1. `npx vercel login` opens your browser to log in.
2. `npx vercel` makes a test (preview) deployment. When it asks questions: set up and deploy = yes; pick your account; link to an existing project = no; project name = anything, for example `try-a-trade-ev`; code directory = `./`; if it offers to change settings, say no. It prints a URL.
3. `npx vercel --prod` makes the production deployment and prints the main URL.
4. Open that URL in an **incognito window** on the demo laptop and on a phone. If it asks you to log in to Vercel, open the project in the Vercel dashboard, go to Settings, then Deployment Protection, and turn off the login protection for the deployment you submit, then test again.
5. Submit that URL on the Attrax page yourself.
Vercel's questions can change slightly over time; if the prompts differ, follow what is on screen. Do a first test deploy early (Saturday night), not on Sunday morning.

## Tools for the team
- **Pick mode:** open `http://localhost:8000/?pick=1`, press "Look underneath", then **double-click** a part. The 3D coordinates appear in a small message and in `window.lastPick`. Copy them into the `anchor` of that part in `pack.json`.
- **Edit the cards:** change text in `pack.json` only. Keep each card's `sources`.
- **Add another trade later:** make a new folder under `packs/` with its own `pack.json` and models, then point `PACK_URL` in `js/app.js` at it (a trade switcher can be added; the selector is already in the page).

## Known limits (be honest about these in the pitch)
- The "what it does" lines in each card are team-written general explanations. They were reviewed and approved by the team and are labelled as general explanations on screen. The "what a technician does" lines come from official Malaysian skills documents (linked on each card). If you change any card text, check it against its source again.
- Markers are hidden by a simple "which side is the camera on" rule, not by a true hidden-surface test, so at some odd angles a marker can appear over a part that is behind another part.
- The two models are AI-generated and are not the same vehicle: the skeleton is labelled "a typical EV layout". The car's front plate and lower grille are rough if you zoom very close, so the camera has a minimum distance.
- The skeleton has four boxes the model does not let us tell apart, so labels stay generic ("Power electronics", "Battery electronics").
- Phone layout was checked in a narrow test frame, not on a physical phone. Test on a real phone before submitting.
- Measured on the build computer only: about 53 frames per second with both models loaded. Measure again on the demo laptop and on the venue Wi-Fi.

- The look follows the Lucia Protocol colour palette. The fonts (Space Grotesk, Inter) load from Google Fonts; with no internet the page falls back to the system font and still works.
- The default view is the see-through car (glass shell + real drivetrain). Tap a part to make it the only coloured object. `?mode=solid` shows the old two-step car/skeleton view.

## Credits and licences
3D models: generated with Hi3D (hi3d.ai); the team confirmed that Hi3D allows public display. three.js is MIT licensed (see `vendor/THREE_LICENSE.txt`).

## Second trade: CNC operator
Open the page with `?trade=cnc-operator` (or pick "CNC operator" in the top menu). Its content is in `packs/cnc-operator/pack.json`. Its two models are `models/cnc_cabinet_glass_web.glb` (glass cabinet) and `models/cnc_parts_placed_web.glb` (8 named parts already placed). Card sources: MySPIKE unit C259-006-3:2020-C02, the JPK standard register (19 May 2026) and TVET Madani course SFPP03 (ADTEC Pasir Gudang, Johor). The "what it does" lines are team-written and still need a team review.

## Third trade: carpenter
Open `?trade=carpenter-bench` (or pick "Carpenter" in the top menu). Content: `packs/carpenter-bench/pack.json`. Models: `models/bench_glass_web.glb` (faint glass workbench) and `models/bench_tools_placed_web.glb` (8 named hand tools on it). Card sources: JPK register (19 May 2026), MySPIKE units BC-035-3:2016-C05 and C06, TVET Madani course SCBK03 (ADTEC Kuala Terengganu). Most tool cards say the standard does not name the tool; their "what it does" lines are team-written and need a team review. `?preview=1` shows a trade whose pack still has `modelsReady` set to false.

## Career helper chat (side window)
A round "Ask about jobs" button at the bottom right opens a chat window. It welcomes the visitor, asks about their interests, suggests one trade and one example course (from the verified card text, no AI call), and answers typed questions.
- **Knowledge base:** `chat/kb.json`, built from the three `pack.json` files by `node tools/build-kb.js`. Run that command again after you change any card text.
- **Server function:** `api/chat.js` (Vercel runs it automatically). It finds matching notes by keyword, REFUSES without calling the AI when nothing matches (so "weather in KL" never reaches the model), and otherwise asks Gemini to answer only from those notes. Questions are cut to 300 characters; there is a small per-IP limit and a 20-question cap per page load.
- **Settings in Vercel (Project, Settings, Environment Variables):** `GEMINI_API_KEY` (required). `GEMINI_MODEL` (optional; default `gemini-3.5-flash-lite`). Never put the key in a file.
- **Test the refusals without any key:** `node tools/test-guardrails.js`.
- **Test the whole chat on your computer:** in PowerShell run ` = "<your key>"` then `node tools/dev-server.js` and open http://localhost:8768 (the key stays in that terminal only).
- **Pay, career-path and demand facts:** live in `tools/outlook.json` (each fact lists the sources the team opened; the DOSM figures were re-checked from the DOSM data file). Edit that file, then run `node tools/build-kb.js`. Only add a fact with a source you have read. Unverified items (search-snippet-only salaries, course lengths, TalentCorp list entries) were left out on purpose.
- **Guardrail test:** `node tools/test-guardrails.js` (35+ questions that must be answered or refused, no AI call).

- Without a key, or when the free quota runs out, the chat shows "resting" and the suggestion buttons still work (their answers come from the verified card text).
- Privacy: typed questions are sent to Google's Gemini API; the About panel says so.

## Site layout (6 Dec 2026 redesign)
- `index.html`: the Meow home. Full-screen blue first screen, then a white chat view on the first keystroke. Old links such as `index.html?trade=cnc-operator` redirect to the 3D page.
- `trade.html`: the 3D viewer for one track (`?trade=ev-technician`, `cnc-operator` or `carpenter-bench`), with the floating "Ask Meow" panel.
- `courses.html`: the Courses page (course material says "Coming soon").
- `js/chat.js`: Meow (conversation paths A, B and C, short answers, AI questions). `js/site.js`: the For parents and About tabs. `content/parents.json`: the For parents text and its sources.
- `css/site.css`: the animated blue header, Meow screens, cards, tabs and Courses styling. It loads after `css/style.css`.
- **Meow logo:** save the supplied image as `img/meow.jpg` (shown as is, only scaled to fit its circle). Until it is there, the logo circles are plain white and the browser reports a 404 for that file.

> Note: the helper scripts mentioned above (`tools/`) live in the team working folder and are not part of this repository. The site and its Vercel function (`api/chat.js`) here are complete and deployable as they are.

## Languages (English, Bahasa Melayu and 中文)
- The language dropdown in the top bar (EN, BM, ZH shown as 中文) changes the whole site. The choice is remembered in the browser (`tat-lang`); `?lang=ms`, `?lang=zh` or `?lang=en` in the address also sets it. Chinese is Simplified Chinese as used in Malaysia.
- `js/i18n.js` is the language layer. `js/ms.js` and `js/zh.js` hold the interface text (the key is the English text, so a missing line simply stays English).
- Content files sit next to the English ones, with the same structure, ids and source links, only the text translated: `chat/kb.ms.json` / `kb.zh.json`, `chat/outlook.ms.json` / `outlook.zh.json`, `content/parents.ms.json` / `parents.zh.json` and `packs/<trade>/pack.ms.json` / `pack.zh.json`. Edit all of them when a fact changes.
- `api/chat.js` searches the question in English and in the chosen language, answers from that language's notes, and sends `lang` to Gemini so the answer is written in that language. Chinese questions are matched against the Chinese notes by words (see `queryTokens`).
