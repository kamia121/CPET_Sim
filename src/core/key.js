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

  // Effort comes first: a submaximal test shows the VO2 the patient reached, not the patient's capacity.
  const brLow = m.breathingReserve < LIMITS.breathingReserveLowL.value || m.breathingReservePct < LIMITS.breathingReserveLowPct.value;
  const hrrHigh = Math.round(m.hrReserve) > LIMITS.hrReserveHigh.value;
  const rer = Number(m.peakRER.toFixed(2));
  const maximal = rer >= LIMITS.peakRerAdequate.value || brLow || !hrrHigh;
  const effortUnclear = !maximal && rer >= LIMITS.peakRerMinimum.value;
  const effortFacts = `Peak RER ${m.peakRER.toFixed(2)}, heart rate reserve ${f0(m.hrReserve)} beats/min, breathing reserve ${f0(m.breathingReservePct)}% of MVV.`;
  steps.push({
    id: 'effort', panels: [2, 5, 8],
    question: 'Was the effort maximal?',
    options: [{ value: 'maximal', label: 'Yes, maximal' }, { value: 'submaximal', label: 'No, submaximal' }],
    answer: maximal ? 'maximal' : 'submaximal', accept: effortUnclear ? ['submaximal', 'maximal'] : undefined,
    because: `${effortFacts} Maximal here means a peak RER of at least ${LIMITS.peakRerAdequate.value}, a heart rate reserve of at most ${LIMITS.hrReserveHigh.value} beats/min or a low breathing reserve. ${
      rer < LIMITS.peakRerAdequate.value && brLow ? 'Peak RER is low, but the patient reached the ventilatory limit, so the low RER does not mean poor effort.'
        : effortUnclear ? 'None is met, but the peak RER is close to its limit, so both answers are accepted.'
          : maximal ? '' : 'None is met, so peak VO2, peak HR and peak O2 pulse show how far the patient went and not what the patient can do.'}`.trim(),
  });

  const peakLow = m.peakVO2Pct < LIMITS.peakVO2LlnPct.value;
  steps.push({
    id: 'peak', panels: [1, 3],
    question: 'Is peak VO2 reduced?',
    options: [{ value: 'normal', label: 'Normal' }, { value: 'reduced', label: 'Reduced' }],
    answer: peakLow ? 'reduced' : 'normal',
    because: `Peak VO2 ${f0(m.peakVO2)} mL/min is ${f0(m.peakVO2Pct)}% of predicted; the lower limit used is ${LIMITS.peakVO2LlnPct.value}%. ${maximal ? '' : effortUnclear ? 'Effort was borderline, so the true capacity may be higher.' : 'Effort was submaximal, so this is the value reached and not the capacity.'}`.trim(),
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

  steps.push({
    id: 'hrr', panels: [2, 3],
    question: `Does a large heart rate reserve (peak HR > ${LIMITS.hrReserveHigh.value} beats/min below predicted) remain at peak exercise?`,
    options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }],
    answer: hrrHigh ? 'yes' : 'no',
    because: `Peak HR ${f0(m.peakHR)} beats/min, ${f0(m.peakHRPct)}% of predicted: heart rate reserve ${f0(m.hrReserve)} beats/min; large is > ${LIMITS.hrReserveHigh.value} beats/min.`,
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
  heart_failure: 'Stroke volume cannot rise normally, so the O2 pulse flattens early (panel 2) and heart rate climbs steeply against VO2 (panel 3). O2 delivery falls behind demand: the anaerobic threshold is early and ΔVO2/ΔWR becomes shallow above it (panel 1). High VE/VCO2 (panels 4 and 6) reflects poorly perfused, ventilated lung and heightened chemosensitivity. Breathing reserve is usually preserved and SpO2 typically does not fall, which argues against advanced lung disease, although mild lung disease can share both features. Oscillatory ventilation at low work rates, when present, adds weight to the diagnosis. A beta-adrenergic blocker lowers peak HR and can make the O2 pulse look less reduced; without heart failure, the O2 pulse on such a drug keeps rising to a normal or high value.',
  pah: 'The obliterated pulmonary vascular bed limits the rise in cardiac output, so the O2 pulse plateaus, the anaerobic threshold is low and ΔVO2/ΔWR is shallow, much as in heart failure. Gas exchange sets pulmonary vascular disease apart. Pulmonary vessels fail to recruit during exercise and leave ventilated lung units poorly perfused, so VD/VT stays high and VE/VCO2 is high and barely falls from rest (panels 4 and 6). Together with hyperventilation, this makes PETCO2 low at rest and falling during exercise (panel 7), where heart failure usually shows a small rise, although PETCO2 can stay flat or fall in severe heart failure. Resting SpO2 is often normal, but SpO2 usually falls during exercise out of proportion to the work, and breathing reserve remains adequate. An abrupt step in PETCO2 and SpO2, instead of a steady fall, points to a right-to-left shunt opening during exercise. Primary hyperventilation can give the same VE/VCO2 and PETCO2, but there the O2 pulse, ΔVO2/ΔWR and SpO2 stay normal.',
  copd_dh: 'Ventilation, not the circulation, ends the test. Peak VE approaches the MVV, so breathing reserve is exhausted (panels 5 and 9), and tidal volume stops rising early as end-expiratory lung volume climbs (dynamic hyperinflation). Heart rate reserve is large because the heart is never pushed to its limit, while the anaerobic threshold, when it can be found, is normal or only modestly low. PETCO2 may rise near the end as VE cannot keep pace with VCO2.',
  ild: 'In a small, stiff lung, VT levels off early near the IC, and further increases in VE depend on breathing frequency, which often exceeds 50 breaths/min (panel 9). Destroyed capillary bed and uneven ventilation keep VD/VT high, so VE/VCO2 is elevated (panels 4 and 6), while a shortened capillary transit time usually makes SpO2 fall as work rises (panel 7). The same capillary loss can restrain cardiac output, which lowers the O2 pulse (panel 2) and often the anaerobic threshold. Breathing reserve is low in many patients but may be preserved when gas exchange or the circulation ends the test first. FEV1/FVC is normal or high and the IC holds steady during exercise, which separates this from COPD with dynamic hyperinflation; a low FVC and rapid shallow breathing usually separate established interstitial lung disease from isolated pulmonary arterial hypertension. Chest wall restriction shares the low FVC and rapid breathing but usually keeps VE/VCO2 and SpO2 near normal, though mild interstitial lung disease without desaturation can look the same.',
  deconditioning: 'The heart and lungs are structurally normal, but inactivity has reduced stroke volume reserve and the oxidative capacity of skeletal muscle. Peak VO2 is mildly reduced and the anaerobic threshold is low, heart rate reaches its predicted peak at a low work rate, and the O2 pulse is reduced but keeps rising. ΔVO2/ΔWR, VE/VCO2, breathing reserve and SpO2 are normal, which argues against advanced heart failure and lung disease, although early heart failure can produce the same pattern. Anemia also produces it, so deconditioning should be diagnosed only after a normal Hb is confirmed.',
  chest_wall: 'A stiff or deformed chest wall limits lung expansion while the lung itself exchanges gas well. VT reaches its small ceiling early, further increases in VE depend on breathing frequency (panel 9), and peak VE approaches the MVV, so breathing reserve is low (panel 5). VE/VCO2 is normal or slightly high because each small breath carries a larger share of anatomic dead space (panels 4 and 6), and SpO2 usually holds steady (panel 7). Heart rate reserve is often large, because ventilation stops exercise before the circulation reaches its limit. A normal FEV1/FVC and a steady IC separate this from COPD, and a normal or only slightly high VE/VCO2 with a stable SpO2 usually separates it from established interstitial lung disease. Mild interstitial lung disease without desaturation can look the same, so DLCO and chest imaging are needed to confirm that the lung is normal.',
  anemia: 'Low Hb reduces the O2 carried by each mL of blood, so O2 delivery falls short even though the heart and lungs work normally. HR climbs steeply to its predicted peak, while the O2 pulse stays low because each beat carries less O2, even when extraction is normal or increased (panels 2 and 3), and the anaerobic threshold is low. VE/VCO2 and breathing reserve are normal, and SpO2 stays normal because it measures Hb saturation and not O2 content. The nine panels cannot separate anemia from deconditioning; the Hb does. Many patients with chronic anemia are also deconditioned, and a single test cannot divide the limitation between the two, so the test is best repeated after the Hb is corrected.',
  chronotropic: 'HR cannot rise in step with metabolic demand, so VO2 depends on a larger stroke volume and wider O2 extraction. During exercise HR rises slowly relative to VO2 and a large heart rate reserve remains at peak (panels 2 and 3), while the O2 pulse typically keeps rising to a normal or high value. The anaerobic threshold depends on this compensation: when stroke volume rises enough, the anaerobic threshold stays normal and peak VO2 is normal or mildly reduced; when stroke volume cannot compensate, O2 delivery falls behind demand and both are lower. VE/VCO2 and breathing reserve are normal, so a high VE/VCO2 or a low, flat O2 pulse points to another disease such as heart failure, ischemia or pulmonary hypertension, although a beta-adrenergic blocker can partly mask the low O2 pulse and mild heart failure may not raise VE/VCO2. A high peak RER (panel 8) argues against a submaximal effort, and a normal breathing reserve argues against a ventilatory limit, which can also end exercise at a low peak HR. The test cannot tell intrinsic disease, such as sinus node disease, from the effect of a rate-lowering drug such as a beta-adrenergic blocker, so the medication list and, when safe, a repeat test off the drug help to find the cause.',
  hyperventilation: 'The drive to breathe holds PaCO2 below normal, so more VE is needed to clear each unit of CO2. VE/VCO2 is high throughout (panels 4 and 6) and PETCO2 is low at rest and stays low during exercise (panel 7), although the lungs and pulmonary circulation are normal. Peak VO2, the anaerobic threshold, ΔVO2/ΔWR and the O2 pulse are normal, and SpO2 does not fall, which argues against pulmonary arterial hypertension and heart failure. Breathing reserve is usually normal, but marked hyperventilation at a normal peak VO2 can reduce it despite normal spirometry. Early pulmonary vascular disease can still look the same, because VE/VCO2 and PETCO2 do not show whether PaCO2 is low or dead space is high. Arterial blood gases during exercise settle this: a low PaCO2 with a normal VD/VT supports hyperventilation. Chronic metabolic acidosis produces the same nine-panel pattern. Bicarbonate can be low in both, but resting pH is low or low-normal in metabolic acidosis and high or high-normal in chronic hyperventilation.',
  incomplete_effort: 'The patient stopped before the heart, lungs or muscles reached a limit. Peak RER is low (panel 8), and a large heart rate reserve (panel 2) and a large breathing reserve (panel 5) both remain. The anaerobic threshold is usually not reached or cannot be found, so it is not determined, which differs from a low value. Peak VO2 and peak O2 pulse are then low only because the test ended early, so they should not be read as signs of disease. HR and O2 pulse rise normally up to the point of stopping, and ΔVO2/ΔWR, VE/VCO2 and SpO2 are normal. A low peak RER alone does not prove poor effort: in severe lung disease ventilation can end the test before much lactic acid is buffered, but the breathing reserve is then low. Chronotropic insufficiency also leaves a large heart rate reserve, but there HR rises slowly against VO2 and peak RER is high. The test shows that the patient stopped early and not why (pain, fear, poor motivation or an unsuitable protocol), and it cannot exclude a disorder that would appear only at higher work rates.',
  obesity: 'Moving heavy legs costs O2 before any external work is done, so VO2 during unloaded cycling is high and the whole VO2 response is shifted upward, while ΔVO2/ΔWR stays normal (panel 1). Peak VO2 and the anaerobic threshold are normal in mL/min against values predicted for sex, age and height, but peak VO2 is low per kg of body weight. That low value reflects the weight and does not by itself mean heart or lung disease. Less of the peak VO2 is left for external work, so the patient tires at ordinary tasks. Abdominal and chest wall weight lowers the resting end-expiratory lung volume, so the IC is a large share of the FVC and falls somewhat during exercise. The fall in PETCO2 near peak exercise is small because respiratory compensation is often blunted. SpO2 may be slightly low at rest and hold steady or rise as larger breaths reopen collapsed lung (panel 7). A low anaerobic threshold, a low O2 pulse or a falling SpO2 is not explained by obesity alone and needs another diagnosis.',
  ischemia: 'The test starts normally. Once the myocardial O2 demand exceeds the supply, part of the left ventricle stops contracting well and stroke volume no longer rises. From that work rate on, ΔVO2/ΔWR becomes shallow (panel 1), the O2 pulse stops rising or falls (panel 2) and HR climbs more steeply against VO2 (panel 3), all at the same time. VCO2 keeps rising because lactic acid is still being buffered, so VCO2 and VO2 separate and peak RER is high. The anaerobic threshold is usually normal because O2 delivery was adequate until then, although it can be low in severe coronary disease. VE/VCO2, breathing reserve and SpO2 are normal. In heart failure, by contrast, the anaerobic threshold is low, the O2 pulse is low from early exercise and VE/VCO2 is usually high. A peak O2 pulse within normal limits does not exclude ischemia; the change in its course matters more than its peak. This simulator shows no ECG or blood pressure, which must be read with the gas exchange, and coronary disease has to be confirmed by other tests.',
  shunt: 'High pulmonary vascular resistance raises right atrial pressure during exercise. When it exceeds left atrial pressure, venous blood crosses a patent foramen ovale into the systemic circulation. This blood carries more CO2 and less O2, so SpO2 falls abruptly, and the lungs must overventilate the blood that still reaches them to hold arterial PCO2. PETCO2 drops while PETO2, RER, VE/VO2 and VE/VCO2 rise, all within seconds, and the change persists (panels 4, 7 and 8). The background is that of pulmonary vascular disease: a low peak VO2, a low anaerobic threshold, a low O2 pulse and a high VE/VCO2. Without a shunt, PETCO2 and SpO2 drift down gradually with work. Respiratory compensation also raises VE/VCO2 and lowers PETCO2, but gradually and without a fall in SpO2. Sudden voluntary hyperventilation can copy the change in end-tidal gases, but SpO2 does not fall. Contrast echocardiography can confirm the foramen ovale.',
});
