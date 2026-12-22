# Agent guide for CPET_Sim

This file is the single set of instructions for every model or person that changes this repository (Claude, Codex, Gemini, Astra or any other). `CLAUDE.md` and `GEMINI.md` only point here. Read it fully before the first change of a session.

## What this is

A static web app that generates simulated breath-by-breath cardiopulmonary exercise tests (CPET) on a cycle ergometer, draws them in the Wasserman 6e nine-panel layout (10-s averages by default, or one dot per breath), asks the learner to interpret them step by step, then reveals a key. It is an uncalibrated teaching tool for pulmonary and critical care fellows. It makes no clinical claim.

## Stack

Plain ES modules with JSDoc, no build step and no runtime dependencies. Node 22 or newer for tests (`node --test`). `npm start` serves the site at http://127.0.0.1:5173 (modules need HTTP, not `file://`). `npm run build` copies the site to `dist/` for GitHub Pages. Same conventions as the sibling project kamia121/PFT_Sim.

## Module map and boundaries

| Path | Owns | May import |
| --- | --- | --- |
| `src/core/prng.js` | seeded random streams (never `Math.random`) | nothing |
| `src/core/reference.js` | predicted values and interpretation limits, each with a source id | `gli-global-2022.js` (data only) |
| `src/core/gli-global-2022.js` | GLI Global 2022 spirometry age splines (data) | nothing |
| `src/core/patterns.js` | parameter ranges for each disease pattern | nothing |
| `src/core/model.js` | continuous physiology at 1 s | nothing |
| `src/core/breaths.js` | breath sampling and noise | `model.js` |
| `src/core/analysis.js` | laboratory summary from breaths only | `model.js` (phase constants) |
| `src/core/key.js` | interpretation steps and answers | `reference.js`, `patterns.js` |
| `src/core/case.js` | descriptor to full case | all of `src/core` |
| `src/ui/*.js` | rendering and page logic | `src/core` |
| `tools/` | pattern check and generated docs | `src/core` |

`src/core` never touches the DOM. `analysis.js` never reads model parameters: the summary must be computable from what the learner sees. The key is computed from the summary with the limits in `reference.js`, so the key and the table can never disagree.

## Invariants (tested)

1. A case is a pure function of `{ v, seed, pattern }`. Any change to a draw, range, equation or stream order changes cases, so bump `GENERATOR_VERSION` in `src/core/case.js` in the same change.
2. The model obeys its own equations every second (VE equation, f = VE/VT, VE under its ceiling, VO2 under capacity).
3. Each pattern shows its defining findings in most cases (`tests/patterns.test.mjs`, `npm run check` for the full table).
4. `docs/PARAMETER-RANGES.md` matches `src/core/patterns.js` (`npm run params` regenerates it).
5. Every source id used in `src/core` exists in `docs/SOURCES.md`.
6. On-screen text says "anaerobic threshold", never a bare "threshold", and uses abbreviated units (mL/min, L/min, mmHg, beats/min, W).

## How to change physiology

1. State the physiological reason and the source id (add the source to `docs/SOURCES.md` with a locator and an honest status: read, recalled or teaching).
2. Change the code, run `npm run params`, then `npm test` and `npm run check`.
3. Update `docs/PARAMETERS.md` (why) and `docs/MODEL.md` (equations) when they are affected.
4. Bump `GENERATOR_VERSION` if cases change.
5. Look at the panels for at least two seeds of every affected pattern in the browser before calling the change done.

## Copyright rule

The Wasserman & Whipp textbook is copyrighted. Use it to ground numbers, and cite it by chapter, table or section. Never paste its text, case data, tables or figures into this repository, into commit messages, or into prompts sent to an external service. Write teaching text in your own words.

## Writing rules for on-screen text

Open on physiology, name each variable with its abbreviated unit, keep one formal register, and keep numbers in tables and figures rather than prose. The teaching paragraphs in `src/core/key.js` explain mechanisms (what limits, how it shows, which panels) in two to five sentences.

## Working as a team of models

Recommended roles: an orchestrator plans a change and splits it along the module boundaries above; workers each own one module or pattern per change; a scientific reviewer checks physiology against `docs/REVIEW.md` before merge. Keep pull requests to one concern. A worker that needs to change a module it does not own says so in the pull request instead of editing it. Record accepted and rejected reviewer findings in the pull request description.

## Code graph (Graphify)

The repository is set up for Graphify (https://github.com/Graphify-Labs/graphify, Apache-2.0), which builds a local code graph with tree-sitter and no language model for code. Install it with `uv tool install graphifyy` or `pipx install graphifyy` (the PyPI name has two y's), then run `npm run graph` (`graphify update .`) to write `graphify-out/` (git-ignored, rebuilt locally because it goes stale with every commit). Query it with `graphify query "<question>"`, `graphify explain "buildCase"` or read `graphify-out/GRAPH_REPORT.md`. Do not run Graphify's semantic pass on any copyrighted reference material.

## Checks before every commit

`npm test` and `npm run build`. For UI changes, also open the page and look at all nine panels for each pattern.
