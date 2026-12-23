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

**VO2.** Demand at rest is the resting VO2 (3.5 mL/kg/min ± 10%). During unloaded cycling it is the unloaded cost (WW-1975-UNL). On the ramp it rises at `slopeBelow` until the anaerobic threshold and at `slopeAbove` after it. Demand is passed through a smooth minimum with the patient's VO2 capacity `cap`, and VO2 follows it with a first-order lag `tauO2`. The test ends when demand exceeds capacity by 0.6 min of ramp (symptom limitation after the plateau) or when ventilatory demand exceeds the mechanical ceiling for 25 s.

**VCO2.** Aerobic VCO2 is linear in the VO2 demand with slope `s1` (0.94 to 1.02) and an intercept that sets resting R, and follows it with a lag of 1.25 × `tauO2`, which stands in for CO2 storage. CO2 from bicarbonate buffering is `kx × (max(0, VO2 − VO2 at the anaerobic threshold) + 0.6 × deficit)`, where the deficit is the energy demand at normal efficiency that O2 delivery does not meet. This produces the V-slope break at the anaerobic threshold and a higher RER in patients whose ΔVO2/ΔWR is shallow. Buffering CO2 decays with a 90-s time constant in recovery, so RER rises after exercise as it does in real tests.

**VE.** `VE = 863 × VCO2 / (PaCO2 × (1 − VD/VT))` (W6e-C7-VEQ). `VD = 0.13 L + 0.06 × VT + vdAlv × VT`: an anatomic term that grows with VT and an alveolar term for high V/Q units (W6e-C7-VD). In pulmonary vascular disease the alveolar term rises linearly from `vdAlv` at rest to `vdAlv + vdAlvRise` at capacity (SUN-2001). PaCO2 holds `paco2Rest` at rest, moves to `paco2Ex` over the first minute of exercise, stays there through isocapnic buffering (with `paco2Progressive`, it instead moves from `paco2Rest` to `paco2Ex` in proportion to the VO2 range used), and falls by `rcpDrop` between the respiratory compensation point and capacity. When the demanded VE exceeds the ceiling `veCap`, VE is capped and PaCO2 rises.

**Breathing pattern.** VT rises from resting VT toward a plateau of `vtMaxFracVC × FVC`, never above 90% of the dynamic IC. The dynamic IC falls by `dhPer10` L per 10 L/min of extra VE (dynamic hyperinflation). f = VE / VT.

**End-tidal gases.** `PETCO2 = (PaCO2 − 2.5 + 6.5 × w) × (1 − dilution)`, where w rises from 0 at resting VCO2 to 1 at 2.5 L/min (the normal P(a − ET)CO2 swing, W6e-C7-PCO2) and the dilution is `0.6 × alveolar VD/VT / (1 − anatomic VD/VT)`, using the current alveolar term, the share of each breath that comes from unperfused alveoli. PETO2 follows from the alveolar gas equation with the current R and FIO2 0.2093 at 760 mmHg.

**HR.** Without an O2 pulse plateau, HR is linear in VO2 from (resting VO2, `hrRest`) to (`cap`, `hrPeak`), which gives a curvilinear O2 pulse that approaches its peak (W6e-C7-O2P). With a plateau, HR is linear up to the plateau VO2 and then rises with VO2 / O2 pulse, holding the O2 pulse almost flat: stroke volume no longer rises.

**SpO2.** Falls by `spo2Drop` points at capacity, with an exponent of 1.4 so that desaturation appears in the second half of exercise.

**Oscillatory ventilation.** In heart failure cases that carry it, VE is modulated by ±`eovAmp` with a 60- to 90-s period, fading as work rises.

## Breath sampling (step 3)

Breath duration is 60 / f with 8% jitter (16% at rest). Each breath draws a tidal volume error and applies it to VE, VO2 and VCO2 together (with smaller independent errors), so ratios scatter less than absolute values, as in real breath-by-breath data.

## Laboratory summary (step 4)

Peak values are 30-s averages at end exercise (W6e-C6-PEAK). ΔVO2/ΔWR is the regression of 10-s bins on work rate from 1 min into the ramp. The anaerobic threshold is the break of a two-segment regression of VCO2 on VO2 (20-s bins from the last minute of unloaded cycling), accepted only if the lower slope is 0.7 to 1.25, the upper slope is at least 0.15 steeper, and the break lies within the middle 80% of the VO2 range; otherwise it is reported as not determined. The fit uses the whole ramp. A laboratory usually leaves out the data after the respiratory compensation point, because hyperventilation then adds CO2; the model has no such added CO2, and in simulation leaving those data out placed the break less accurately.

The respiratory compensation point is the time after the anaerobic threshold at which VE/VCO2 turns up and PETCO2 starts to fall together (BEAVER-1986, KEIR-2022). From the anaerobic threshold to end exercise, VE/VCO2 and PETCO2 (10-s bins) are each regressed on time with one shared break, which must lie at least 1 min after the anaerobic threshold and 30 s before the end. VE/VCO2 must rise and PETCO2 must fall after the break. The point is accepted if `n × [ln(SSE line / SSE break) for VE/VCO2 + the same for PETCO2] > 8`, where n is the number of bins; the cut of 8 was chosen on simulated cases, not patients. A VD/VT that rises or a PaCO2 that falls steadily with work, as in pulmonary vascular disease, is fitted by a straight line and gives no point. Without an anaerobic threshold the point is not determined.

`case.js` then compares the detected point with the model's own time of respiratory compensation. If they differ by more than 1 min, or the model never reached it, the point is reported as not determined. The model's time is never shown in its place, because the test often ends before compensation is visible in the panels. The laboratory summary itself still uses only the breaths.

## Known simplifications

No phase I cardiodynamic step in VO2, no arterial blood gases, no blood pressure or ECG, no treadmill, a single FIO2 and barometric pressure, and no technical artifacts (leaks, swallowing, coughing). These are candidates for later milestones.
