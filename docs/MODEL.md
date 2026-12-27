# Model

A case is generated in five steps, each in its own module. Nothing downstream reads anything upstream except through the documented outputs, so each step can be reviewed alone.

| Step | Module | Input | Output |
| --- | --- | --- | --- |
| 1. Descriptor and draws | `src/core/case.js`, `src/core/prng.js` | `{ v, seed, pattern? }` | demographics, predicted values, model parameters |
| 2. Continuous physiology | `src/core/model.js` | parameters, ramp rate | per-second series and event times |
| 3. Breath sampling | `src/core/breaths.js` | series, noise stream | breath list |
| 4. Laboratory summary | `src/core/analysis.js` | breaths only | peak values, slopes, anaerobic threshold by V-slope |
| 5. Key | `src/core/key.js` | summary, demographics, pattern | interpretation steps and answers |

## Protocol

Three minutes of rest on the mouthpiece, three minutes of unloaded cycling, a ramp, and two minutes of recovery. The ramp rate is the multiple of 5 W/min that brings the ramp phase closest to 10 min (W6e-C7-WR recommends 6 to 12 min).

## Equations (step 2)

**VO2.** Demand at rest is the resting VO2 (3.5 mL/kg/min ± 10%). During unloaded cycling it is the unloaded cost (WW-1975-UNL). On the ramp it rises at `slopeBelow` until VO2 itself reaches the anaerobic threshold and at `slopeAbove` after it. VO2 lags the demand, so this happens at a higher work rate than the steady-state relation gives. Demand is passed through a smooth minimum with the patient's VO2 capacity `cap`, and VO2 follows it with a first-order lag `tauO2`. The test ends when demand exceeds capacity by 0.6 min of ramp (symptom limitation after the plateau), when ventilatory demand exceeds the mechanical ceiling for 25 s, or at one of the events below.

**VCO2.** Aerobic VCO2 is linear in the VO2 demand with slope `s1` (0.94 to 1.02) and an intercept that sets resting R, and follows it with a lag of 1.25 × `tauO2`, which stands in for CO2 storage. CO2 from bicarbonate buffering is `kx × (max(0, VO2 − VO2 at the anaerobic threshold) + 0.6 × deficit)`, where the deficit is the energy demand at normal efficiency that O2 delivery does not meet. Both terms start at zero at the anaerobic threshold and act without a delay. Predicted anaerobic thresholds are themselves measured from gas exchange (W6e-T7.6), so the model's value is the VO2 at which VCO2 leaves its lower slope at the mouth. Up to generator version 6 this CO2 had an extra 25-s lag, and the deficit began before VO2 reached the anaerobic threshold, so the visible break did not sit at the model's own value. This produces the V-slope break at the anaerobic threshold and a higher RER in patients whose ΔVO2/ΔWR is shallow. Buffering CO2 decays with a 90-s time constant in recovery, so RER rises after exercise as it does in real tests.

**VE.** `VE = 863 × VCO2 / (PaCO2 × (1 − VD/VT))` (W6e-C7-VEQ). `VD = 0.13 L + 0.06 × VT + vdAlv × VT`: an anatomic term that grows with VT and an alveolar term for high V/Q units (W6e-C7-VD). In pulmonary vascular disease the alveolar term rises linearly from `vdAlv` at rest to `vdAlv + vdAlvRise` at capacity (SUN-2001). PaCO2 holds `paco2Rest` at rest, moves to `paco2Ex` over the first minute of exercise, stays there through isocapnic buffering (with `paco2Progressive`, it instead moves from `paco2Rest` to `paco2Ex` in proportion to the VO2 range used), and falls by `rcpDrop` between the respiratory compensation point and capacity. When the demanded VE exceeds the ceiling `veCap`, VE is capped and PaCO2 rises.

**Breathing pattern.** VT rises from resting VT toward a plateau of `vtMaxFracVC × FVC`, never above 90% of the dynamic IC. The dynamic IC falls by `dhPer10` L per 10 L/min of extra VE (dynamic hyperinflation). f = VE / VT.

**End-tidal gases.** `PETCO2 = (PaCO2 − 2.5 + 6.5 × w) × (1 − dilution)`, where w rises from 0 at resting VCO2 to 1 at 2.5 L/min (the normal P(a − ET)CO2 swing, W6e-C7-PCO2) and the dilution is `0.6 × alveolar VD/VT / (1 − anatomic VD/VT)`, using the current alveolar term, the share of each breath that comes from unperfused alveoli. PETO2 follows from the alveolar gas equation with the current R and FIO2 0.2093 at 760 mmHg.

**HR.** Without an O2 pulse plateau, HR is linear in VO2 from (resting VO2, `hrRest`) to (`cap`, `hrPeak`), which gives a curvilinear O2 pulse that approaches its peak (W6e-C7-O2P). With a plateau, HR is linear up to the plateau VO2 and then rises with VO2 / O2 pulse, holding the O2 pulse almost flat: stroke volume no longer rises.

**SpO2.** Falls by `spo2Drop` points at capacity, with an exponent of 1.4 so that desaturation appears in the second half of exercise.

In obesity `spo2Drop` is negative, and the rise follows an exponent of 0.6, so most of it comes early.

**Events on the ramp.** Three patterns carry one event, placed by VO2 between the anaerobic threshold and capacity.

- *Early stop* (`vo2Stop`): the patient stops at this VO2, but not before 160 s of ramp. The ramp rate is chosen first for the full effort.
- *Myocardial ischemia* (`vo2Isch`): demand rises at `slopeIsch` from this point, HR is VO2 divided by the O2 pulse at onset (which falls by `o2pFall` over `ischMin`), and the test ends `ischMin` after onset. The unmet energy demand adds buffering CO2, as above, so VCO2 keeps rising. The respiratory compensation point is placed below the highest VO2 that can still be reached.
- *Right-to-left shunt* (`vo2Shunt`): a fraction `shunt` of cardiac output passes the lungs, opening over 20 s and closing in recovery with a time constant of 45 s. Arterial blood is a mixture of pulmonary capillary and mixed venous blood. For PaCO2 to stay at its set point, capillary PCO2 must fall to `(PaCO2 − shunt × PvCO2) / (1 − shunt)`, and PETCO2 follows it. The extra VE appears in the VE equation as dead space, as it does when VD/VT is calculated from PaCO2. SpO2 is mixed in the same way. The venous values run from PaCO2 + 6 to PaCO2 + 26 mmHg and from 68 to 30% saturation between rest and capacity (teaching choices). VCO2 steps up by `shuntCo2 × shunt`.

**Oscillatory ventilation.** In heart failure cases that carry it, VE is modulated by ±`eovAmp` with a 60- to 90-s period, fading as work rises.

## Breath sampling (step 3)

Breath duration is 60 / f with 8% jitter (16% at rest). Each breath draws a tidal volume error and applies it to VE, VO2 and VCO2 together (with smaller independent errors), so ratios scatter less than absolute values, as in real breath-by-breath data.

## Laboratory summary (step 4)

Peak values are 30-s averages at end exercise (W6e-C6-PEAK). ΔVO2/ΔWR is the regression of 10-s bins on work rate from 1 min into the ramp. The anaerobic threshold comes from a modified V-slope (BEAVER-1986, SUE-1988) on the 10-s bins of the ramp: `VCO2 = a + s1 × VO2 + c × max(0, t − tAT)`, weighted by 1 / VCO2, with VO2 smoothed by a local linear fit (±40 s). The lower slope `s1` is held near 1 (prior SD 0.05) because VCO2 rises about one for one with VO2 while metabolism is aerobic. The break is placed in time, because VO2 may barely rise near the end of a test limited by O2 transport. `tAT` is searched every 5 s from 1 min into the ramp to 1 min before its end, and accepted if `n × ln(SSE line / SSE break) > 10`; otherwise the anaerobic threshold is not determined. The fit uses the whole ramp. A laboratory usually leaves out the data after the respiratory compensation point, because hyperventilation then adds CO2; the model has no such added CO2, and in simulation leaving those data out placed the break less accurately.

The respiratory compensation point is the time after the anaerobic threshold at which VE/VCO2 turns up and PETCO2 starts to fall together (BEAVER-1986, KEIR-2022). From the anaerobic threshold to end exercise, VE/VCO2 and PETCO2 (10-s bins) are each regressed on time with one shared break, which must lie at least 1 min after the anaerobic threshold and 30 s before the end. VE/VCO2 must rise and PETCO2 must fall after the break. The point is accepted if `n × [ln(SSE line / SSE break) for VE/VCO2 + the same for PETCO2] > 8`, where n is the number of bins; the cut of 8 was chosen on simulated cases, not patients. A VD/VT that rises or a PaCO2 that falls steadily with work, as in pulmonary vascular disease, is fitted by a straight line and gives no point. Without an anaerobic threshold the point is not determined.

An abrupt jump is not respiratory compensation. The same bins are also fitted with a line that has a step. If VE/VCO2 steps up by at least 2.5, PETCO2 steps down by at least 1.5 mmHg and SpO2 steps down by at least 3 points at one time, and the step fits better than a change in slope by an evidence margin of 5, the summary reports a jump and no respiratory compensation point. VCO2 jumps at the same moment, so the V-slope is fitted again on the data before it, as is the VE vs VCO2 slope. In the 300 test seeds the rule found 99.7% of shunts and gave no false jump in any other pattern. The limits were chosen on simulated cases.

`case.js` then compares the detected point with the model's own time of respiratory compensation. If they differ by more than 1 min, or the model never reached it, the point is reported as not determined. The model's time is never shown in its place, because the test often ends before compensation is visible in the panels. The laboratory summary itself still uses only the breaths.

If breath noise puts the detected anaerobic threshold more than 1 min from the model's, `case.js` draws the breath noise again (at most five times). This selects tests that can be read correctly; it never shows the model's value or changes the fit.

## Accuracy on simulated tests

Each cell gives the version 6 result, then the version 7 result, on the first breath draw and before the checks in `case.js`. Version 7 was scored on 300 seeds per pattern that were not used for tuning (3300000 onward), version 6 on 300 other seeds (500000 onward). The next four patterns were added in version 8 and the last four in version 9; they have one result each, on the version 7 seeds. Chronotropic insufficiency straddles the lower limit on purpose, so 45% of its tests are within 2 points of it.

| Pattern | Anaerobic threshold > 1 min off, % of marked | Not determined, % of tests | Low or normal differs from the model, % of marked |
| --- | --- | --- | --- |
| normal | 5, 0 | 0, 0 | 0, 0 |
| heart_failure | 26, 0 | 15, 0 | 7, 2 |
| pah | 23, 0 | 13, 0 | 6, 1 |
| copd_dh | 23, 0 | 34, 25 | 18, 4 |
| ild | 16, 0 | 5, 0 | 6, 3 |
| deconditioning | 18, 0 | 7, 0 | 26, 2 |
| chest_wall | 0 | 2 | 0 |
| anemia | 0 | 0 | 3 |
| chronotropic | 0 | 0 | 15 |
| hyperventilation | 0 | 0 | 0 |
| incomplete_effort | 0 | 98 | 0 |
| obesity | 0 | 0 | 0 |
| ischemia | 0 | 0 | 2 |
| shunt | 0 | 0 | 2 |

Percentages are rounded. The remaining disagreements between low and normal lie close to the lower limit, where 1 to 2 points of measurement error change the answer. The key therefore accepts both answers within 2 points of the limit, about 9% of deconditioning tests, 8% of heart failure and PAH, 17% of ischemia, 18% of ILD and 21% of COPD. Expert readers differ by more than that (KACZMAREK-2019). Version 7 also draws the anaerobic threshold in deconditioning clearly below its limit and lets it lie as little as 60 mL/min above unloaded VO2 (120 before), because the old floor lifted many heart failure, PAH and deconditioning cases into the normal range.

With 1.5 times the breath noise, at most 2% of marked anaerobic thresholds are more than 1 min off. The respiratory compensation rule is unchanged. Before the check in `case.js` it places the point within 1 min in all normal and deconditioning tests, 65% of heart failure, 82% of PAH, 50% of ILD, 80% of ischemia, 70% of obesity and no COPD, incomplete effort or shunt tests, and more than 1 min off in 0 to 9%. Those wrong marks are reported as not determined.

These figures describe agreement with this model, whose breaks are sharp and whose noise is random from breath to breath. They are not the accuracy to expect in patients, where software and expert readers disagree far more (KACZMAREK-2019).

## Patterns the panels cannot separate

Some conditions give the same gas exchange, and the key says so instead of naming a false difference. Without Hb, anemia and deconditioning are confused in about a quarter of simulated cases by a classifier given every other summary value; with Hb they separate completely. Primary hyperventilation is separated from pulmonary arterial hypertension here by O2 pulse, ΔVO2/ΔWR and usually SpO2, but early pulmonary vascular disease and chronic metabolic acidosis would need arterial blood gases. Chronotropic insufficiency from sinus node disease and from a beta-adrenergic blocker are one pattern. A test that stops early cannot show what a longer one would, so incomplete effort does not exclude disease. A shallow ΔVO2/ΔWR with a flat O2 pulse also occurs in heart failure; here ischemia is told apart by a normal anaerobic threshold and a clear moment of change, which patients do not always show. Obesity often comes with deconditioning, sleep-disordered breathing or heart failure, which are not combined here. The clean separation of the other patterns reflects their ranges, not the overlap seen in patients.

## Known simplifications

No phase I cardiodynamic step in VO2, no arterial blood gases, no blood pressure or ECG (so ischemia is seen only through gas exchange and HR), no overshoot of the O2 pulse in recovery after ischemia, no change in PaO2 or PaCO2 at the moment a shunt opens other than the rules above, no treadmill, a single FIO2 and barometric pressure, no washout of CO2 stores during hyperventilation (so resting RER stays normal), no erratic breathing pattern (including in poor effort), no added O2 cost of breathing with a stiff chest wall, an indirect MVV in every pattern, no abrupt HR ceiling (HR rises linearly with VO2 unless the O2 pulse plateaus), and no technical artifacts (leaks, swallowing, coughing). These are candidates for later milestones.
