# Round 2 submission answers (copy into the form)

**Working project link:** (Vercel URL; opens without sign-in; tested in an incognito window)

**Source repository:** https://github.com/sanjaysaini383/code_astra

**Updated project PDF:** `docs/skrangers_CodeAstra_Round2_Report.pdf` in the repository (the Round 1 plan is beside it).

## List of completed features

1. Paste-and-review loop: paste a request (English, Hindi, Hinglish), pick a project type, get every point labelled Confirmed, Unclear or Missing with the client's exact quote, the reason for the label and what the decision blocks (quote, start, launch).
2. Request pane with span highlights linked to the point cards; click a highlight to find its point.
3. Code-only extraction that works with no model key: money (15k, 1.5L, ₹25,000 fixed, ranges, ceilings), dates (absolute with year inference, relative, Hinglish, festivals, start-date and content-deadline context), URLs, page lists, named and hedged features, exclusions ("no blog", "login nahi chahiye", Devanagari), responsibilities for text and images, business and city, platform, users and roles, integrations, app platforms, brand and content deliverables, legal pages, revisions, payment terms, maintenance, mobile expectations, and a 98-term lexicon of vague words.
4. Optional model stage (Gemini 3.5 Flash Lite, or any OpenAI-compatible endpoint) behind a provider adapter with a JSON schema, temperature 0, timeout and one retry. The model only proposes candidates.
5. Two gates on every candidate: provenance (the quote must resolve in the request: exact, normalised or fuzzy at 85 percent or better; the quote is replaced with the real substring) and specificity (currency and no hedge for budgets, absolute non-start dates for launch, a negation for exclusions, vague-only values downgraded). Drops and downgrades are logged and visible in the UI.
6. PII masking before the model call (emails, phone numbers, greeted and signed names) with an offset table that restores every span to the original text.
7. Decision Map of 23 decisions in 6 groups, filtered by project type; anything untouched is listed as Missing.
8. Questions: one per undecided decision, ranked by what it blocks, capped at 7 for a first message with "show all", rendered for WhatsApp, email and Markdown, with a Hinglish variant, and one-click copy.
9. Brief editor: assembled from Confirmed points only; "To be confirmed" fields can be typed into and are marked as entered by the freelancer, not the client; excluded list; deliverables checklist; copy as Markdown; print stylesheet.
10. Editing: relabel Confirmed/Unclear, delete, add a point from the client's words (the quote is validated against the request; a paraphrase is refused); Missing points offer "Add from request". Stages 5 and 6 recompute live in the browser.
11. Drafts autosave in localStorage; "clear everything"; no account, no server storage, no integrations.
12. "How it works" page (six stages, the three labels, the Decision Map) and "Trust" page (evaluation results from `eval/results.json`).
13. API: `POST /api/review` (Zod-validated, size cap, per-IP rate limit, code-only fallback when the model fails) and `GET /api/health`.
14. Evaluation: a 40-request hand-labelled set (22 English, 12 Hinglish, 6 Hindi; 5 project types; 308 labelled points) and a harness that measures invented-fact rate, quote hallucination rate, recall, label accuracy and exclusions caught for code-only, engine-with-model and a naive one-shot baseline.
15. 53 unit tests (masking, span resolution, parsers, gates, merge and re-filing rules, full review, edits, Hinglish and Hindi).

## Technology and implementation details

- **Stack:** Next.js 15 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, Zod 4, `@google/genai`, Vitest, tsx. Deployed on Vercel. No database.
- **Engine:** `lib/engine/` is pure TypeScript with no I/O. The same `review()` runs in the API route and the evaluation harness; `recompute()` runs in the browser after every edit, so the brief and questions never go stale.
- **Six stages:** mask PII, code extraction, optional model candidates, gates, Decision Map diff and question ranking, brief assembly in code.
- **Span resolution:** exact match with word boundaries, then a normalised match (case, quotes, dashes, whitespace) using an index map back to the original offsets, then fuzzy token windows scored with Levenshtein similarity at a 0.85 threshold. The resolved substring replaces the model's quote, so a quote in the UI is always text the client wrote.
- **Knowledge as data:** `decision-map.json` (23 decisions: group, project types, what it blocks, reason, question) and `lexicon.json` (98 vague terms in English, Hinglish and Devanagari with category, reason and question). Both are versioned and the version is stamped on every review.
- **Model adapter:** provider interface with Gemini and OpenAI-compatible implementations; JSON schema enforced through `responseJsonSchema` (Gemini) or `json_object` mode; output validated with Zod; unknown keys kept with a null key rather than mapped to something plausible.
- **Safety and limits:** request cap 6,000 characters; 20 requests per minute per IP; model timeout 20 s with one retry; if the model fails the review is still returned in code-only mode with a visible banner.
- **Evaluation:** `scripts/eval.ts` runs the set and writes `eval/results.json`, which the Trust page renders at build time.

Results on the 40-request set, run on 6 Dec 2026 with Gemini 3.5 Flash Lite:

| Measure | Naive one-shot prompt | Engine, code-only | Engine + Gemini |
| --- | --- | --- | --- |
| Invented-fact rate | 28.9% | 0.6% | 1.9% |
| Quote hallucination rate | 43.4% | 0% | 0% |
| Recall of stated decisions | 99.0% | 82.6% | 93.0% |
| Label accuracy | 76.6% | 84.7% | 94.2% |
| Exclusions caught | 0 of 10 | 10 of 10 | 10 of 10 |

The naive prompt finds almost everything but marks 81 unsettled decisions as Confirmed. With the engine, every quote is real and the model lifts recall from 83 to 93 percent. The four invented points with the model on are real client statements under a neighbouring decision or missing from the labels, not made-up values.

## Changes from the original plan

1. **The evaluation set is fictional, not the real requests from the Round 1 study.** The 15 public requests were used as patterns only; 40 original requests were written and labelled instead, so the set can be published with the code without quoting anyone.
2. **Fuzzy matching uses token windows rather than a full edit-distance scan.** The plan described character-level matching; token windows with Levenshtein similarity on the window are faster and give the same acceptance behaviour at 0.85.
3. **Review and brief share one screen.** The plan had a separate brief screen; keeping the request, the points, the brief and the questions on one page made edits recompute live and removed a navigation step.
4. **The code extractor grew beyond the plan** (users and roles, integrations, app platforms, brand and content deliverables, legal pages, content deadlines) because recall in code-only mode was the weakest number in the first evaluation run (53 percent before, 83 percent after).
5. **The default model is Gemini 3.5 Flash Lite, not Gemini 2.5 Flash.** Gemini 2.5 Flash is no longer offered to new API keys, and Gemini 3.5 Flash was too slow for the 20-second timeout on the free tier. The provider adapter made this a one-line change. The evaluation harness now waits for the rate-limit window instead of failing, so all three columns run on a free key.
6. **Survey and user tests:** see the report for the status at submission time; results are reported there and in the README rather than invented.

## Three major improvements for Round 3

1. **Reply merge.** Paste the client's reply to the questions. The engine resolves each Unclear and Missing point against the reply with the same provenance and specificity gates, fills the brief, re-ranks the remaining questions and keeps a quoted history of what changed. Done means: a two-message exchange produces a brief with no retyping and every change traceable to the client's words.
2. **Definition of done and project-type Decision Maps.** An acceptance block generated from Confirmed points ("done means: all pages live on your domain, working on phone and desktop, two revision rounds used, content received by the agreed date") that the client must accept, plus deeper Decision Maps for web apps (roles, data, integrations), mobile apps (platforms, store accounts, offline) and brand work (deliverables, file formats, usage rights). Done means: the "definition of done" field is never "To be confirmed" after one reply, and non-website projects get as many relevant questions as websites do today.
3. **Client answer page.** A link the client opens on a phone to answer the ranked questions one at a time, with the client's typed answers coming back as quoted text into the review. This also makes question usefulness measurable (answered, skipped, "don't know"), which the Trust page cannot show today. Done means: a client can answer seven questions in under three minutes on a phone and the freelancer sees the brief update without copying anything.
