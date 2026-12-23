/**
 * Interpretation key. Each step's answer is a deterministic function of the summary measurements
 * and the limits in src/core/reference.js, so the key always agrees with what the learner can see.
 * The final question (the pattern) is the case's ground truth.
 */
import { LIMITS, anaerobicThresholdPctPred, veVco2Nadir as veNadirRef } from './reference.js';
import { PATTERNS, PATTERN_IDS } from './patterns.js';

/**
 * @typedef {object} Step
 * @property {string} id
 * @property {string} question
 * @property {{value:string,label:string}[]} options
 * @property {string} answer   option value
 * @property {string[]} [accept] every accepted option when the finding is too close to its limit to call
 * @property {string} because  short reason built from the case's numbers
 * @property {number[]} panels which of the nine panels show it
 */

const f0 = (x) => Math.round(x).toString();
const f1 = (x) => x.toFixed(1);

/** Whether an answer matches the key, counting both sides of a borderline finding. */
export const isCorrect = (step, value) => (step.accept ?? [step.answer]).includes(value);

/** @returns {Step[]} */
export function buildKey(c) {
  const m = c.summary, d = c.demographics;
  const steps = [];

  const peakLow = m.peakVO2Pct < LIMITS.peakVO2LlnPct.value;
  steps.push({
    id: 'peak', panels: [1, 3],
    question: 'Is peak VO2 reduced?',
    options: [{ value: 'normal', label: 'Normal' }, { value: 'reduced', label: 'Reduced' }],
    answer: peakLow ? 'reduced' : 'normal',
    because: `Peak VO2 ${f0(m.peakVO2)} mL/min is ${f0(m.peakVO2Pct)}% of predicted; the lower limit used is ${LIMITS.peakVO2LlnPct.value}%. Peak RER ${m.peakRER.toFixed(2)}.`,
  });

  const atRef = anaerobicThresholdPctPred(d);
  let atAns, atWhy, atAccept;
  if (m.atVO2 == null) {
    atAns = 'nd';
    atWhy = 'The VCO2 vs VO2 relation (panel 3) shows no clear change in slope before the test ended, so the anaerobic threshold cannot be determined.';
  } else {
    atAns = m.atPctPred < atRef.lln ? 'low' : 'normal';
    atWhy = `V-slope break at VO2 ${f0(m.atVO2)} mL/min, ${f0(m.atPctPred)}% of predicted peak VO2; the lower limit for age ${d.age} is ${f0(atRef.lln)}%.`;
    if (Math.abs(m.atPctPred - atRef.lln) <= LIMITS.atBorderlinePct.value) {
      atAccept = ['normal', 'low'];
      atWhy += ' This is borderline: the difference from the lower limit is within the error of the method, so both low and normal are accepted.';
    }
  }
  steps.push({
    id: 'at', panels: [3, 4, 7],
    question: 'Where is the anaerobic threshold?',
    options: [{ value: 'normal', label: 'Normal' }, { value: 'low', label: 'Low' }, { value: 'nd', label: 'Not determined' }],
    answer: atAns, accept: atAccept, because: atWhy,
  });

  const brLow = m.breathingReserve < LIMITS.breathingReserveLowL.value || m.breathingReservePct < LIMITS.breathingReserveLowPct.value;
  steps.push({
    id: 'br', panels: [5, 9],
    question: 'Is the breathing reserve low?',
    options: [{ value: 'normal', label: 'Normal' }, { value: 'low', label: 'Low' }],
    answer: brLow ? 'low' : 'normal',
    because: `Peak VE ${f0(m.peakVE)} L/min against MVV ${f0(m.mvv)} L/min: breathing reserve ${f0(m.breathingReserve)} L/min (${f0(m.breathingReservePct)}%). Low is < 15 L/min or < 20% of MVV.`,
  });

  const veRef = veNadirRef(d);
  const veHigh = m.veVco2Nadir > veRef.uln;
  steps.push({
    id: 'veq', panels: [4, 6],
    question: 'Is ventilatory efficiency abnormal (VE/VCO2)?',
    options: [{ value: 'normal', label: 'Normal' }, { value: 'high', label: 'Elevated' }],
    answer: veHigh ? 'high' : 'normal',
    because: `Lowest VE/VCO2 ${f1(m.veVco2Nadir)} (upper limit ${f1(veRef.uln)} for this age and height); VE vs VCO2 slope ${f1(m.veVco2Slope)}.`,
  });

  const o2pLow = m.peakO2PulsePct < LIMITS.o2PulseLowPct.value;
  steps.push({
    id: 'o2p', panels: [2, 3],
    question: 'Is the peak O2 pulse reduced?',
    options: [{ value: 'normal', label: 'Normal' }, { value: 'reduced', label: 'Reduced' }],
    answer: o2pLow ? 'reduced' : 'normal',
    because: `Peak O2 pulse ${f1(m.peakO2Pulse)} mL/beat, ${f0(m.peakO2PulsePct)}% of predicted. Peak HR ${f0(m.peakHR)} beats/min, heart rate reserve ${f0(m.hrReserve)} beats/min.`,
  });

  const desat = m.spo2Rest - m.spo2Min >= LIMITS.spo2DropSignificant.value;
  steps.push({
    id: 'spo2', panels: [7],
    question: 'Does SpO2 fall with exercise?',
    options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }],
    answer: desat ? 'yes' : 'no',
    because: `SpO2 ${m.spo2Rest}% at rest and ${m.spo2Min}% at its lowest during exercise.`,
  });

  steps.push({
    id: 'pattern', panels: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    question: 'Which pattern best explains the test?',
    options: PATTERN_IDS.map((id) => ({ value: id, label: PATTERNS[id].label })),
    answer: c.pattern,
    because: PATTERN_TEACHING[c.pattern],
  });
  return steps;
}

/** One-paragraph physiological explanation per pattern, written for this project. */
export const PATTERN_TEACHING = Object.freeze({
  normal: 'Peak VO2, the anaerobic threshold, ΔVO2/ΔWR, O2 pulse, breathing reserve and ventilatory efficiency are all within reference limits, and peak RER above 1.1 with a small heart rate reserve shows a maximal effort. The test ended with leg fatigue after a normal cardiovascular response.',
  heart_failure: 'Stroke volume cannot rise normally, so the O2 pulse flattens early (panel 2) and heart rate climbs steeply against VO2 (panel 3). O2 delivery falls behind demand: the anaerobic threshold is early and ΔVO2/ΔWR becomes shallow above it (panel 1). High VE/VCO2 (panels 4 and 6) reflects poorly perfused, ventilated lung and heightened chemosensitivity. Breathing reserve stays ample and SpO2 does not fall, which separates this from lung disease. Oscillatory ventilation at low work rates, when present, adds weight to the diagnosis.',
  pah: 'The obliterated pulmonary vascular bed limits the rise in cardiac output, so the O2 pulse plateaus, the anaerobic threshold is low and ΔVO2/ΔWR is shallow, much as in heart failure. Gas exchange sets pulmonary vascular disease apart. Lung units that are ventilated but poorly perfused fail to recruit, so VD/VT stays high, VE/VCO2 is high and barely falls from rest (panels 4 and 6). Together with hyperventilation, this makes PETCO2 low at rest and falling during exercise (panel 7), where heart failure shows a PETCO2 that rises. Resting SpO2 is often normal, but SpO2 usually falls during exercise out of proportion to the work, and breathing reserve remains adequate.',
  copd_dh: 'Ventilation, not the circulation, ends the test. Peak VE approaches the MVV, so breathing reserve is exhausted (panels 5 and 9), and tidal volume stops rising early as end-expiratory lung volume climbs (dynamic hyperinflation). Heart rate reserve is large because the heart is never pushed to its limit, while the anaerobic threshold, when it can be found, is normal or only modestly low. PETCO2 may rise near the end as VE cannot keep pace with VCO2.',
  ild: 'In a small, stiff lung VT levels off early near the IC, and further VE comes from breathing frequency, which often exceeds 50 breaths/min (panel 9). Destroyed capillary bed and uneven ventilation keep VD/VT high, so VE/VCO2 is elevated (panels 4 and 6), while a shortened capillary transit time usually makes SpO2 fall as work rises (panel 7). The same capillary loss can restrain cardiac output, which lowers the O2 pulse and often the anaerobic threshold (panels 2 and 3). Breathing reserve is low in many patients but may be preserved when gas exchange or the circulation ends the test first. FEV1/FVC is normal or high and the IC holds steady during exercise, which separates this from COPD with dynamic hyperinflation; the low FVC and rapid shallow breathing separate it from pulmonary arterial hypertension.',
  deconditioning: 'O2 transport and the lungs are intact but the muscles have lost oxidative capacity and the heart has lost stroke volume reserve from inactivity. Peak VO2 is mildly reduced with a low-normal anaerobic threshold, heart rate reaches its predicted peak at a low work rate, and the O2 pulse is reduced but keeps rising. ΔVO2/ΔWR, VE/VCO2, breathing reserve and SpO2 are normal, which separates this from heart failure and lung disease.',
});
