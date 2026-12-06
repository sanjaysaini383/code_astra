# BriefReady

**From client request to draft brief, without inventing a single fact.**

Paste what a client sent (WhatsApp, email, a form reply, in English, Hindi or Hinglish). BriefReady returns a draft brief in which every point is marked **Confirmed**, **Unclear** or **Missing**, quoting the client's own words, plus a deliverables checklist and a ranked list of questions to ask before you quote. Nothing is assumed on the client's behalf: anything they did not state stays "To be confirmed".

Built solo by team **skrangers** (Sanjay Kumar Saini, IIT Kharagpur) for **CodeAstra India 2026**, problem statement *BriefReady*.

- Live app: see the Round 2 submission form (deployed on Vercel; no sign-in needed)
- Source: https://github.com/sanjaysaini383/code_astra
- Round 1 plan: `docs/skrangers_CodeAstra_Round1_Plan.pdf`
- Round 2 report: `docs/skrangers_CodeAstra_Round2_Report.pdf`

## What it does

1. **Paste** the request and pick a project type (website, web app, mobile app, brand identity, content, other).
2. **Review**: the request pane highlights every quoted span; three columns list Confirmed, Unclear and Missing points with the quote and the reason for the label.
3. **Edit**: relabel or delete a point, or add one from the client's words (the quote must exist in the request; a paraphrase is refused).
4. **Brief**: assembled by code from Confirmed points only; "To be confirmed" fields can be filled in by hand and are marked as entered by you, not by the client. Copy as Markdown or print.
5. **Questions**: one per undecided decision, ranked by what it blocks (the quote, the start, the launch), capped at 7 for a first message, rendered for WhatsApp, email or Markdown.
6. Drafts autosave in the browser (localStorage). No account, no server storage, no integrations.

## How it works: six stages

| Stage | What happens | Where |
| --- | --- | --- |
| 1. Mask | Emails, phone numbers and greeted or signed names become `[EMAIL_1]`, `[PHONE_1]`, `[NAME_1]` tokens before any model sees the text. An offset table restores spans to the original. | `lib/engine/mask.ts` |
| 2. Code extraction | Rule-based parsers read money (15k, 1.5L, ₹25,000 fixed, ranges), dates (absolute with year inference, relative, Hinglish, festivals, start-date context, content-deadline context), URLs, page lists, named and hedged features, exclusions, responsibilities, business, platform, users, integrations, app platforms, brand and content deliverables, legal pages, revisions, payment terms, maintenance, mobile. A lexicon of 98 vague terms (EN, Hinglish, Devanagari) marks taste, speed, cost and quantity words. | `lib/engine/parse.ts`, `codeExtract.ts`, `lexicon.ts`, `lib/data/*.json` |
| 3. Model candidates | Optional. Gemini Flash (or any OpenAI-compatible endpoint) proposes further points as JSON with verbatim quotes, at temperature 0, behind a provider adapter. It can neither write the brief nor label anything Missing. | `lib/model/` |
| 4. Gates | Gate 1: the quote must resolve in the request (exact, then normalised with an index map, then fuzzy token windows at Levenshtein similarity ≥ 0.85); the quote is replaced by the real substring. Gate 2: a Confirmed value must be specific (currency and no hedge for budgets, absolute non-start date for launch, a negation for exclusions, no vague-only values). Failures are downgraded or dropped and logged. | `lib/engine/gates.ts`, `span.ts` |
| 5. Decision Map diff | 23 decisions in 6 groups, filtered by project type. Anything untouched is Missing. Each Unclear or Missing decision becomes one ranked question. | `lib/engine/missing.ts`, `questions.ts`, `lib/data/decision-map.json` |
| 6. Assemble | Brief, summary, checklist and Markdown are built in code from Confirmed points only. | `lib/engine/assemble.ts` |

The engine (`lib/engine/review.ts`) is pure TypeScript with no I/O. The same code runs in the API route, in the browser (for edits, via `recompute()`) and in the evaluation harness.

## Measured

Run `npm run eval`. Results land in `eval/results.json` and are shown on the `/trust` page. Code-only engine on the 40-request hand-labelled set (22 English, 12 Hinglish, 6 Hindi; 26 website, 6 web app, 4 mobile, 2 brand, 2 content; 308 labelled points):

| Measure | Code-only engine |
| --- | --- |
| Invented-fact rate (Confirmed points the client never settled) | 0.6% (1 of 173, a disputed label) |
| Quote hallucination rate | 0.0% |
| Recall of stated decisions | 81.1% |
| Label accuracy | 83.6% |
| Exclusions caught | 100% (10 of 10) |

The engine was tuned against this set after the labels were written, so these are in-sample numbers. The model conditions (engine + Gemini candidates, and a naive one-shot baseline) run when a key is configured; the baseline exists to show what the gates change.

## Run it

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY for the model stage
npm run dev                  # http://localhost:3000
```

Other scripts:

```bash
npm run typecheck   # tsc
npm test            # 48 unit tests (vitest)
npm run smoke -- cafe | gym | salon | brief   # print one review to the console
npm run eval        # evaluation harness -> eval/results.json
npm run build       # production build
```

Environment variables (all optional; without a key the app runs in code-only mode):

| Variable | Default | Meaning |
| --- | --- | --- |
| `MODEL_PROVIDER` | `gemini` if `GEMINI_API_KEY` is set, else `none` | `gemini`, `openai` or `none` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini via `@google/genai` |
| `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` | `https://api.openai.com/v1`, `gpt-4o-mini` | Any OpenAI-compatible endpoint |
| `MAX_REQUEST_CHARS` | `6000` | Request size cap |
| `RATE_LIMIT_PER_MINUTE` | `20` | Per-IP limit on `/api/review` |

Deploy: import the repository into Vercel, set `GEMINI_API_KEY` in the project settings, deploy. `/api/health` reports the engine version and which model is active.

## Project layout

```
app/                 Next.js App Router: page (the tool), /how-it-works, /trust, /api/review, /api/health
components/          Paste screen, request pane with highlights, three-column points, brief editor, questions panel
lib/engine/          The six-stage engine (pure TypeScript, no I/O)
lib/data/            decision-map.json (23 decisions), lexicon.json (98 vague terms)
lib/model/           Provider adapter: Gemini, OpenAI-compatible, prompts, output schema
lib/server/          Request limits for the API route
eval/                set.json (40 labelled requests), results.json
scripts/             eval.ts (harness), smoke.ts
tests/               Unit tests for masking, span resolution, parsers, gates and the full review
docs/                Round 1 plan and Round 2 report (PDF)
```

## Planned in Round 1 vs shipped in Round 2

| Planned (Round 1) | Round 2 status |
| --- | --- |
| F1 Paste and review with Confirmed / Unclear / Missing labels and quotes | Shipped |
| F2 Code-only extraction that works with no key | Shipped, broader than planned (users, integrations, deliverables, legal pages, content deadlines) |
| F3 Model stage behind a provider adapter with JSON schema | Shipped (Gemini + OpenAI-compatible); not exercised on the eval set without a key |
| F4 Provenance and specificity gates with a gate log | Shipped |
| F5 Decision Map diff and ranked questions, 7-cap, three channels | Shipped |
| F6 Brief editor with "To be confirmed", checklist, copy and print | Shipped |
| F7 PII masking with span restore | Shipped |
| F8 Evaluation set (40) and harness, Trust page | Shipped; baseline comparison runs only with a key |
| Survey and 5 user tests | See the Round 2 report for status |

Changes from the plan are listed in the Round 2 report: the request study was turned into a fictional labelled set rather than reusing real texts; the fuzzy matcher uses token windows rather than a full edit-distance scan; the UI merges the "review" and "brief" screens into one page so edits recompute live.

## Round 3: three improvements

1. **Reply merge (F9).** Paste the client's answers; the engine resolves Unclear and Missing points against the reply with the same gates, so the brief fills in without retyping and every change stays quoted.
2. **Definition of done and project-type Decision Maps (F10).** An acceptance block ("done means: all pages live on your domain, working on phone and desktop, two revision rounds used") generated from Confirmed points, plus deeper maps for web apps, mobile apps and brand work.
3. **Client answer page (F11).** A link the client opens on a phone to answer the ranked questions one at a time; answers come back as quoted text, which also lets the Trust page measure question usefulness.

## Disclosures

- AI tools used in building this project: Claude Code (Anthropic) as a coding assistant; Gemini API (Google) as the optional model stage at runtime.
- Libraries: Next.js 15, React 19, TypeScript, Tailwind CSS 4, Zod, `@google/genai`, Vitest, tsx.
- The evaluation set is original and fictional. Real product names appear only as look-and-feel references.
