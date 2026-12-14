# CPET Sim

Simulated breath-by-breath cardiopulmonary exercise tests for interpretation practice. Each case is generated from a small physiological model, drawn in the Wasserman 6e nine-panel layout with one dot per breath, and comes with a summary table and a step-by-step interpretation that is revealed after the learner commits to each answer.

This is an uncalibrated educational tool built from published reference values. The cases are synthetic and contain no patient data. It must not be used for clinical decisions.

## Patterns

Normal response, heart failure with reduced ejection fraction, pulmonary arterial hypertension, COPD with dynamic hyperinflation, and deconditioning. Interstitial lung disease, myopathy, obesity, poor effort, hyperventilation and mixed patterns are planned.

## Run locally

Install Node.js 22 or newer, then:

```sh
npm test
npm start
```

Open http://127.0.0.1:5173. A case link such as `?case=1-123456` hides the pattern; `?case=1-123456-heart_failure` fixes it for practice. `npm run check` prints how often each pattern produces each finding across many seeds.

## For contributors and coding agents

Read `AGENTS.md` first. The model is described in `docs/MODEL.md`, the reasons for each parameter range in `docs/PARAMETERS.md`, the generated ranges in `docs/PARAMETER-RANGES.md`, the sources in `docs/SOURCES.md`, and the scientific review checklist in `docs/REVIEW.md`.

## License

MIT. Reference equations are cited in `docs/SOURCES.md`; no copyrighted text, case data or figures are included.
