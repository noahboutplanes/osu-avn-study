# OSU Aviation Study Hub

A study site for OSU Flight Education courses. It's plain HTML and CSS plus an `img/` folder, so it runs on GitHub Pages with no build step.

**How it works:** open the site, pick your course, then pick what you're studying for (a block test, progress check or stage check). Everything opens straight into practice. Courses are listed by code and short name (2101 Private Stage I, 2102 Private Stage II, 2501 Commercial Stage I, 3101 Instrument Rating, 4101 Commercial Stage II, 4102 Commercial Stage III, 4301 Commercial Multi-Engine) and all of those are ready. The CFI courses (5101, 5200, 5201) show "In progress".

- **Flashcards**: spaced repetition with Leitner boxes. Cards come back after 0, 1, 3, 7, 14 and 30 days. Keys: Space shows the answer, 1/2/3 rate it.
- **Drills** (every course with content): hands-on practice for anything that's a list, a number or a picture. Drag V-speeds onto a C172S airspeed indicator, drag cloud clearances onto a diagram, fill in tables (V-speeds, VFR minimums, medicals, winds aloft), match terms, sort items into groups and tap procedure steps into order. Everything drags with a mouse or finger, or works by tapping a chip and then where it goes.
- **Quiz**: mixed multiple-choice, fill-in-the-blank and free-response questions. Free responses are scored against a checklist of key points.
- **Maneuvers**: chair-fly each procedure one step at a time, with its speeds and the ACS tolerances for that course (Private, Instrument or Commercial).
- **What's tested**: what each progress check, block test and stage check evaluates.
- **Practice area guide** (all courses): sectional, satellite and KOSU departure/arrival maps from OSU's materials, landmark cards with Google Earth 3D links, rules and frequencies, and a decision drill.
- **172S checklists** (its own tab, all 172 courses): recall each normal and emergency checklist line by line. OSU's boxed memory items and the POH's bold ones are marked. Three clean runs in a row marks one as memorized, and "Give me an emergency" picks one at random.

Progress is saved in your browser's localStorage, so it doesn't follow you to other devices.

**Sources:** OSU Flight Education Procedures Manual (Rev. 40), the AU26 course syllabi, the Commercial TCO, the block test study guides and ground lessons for each course, the OSU Multi Procedures sheet, the C172S and PA-44-180 POHs, the G1000NXi Pilot's Guide, the Private, Instrument and Commercial ACS, the OSU Practice Area ground lesson, the Cessna 172S POH, the Private Pilot ACS (FAA-S-ACS-6C), 14 CFR, the AIM, the PHAK and the AFH.

This is a study aid only. Your instructor, the current OSU documents, current charts, the airplane's POH and the FAA publications are the authority. Landmark positions marked "taken from OSU's map" should be confirmed on a current chart.

## Editing the look

The study hub and the editor follow an Ohio State-inspired look: scarlet (#BA0C2F) and gray, serif headings (Source Serif 4) and a clean sans for body text (Source Sans 3). This is an unofficial student site, so it uses no OSU logos, Block O or wordmarks.

- `tokens.css`: colours, type and spacing. The site is dark only.
- `base.css`: shared defaults. `app.css`: the study hub. `edit/editor.css`: the editor.
- **Rare Air keeps its own pixel look.** It loads `rare-air-base.css` (a frozen copy of the older deck styles) plus `rare-air.css`, so changes to the files above don't touch it.

## Editing content

**Use the site editor:** open `edit.html` on the live site (it isn't linked from the site; bookmark it). Anyone can open the page, but only someone with a GitHub token for this repo can publish. It has forms for everything: the course list, each course's overview, check events, study targets, flashcards, quiz questions and maneuvers, the practice area guide, and every Rare Air pack, prompt and answer.

One-time setup per device: press **GitHub connection**, follow the link to make a fine-grained token (Repository access: only this repo; Contents: read and write), and paste it in. The token is stored only in that browser. Edits are kept as a draft in the browser until you press **Review and publish**, which commits the changed files to `main`; GitHub Pages updates about a minute later. Without a token you can still edit and download the files to upload on GitHub.

Where the content lives (plain JSON after the first line ending in `=`, so you can also edit it on GitHub):

- `data/site.js`: site settings (the Google Form that "Report an issue" sends to).
- `data/courses.js`: the course list. `content: true` loads `courses/<id>.js`.
- `courses/<id>.js`: one file per course (`events`, `targets`, `cards`, `quiz`, `man`). 2501's maneuvers are shared: other courses borrow them by name with `useMan`, and `manPatch` changes fields such as Commercial ACS tolerances.
- `data/practice-area.js`: maps, landmarks, waypoints, airports, frequencies, rules and the decision drill.
- `data/rare-air.js`: Rare Air packs, prompts and answers.
- `data/checklists.js`: the 172S checklists (the editor doesn't have forms for these yet, so edit them on GitHub). The line format is explained at the top of the file.

Drills live in the course file's `drills` list (the editor doesn't have forms for them yet, so edit them on GitHub). Each has an `id` (keeps the best score), `t` (type), `n` (title), `p` (instructions), `g` (group in the list), `d` (decks: the drill shows for any target that includes one of them) and `r` (source). Types: `grid` (fill-in table: `cols`, `rows` of `[label, hint, answer...]`, answers as `"a|b"`, a leading `=` shows the cell as given), `match` (`pairs` of `[chip, description]`, optional `extra` decoys), `sort` (`bins`, `items` of `[label, bin index]`), `order` (`items` in the right order), `asi` (airspeed indicator: `arcs`, `marks` of `{v, at, l}`, `mode: "type"` to type the speeds) and `cloud` (cloud-clearance diagram: `slots` of `[above|below|side|vis, answer]`). A course can also borrow 2501's drills with `useDrills`: `{"drill id": ["this course's decks"]}`, so one fix updates them everywhere and the best score is shared. Arcs on an `asi` drill can be `red` or `blue` for a single line. Typed answers ignore units and capitals; numbers must match exactly, words just need the key word.

Flashcard progress is matched by position, so add new cards at the end. Deleting a card leaves `null` in its slot (the editor does this for you).

## Report an issue

Every flashcard, quiz question, maneuver and Rare Air prompt has a small "Report an issue" link. It sends the exact item plus the reporter's note to the owner's Google Form (no account needed). Set the form under Site > Report an issue in the editor; the links stay hidden until it's set.

## Rare Air

`rare-air.html` is an aviation rare-answer trivia game: 5 flights of 7 "name one" prompts, rarer correct answers score more, and every prompt shows the full answer list with its FAA reference. Its packs and prompts are in `data/rare-air.js` (or use the editor).
