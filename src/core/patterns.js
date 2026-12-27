/**
 * Pattern (archetype) parameter tables.
 *
 * A pattern is a set of ranges for the physiological parameters of src/core/model.js. A case draws
 * one value from each range with its seeded stream, so every case of a pattern differs while keeping
 * the pattern's defining features. Ranges are proposals grounded in the sources named in
 * docs/PARAMETERS.md, which lists the reason for every range. They are not fitted to patient data.
 *
 * Parameter glossary (units):
 *   capPct        VO2 capacity of the O2 transport/utilization chain, % of predicted peak VO2
 *   atPct         VO2 at the anaerobic threshold, % of predicted peak VO2
 *   slopeBelow    steady-state ΔVO2/ΔWR below the anaerobic threshold, mL/min/W
 *   slopeAbove    steady-state ΔVO2/ΔWR above the anaerobic threshold, mL/min/W
 *   tauO2         VO2 on-kinetics time constant, s
 *   hrRest        resting HR, beats/min
 *   hrPeakPct     HR reached at the VO2 capacity, % of predicted peak HR
 *   o2pPlateau    null, or fraction of the rest-to-capacity VO2 range above which O2 pulse stops rising
 *   paco2Rest     resting PaCO2 on the mouthpiece, mmHg
 *   paco2Ex       PaCO2 set point during exercise up to the respiratory compensation point, mmHg
 *   paco2Progressive  true when PaCO2 falls toward paco2Ex in proportion to work instead of within a minute
 *   rcpFrac       position of respiratory compensation between the anaerobic threshold and capacity, 0-1
 *   rcpDrop       fall in PaCO2 from respiratory compensation to capacity, mmHg
 *   vdAlv         alveolar (high V/Q) dead space as a fraction of VT, added to anatomic dead space
 *   vdAlvRise     rise in vdAlv from rest to the VO2 capacity (pulmonary vascular disease), fraction of VT
 *   fev1Pct       FEV1, % predicted (sets MVV = FEV1 x 40)
 *   fvcPct        FVC, % predicted
 *   fev1RelFvc    set only when fev1Pct is null: FEV1 % predicted divided by FVC % predicted, so that a
 *                 restrictive pattern keeps a normal or high FEV1/FVC in every case
 *   icFracVC      resting IC as a fraction of FVC
 *   vtMaxFracVC   VT plateau as a fraction of FVC
 *   dhPer10       dynamic hyperinflation: fall in IC (L) per 10 L/min rise in VE
 *   veCapPctMVV   mechanical ceiling on VE, % of MVV (above 100 means not limiting)
 *   followsCap    optional, per parameter: share (0-1) of its place in its range taken from capPct, rest random
 *   spo2Rest      resting SpO2, %
 *   spo2Drop      fall in SpO2 at capacity, points
 *                 (a negative value is a rise, as when larger breaths reopen collapsed lung in obesity)
 *   eovAmp        amplitude of oscillatory ventilation, fraction of VE (0 = none)
 *   restVo2Rel    optional: resting VO2 per kg relative to 3.5 mL/kg/min
 *   stopFrac      optional: where the patient stops, as a share of the way from the anaerobic threshold to
 *                 capacity (negative = before the anaerobic threshold)
 *   ischFrac      optional: onset of myocardial ischemia, on the same scale
 *   slopeIsch     ΔVO2/ΔWR after the onset of ischemia, mL/min/W
 *   ischMin       time from the onset of ischemia to the end of exercise, min
 *   o2pFall       fall in O2 pulse over that time, fraction
 *   shuntFrac     optional: onset of a right-to-left shunt, on the same scale
 *   shunt         shunted fraction of cardiac output
 *   shuntCo2      rise in VCO2 when the shunt opens, as a multiple of the shunt fraction
 *   bmi           body mass index range used to draw weight, kg/m2
 *   hb            Hb, g/dL; without it Hb is drawn within the normal range for sex
 *   meds, stop    medication line and reason for stopping, or a list from which one is drawn
 */

/** @typedef {[number, number]} Range */

const common = {
  hrRest: [65, 85], paco2Rest: [36, 39], paco2Ex: [39, 41.5], rcpFrac: [0.45, 0.6], rcpDrop: [4, 7],
  vdAlv: [0, 0.03], vdAlvRise: [0, 0], fev1Pct: [90, 110], fvcPct: [90, 110], icFracVC: [0.58, 0.66], vtMaxFracVC: [0.5, 0.6],
  dhPer10: [0, 0], veCapPctMVV: [130, 140], spo2Rest: [97, 99], spo2Drop: [0, 1], eovAmp: [0, 0],
  tauO2: [35, 45], o2pPlateau: null, bmi: [21, 28],
};

export const PATTERNS = Object.freeze({
  normal: {
    label: 'Normal response',
    age: [25, 70], femaleP: 0.5,
    ...common,
    capPct: [92, 115], atPct: [52, 62], slopeBelow: [9.6, 10.8], slopeAbove: [9.4, 10.6], hrPeakPct: [95, 102],
    stop: 'leg fatigue', indication: 'preoperative assessment of exercise capacity', meds: 'none',
  },
  heart_failure: {
    label: 'Heart failure with reduced ejection fraction',
    age: [45, 72], femaleP: 0.25,
    ...common,
    bmi: [22, 29], capPct: [40, 58], atPct: [26, 35], slopeBelow: [8.6, 9.6], slopeAbove: [4.5, 6.5], tauO2: [65, 95],
    hrRest: [68, 88], hrPeakPct: [74, 86], o2pPlateau: [0.45, 0.62],
    paco2Rest: [33, 36], paco2Ex: [33, 36.5], rcpFrac: [0.6, 0.8], rcpDrop: [2, 4],
    vdAlv: [0.12, 0.19], fev1Pct: [78, 92], fvcPct: [76, 90], vtMaxFracVC: [0.45, 0.52],
    spo2Drop: [0, 1], eovAmp: [0.12, 0.22], eovP: 0.4,
    stop: 'dyspnea and leg fatigue', indication: 'exertional dyspnea, evaluation of functional capacity',
    meds: 'beta-adrenergic blocker, diuretic, ACE inhibitor',
  },
  pah: {
    label: 'Pulmonary arterial hypertension (pulmonary vascular disease)',
    age: [30, 65], femaleP: 0.7,
    ...common,
    capPct: [42, 58], atPct: [26, 35], slopeBelow: [8.4, 9.4], slopeAbove: [4.5, 6.5], tauO2: [60, 85],
    hrRest: [80, 95], hrPeakPct: [80, 92], o2pPlateau: [0.35, 0.55],
    paco2Rest: [32, 35], paco2Ex: [26.5, 29.5], paco2Progressive: true, rcpFrac: [0.6, 0.8], rcpDrop: [1.5, 3],
    vdAlv: [0.09, 0.14], vdAlvRise: [0.05, 0.1], fev1Pct: [84, 100], fvcPct: [84, 100],
    spo2Rest: [96, 99], spo2Drop: [2, 11],
    stop: 'dyspnea and lightheadedness', indication: 'unexplained exertional dyspnea', meds: 'none',
  },
  copd_dh: {
    label: 'COPD with dynamic hyperinflation (ventilatory limitation)',
    age: [55, 75], femaleP: 0.45,
    ...common,
    capPct: [92, 108], atPct: null, atRelLln: [0, 6], slopeBelow: [9.2, 10.2], slopeAbove: [9.0, 10.0], tauO2: [50, 70],
    hrRest: [80, 95], hrPeakPct: [95, 100],
    paco2Rest: [39, 42], paco2Ex: [40, 42.5], rcpFrac: [0.6, 0.7], rcpDrop: [0, 1],
    vdAlv: [0.15, 0.22], fev1Pct: [26, 40], fvcPct: [68, 85], icFracVC: [0.5, 0.58], vtMaxFracVC: [0.42, 0.5],
    dhPer10: [0.12, 0.2], veCapPctMVV: [92, 100], spo2Rest: [93, 96], spo2Drop: [1, 4],
    stop: 'dyspnea', indication: 'exertional dyspnea out of proportion to spirometry', meds: 'inhaled bronchodilators',
  },
  // W6e-T4.1, W6e-C4-ILD, MANALI-2010, MOLGAT-SEON-2020
  ild: {
    label: 'Interstitial lung disease',
    age: [50, 75], femaleP: 0.35,
    ...common,
    bmi: [22, 30], capPct: [48, 68], atPct: null, atRelLln: [-13, -1], slopeBelow: [8.8, 9.8], slopeAbove: [6.5, 8.5], tauO2: [50, 70],
    hrRest: [76, 92], hrPeakPct: [82, 95], o2pPlateau: [0.6, 0.85],
    paco2Rest: [36, 40], paco2Ex: [36, 40], rcpFrac: [0.6, 0.8], rcpDrop: [1, 3],
    vdAlv: [0.15, 0.24], vdAlvRise: [0.02, 0.07], fev1Pct: null, fev1RelFvc: [1.02, 1.14], fvcPct: [42, 60],
    icFracVC: [0.56, 0.64], vtMaxFracVC: [0.48, 0.56],
    veCapPctMVV: [88, 100], spo2Rest: [93, 97], spo2Drop: [2, 13],
    stop: 'dyspnea', indication: 'progressive exertional dyspnea and dry cough', meds: 'none',
  },
  deconditioning: {
    label: 'Deconditioning',
    age: [30, 65], femaleP: 0.5,
    ...common,
    bmi: [22, 27], capPct: [60, 73], atPct: null, atRelLln: [-9, -3], slopeBelow: [9.4, 10.4], slopeAbove: [9.2, 10.2],
    tauO2: [45, 60], hrRest: [82, 98], hrPeakPct: [96, 102],
    stop: 'leg fatigue', indication: 'fatigue and exertional dyspnea after a prolonged illness', meds: 'none',
  },
  // W6e-T4.1, SHNEERSON-1978, PHILLIPS-1989, KEARON-1993
  chest_wall: {
    label: 'Chest wall restriction (extrapulmonary)',
    age: [35, 70], femaleP: 0.6,
    ...common,
    bmi: [19, 26], capPct: [90, 108], atPct: null, atRelLln: [3, 9], slopeBelow: [9.4, 10.4], slopeAbove: [9.2, 10.2], tauO2: [45, 60],
    hrRest: [76, 92], hrPeakPct: [94, 100],
    paco2Rest: [39, 42], paco2Ex: [39.5, 42.5], rcpFrac: [0.6, 0.7], rcpDrop: [0, 2],
    vdAlv: [0.03, 0.08], fev1Pct: null, fev1RelFvc: [0.98, 1.1], fvcPct: [30, 40],
    icFracVC: [0.56, 0.64], vtMaxFracVC: [0.5, 0.58],
    veCapPctMVV: [86, 97], spo2Rest: [96, 98], spo2Drop: [0, 2],
    stop: 'dyspnea', indication: 'long-standing exertional dyspnea', meds: 'none',
  },
  // W6e-T4.1, AGOSTONI-2015, PIATTI-2022
  anemia: {
    label: 'Anemia',
    age: [25, 65], femaleP: 0.6,
    ...common,
    bmi: [21, 27], capPct: [54, 72], atPct: null, atRelLln: [-10, -3], slopeBelow: [9.4, 10.4], slopeAbove: [8.8, 9.8],
    tauO2: [45, 60], hrRest: [82, 98], hrPeakPct: [94, 101], hb: [7, 9.5],
    stop: 'leg fatigue', indication: 'fatigue and exertional dyspnea', meds: 'none',
  },
  // W6e-T4.1, BRUBAKER-2011, WILMORE-1985, CHEN-1999, CAPUCCI-1992, SANTINI-1997
  // More HR and a larger stroke volume preserve both peak VO2 and the anaerobic threshold, so the three
  // move together (followsCap).
  chronotropic: {
    label: 'Chronotropic insufficiency',
    age: [40, 72], femaleP: 0.45,
    ...common,
    capPct: [70, 90], atPct: null, atRelLln: [-6, 6], slopeBelow: [9.4, 10.4], slopeAbove: [9.0, 10.0], tauO2: [45, 60],
    hrRest: [50, 64], hrPeakPct: [60, 74], followsCap: { atRelLln: 0.7, hrPeakPct: 0.7 },
    stop: 'leg fatigue', indication: 'fatigue and reduced exercise tolerance', meds: ['none', 'beta-adrenergic blocker'],
  },
  // W6e-T4.1, JACK-2004, BRAT-2019
  hyperventilation: {
    label: 'Primary hyperventilation (anxiety or idiopathic)',
    age: [25, 60], femaleP: 0.75,
    ...common,
    capPct: [80, 102], atPct: null, atRelLln: [3, 13], slopeBelow: [9.5, 10.6], slopeAbove: [9.3, 10.4],
    hrRest: [82, 98], hrPeakPct: [92, 101],
    paco2Rest: [30, 34], paco2Ex: [27, 30.5], rcpDrop: [1.5, 3.5], vdAlv: [0, 0.04],
    stop: 'dyspnea', indication: 'unexplained exertional dyspnea', meds: 'none',
  },
  // W6e-T4.1, W6e-C4-EFF, RADTKE-2019, GUAZZI-2012
  incomplete_effort: {
    label: 'Incomplete (submaximal) effort',
    age: [25, 70], femaleP: 0.5,
    ...common,
    capPct: [92, 112], atPct: null, atRelLln: [4, 13], slopeBelow: [9.6, 10.8], slopeAbove: [9.4, 10.6], hrPeakPct: [95, 102],
    stopFrac: [-0.12, 0.17],
    stop: ['leg fatigue', 'dyspnea', 'fatigue'], indication: 'exertional dyspnea and fatigue', meds: 'none',
  },
  // W6e-T4.1, W6e-C4-OBES, OFIR-2007, ZAVORSKY-2007, ZAVORSKY-2008, JONES-2006, BYRNE-2005
  obesity: {
    label: 'Obesity',
    age: [28, 62], femaleP: 0.6,
    ...common,
    bmi: [37, 50], restVo2Rel: [0.7, 0.82], capPct: [84, 106], atPct: null, atRelLln: [5, 14], slopeBelow: [9.5, 10.6], slopeAbove: [9.3, 10.4],
    tauO2: [42, 55], hrRest: [74, 92], hrPeakPct: [90, 99],
    paco2Rest: [36, 40], paco2Ex: [38, 41], rcpFrac: [0.5, 0.7], rcpDrop: [1, 3],
    fev1Pct: [82, 98], fvcPct: [80, 95], icFracVC: [0.7, 0.8], vtMaxFracVC: [0.48, 0.56], dhPer10: [0.03, 0.08],
    spo2Rest: [93, 96], spo2Drop: [-3, 0],
    stop: ['dyspnea', 'leg fatigue'], indication: 'exertional dyspnea', meds: 'none',
  },
  // W6e-T4.1, W6e-C4-CAD, BELARDINELLI-2003, CHAUDHRY-2009, BUSSOTTI-2006
  ischemia: {
    label: 'Exercise-induced myocardial ischemia',
    age: [48, 74], femaleP: 0.35,
    ...common,
    bmi: [22, 29], capPct: [86, 102], atPct: null, atRelLln: [1, 8], slopeBelow: [9.4, 10.4], slopeAbove: [9.2, 10.2], tauO2: [40, 52],
    hrRest: [64, 82], hrPeakPct: [95, 101], ischFrac: [0.15, 0.32], slopeIsch: [1.5, 4], ischMin: [3, 4.5], o2pFall: [0, 0.06],
    rcpFrac: [0.7, 0.9], rcpDrop: [2, 4],
    stop: ['dyspnea', 'leg fatigue', 'chest pressure'], indication: 'exertional dyspnea', meds: 'none',
  },
  // W6e-T4.1, W6e-C4-SHUNT, SUN-2002
  shunt: {
    label: 'Pulmonary vascular disease with an exercise right-to-left shunt',
    age: [28, 62], femaleP: 0.7,
    ...common,
    capPct: [48, 64], atPct: [28, 37], slopeBelow: [8.4, 9.4], slopeAbove: [5, 7], tauO2: [55, 75],
    hrRest: [74, 88], hrPeakPct: [84, 95], o2pPlateau: [0.55, 0.75],
    paco2Rest: [33, 36], paco2Ex: [30, 33], paco2Progressive: true, rcpFrac: [1, 1], rcpDrop: [0, 0],
    vdAlv: [0.09, 0.14], vdAlvRise: [0.03, 0.07], fev1Pct: [84, 100], fvcPct: [84, 100],
    spo2Rest: [96, 98], spo2Drop: [0, 2], shuntFrac: [0.5, 0.72], shunt: [0.12, 0.2], shuntCo2: [0.4, 0.6],
    stop: 'dyspnea and lightheadedness', indication: 'unexplained exertional dyspnea', meds: 'none',
  },
});

export const PATTERN_IDS = Object.freeze(Object.keys(PATTERNS));
