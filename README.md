# CPET Sim

Simulated breath-by-breath cardiopulmonary exercise tests for interpretation practice. Each case is generated from a small physiological model, drawn in the Wasserman 6e nine-panel layout (10-s averages by default, or one dot per breath), and comes with a summary table and a step-by-step interpretation that is revealed after the learner commits to each answer.

This is an uncalibrated educational tool built from published reference values. The cases are synthetic and contain no patient data. It must not be used for clinical decisions.

## Patterns

Normal response, heart failure with reduced ejection fraction, pulmonary arterial hypertension, COPD with dynamic hyperinflation, interstitial lung disease, deconditioning, chest wall restriction, anemia, chronotropic insufficiency, primary hyperventilation, incomplete effort, obesity, exercise-induced myocardial ischemia, and pulmonary vascular disease with an exercise right-to-left shunt. Every case first asks whether the effort was maximal. Peripheral arterial disease, myopathy and mixed patterns are planned.

## Display options

The nine panels can be drawn in the Wasserman 6e order (default), in the same order with laboratory printout additions (WR on more panels, breathing reserve, and breathing frequency lines), in the older nine-panel order (against time or against VO2 and WR), or in a custom order chosen panel by panel and saved in the browser. Points are 10-s averages by default, as on most laboratory printouts, and can be switched to every breath, an 8-breath rolling average, or 20- or 30-s averages. Shaded normal ranges and the measured slopes (ΔVO2/ΔWR, VE vs VCO2 slope, V-slope segments after reveal) can be switched on and off, and a laboratory-style report gives rest, anaerobic threshold and peak values with predicted values and GLI Global 2022 spirometry.

## Run locally

Install Node.js 22 or newer, then:

```sh
npm test
npm start
```

Open http://127.0.0.1:5173. A case link such as `?case=9-123456` hides the pattern; `?case=9-123456-heart_failure` fixes it for practice. `npm run check` prints how often each pattern produces each finding across many seeds.

## For contributors and coding agents

Read `AGENTS.md` first. The model is described in `docs/MODEL.md`, the reasons for each parameter range in `docs/PARAMETERS.md`, the generated ranges in `docs/PARAMETER-RANGES.md`, the sources in `docs/SOURCES.md`, and the scientific review checklist in `docs/REVIEW.md`.

## License

MIT. Reference equations are cited in `docs/SOURCES.md`; no copyrighted text, case data or figures are included.
