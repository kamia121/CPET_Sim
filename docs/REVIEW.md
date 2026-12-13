# Scientific review checklist

For the reviewer of physiology and teaching content (planned: Gemini). Review a change against the items that apply and report each finding with a file, a line and a source id. Mark each finding as must-fix (wrong physiology or wrong key), should-fix (implausible magnitude or misleading teaching text) or note.

1. **Sources.** Every new or changed number has a source id in `docs/SOURCES.md` with a locator, and its status is honest. Check `recalled` entries against the primary source when you can and change them to `read` with the date.
2. **Magnitudes.** Run `npm run check` and compare the medians per pattern with published ranges: peak VO2 % predicted, anaerobic threshold % predicted peak VO2, ΔVO2/ΔWR, lowest VE/VCO2, breathing reserve, O2 pulse % predicted, peak RER, HR reserve.
3. **Panels.** For two seeds of each changed pattern, the nine panels show the features the teaching text claims (for example a flattening O2 pulse in panel 2 for heart failure, a falling IC in panel 9 for COPD with dynamic hyperinflation).
4. **Key.** Each step's answer follows from the summary table and the limits in `src/core/reference.js`; the explanation names the right panels.
5. **Distinctions.** Patterns that should be separable (heart failure versus pulmonary vascular disease, deconditioning versus heart failure, COPD versus restrictive disease) remain separable on the variables a fellow would use.
6. **Wording.** "Anaerobic threshold", never a bare "threshold"; abbreviated units on screen; no text copied from a textbook.
7. **Limits of the model.** Flag any teaching claim the model cannot actually produce (see "Known simplifications" in `docs/MODEL.md`).
