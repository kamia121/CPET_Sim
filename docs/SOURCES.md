# Sources

Every constant, equation and range in `src/core/` names a source id from this table. Citations point to the location of a fact; no text, table or figure from a copyrighted source is reproduced in this repository. Regression coefficients and reference limits are facts and are restated here as numbers. **Status** records how the value was checked: `read` means a person or model read the cited passage and compared the number; `recalled` means the value was entered from memory or a secondary mention and still needs a primary-source check; `teaching` means the value is a convention chosen for this simulator.

The main reference is Sietsema KE, Stringer WW, Sue DY, Ward S, Rossiter HB, Porszasz J. *Wasserman & Whipp's Principles of Exercise Testing and Interpretation*, 6th ed. Wolters Kluwer; 2021 (abbreviated W6e). Do not paste text, case data or figures from it into the repository or into prompts that leave the reviewer's machine.

| Id | What it supports | Citation and locator | Status |
| --- | --- | --- | --- |
| W6e-T7.2 | Predicted peak VO2, men (Hansen/Wasserman equation, ideal weight 0.79 × height − 60.7) | W6e Ch 7, Table 7.2 | read 2026-12-13 |
| W6e-T7.3 | Predicted peak VO2, women (ideal weight 0.65 × height − 42.8) | W6e Ch 7, Table 7.3 | read 2026-12-13 |
| W6e-C7-VO2 | Lower limit of normal for peak VO2 approximated as 75% of the predicted mean; age < 30 uses 30 | W6e Ch 7, Peak Oxygen Uptake, Recommendations | read 2026-12-13 |
| W6e-C7-HR | Predicted peak HR 220 − age, SD 10; heart rate reserve normally about 0 | W6e Ch 7, Peak Heart Rate and Heart Rate Reserve | read 2026-12-13 |
| W6e-C7-O2P | Predicted peak O2 pulse = predicted peak VO2 / predicted peak HR; linear HR-VO2 relation with positive HR intercept | W6e Ch 7, Peak Oxygen Pulse | read 2026-12-13 |
| W6e-T7.6 | Anaerobic threshold as % of predicted peak VO2: mean 50 to 60% (men), 53 to 63% (women), lower limit 40 to 50%, ages 25 to 75 | W6e Ch 7, Table 7.6 | read 2026-12-13 |
| W6e-C7-WR | ΔVO2/ΔWR 10.0 ± 1.0 mL/min/W, lower limit 8.4, for 6- to 12-min cycle tests; regression after the kinetic delay | W6e Ch 7, Oxygen Uptake–Work Rate Relationship | read 2026-12-13 |
| W6e-C7-BR | Indirect MVV = FEV1 × 40; breathing reserve definition | W6e Ch 7, Ventilatory Limitation During Exercise | read 2026-12-13 |
| W6e-T6.1 | Breathing reserve low if < 15 L/min or < 20% of MVV; panel assignment of each variable | W6e Ch 6, Table 6.1 | read 2026-12-13 |
| W6e-C7-VEQ | VE/VCO2 = 863 / (PaCO2 × (1 − VD/VT)); lowest VE/VCO2 = 27.9 + 0.106 × age − 0.0376 × height (+1 women), ULN mean + 4.0; slope = 34.4 − 0.0723 × height + 0.082 × age, ULN mean + 4.9 (Sun et al. 2002) | W6e Ch 7, Gas Exchange Relationships and Ventilatory Efficiency | read 2026-12-13 |
| W6e-C7-VD | VD/VT about 0.30 at rest, 0.17 to 0.20 at the anaerobic threshold and peak in healthy men; anatomic VD rises with VT (Cotes) | W6e Ch 7, Physiological Dead Space–Tidal Volume Ratio | read 2026-12-13 |
| W6e-C7-PCO2 | P(a − ET)CO2 about +2.5 mmHg at rest, about −4 mmHg at heavy exercise | W6e Ch 7, Arterial, End-Tidal, and Mixed-Expired CO2 | read 2026-12-13 |
| W6e-C7-VT | Peak VT about 55% of VC and 70% of IC in healthy adults; f rarely > 55 breaths/min | W6e Ch 7, Tidal Volume and Breathing Frequency | read 2026-12-13 |
| W6e-C6-PEAK | Peak values as 30-s averages at end exercise; 10- to 20-s averages for graphs | W6e Ch 6, Quantifying Peak Values | read 2026-12-13 |
| W6e-C6-PANELS | Nine-panel layout and the variables on each panel; WR on a scale one tenth of VO2 in panel 1 | W6e Ch 6, Organizing Data, Figure 6.1 legend | read 2026-12-13 |
| W6e-C9 | Flowchart logic: peak VO2, then anaerobic threshold, then breathing reserve and gas exchange | W6e Ch 9, Flowcharts 1 to 5 | read 2026-12-13 |
| W6e-C2-KIN | VO2 phase II time constant about 30 s in healthy adults | W6e Ch 2, Oxygen Uptake Kinetics | read 2026-12-13 |
| WW-1975-UNL | O2 cost of unloaded cycling rises with body weight; modelled as 5.8 × weight + 151 mL/min | Wasserman K, Whipp BJ. Am Rev Respir Dis 1975;112:219-249, as reproduced in W6e Fig 4.2 | recalled: coefficients need a check against the figure |
| GLI-GLOBAL-2022 | Race-neutral predicted FEV1 and FVC and their LLN for the vignette and MVV (LMS method; coefficients and whole-year age splines in `src/core/reference.js` and `src/core/gli-global-2022.js`) | Bowerman C, Bhakta NR, Brazzale D, et al. A race-neutral approach to the interpretation of lung function measurements. Am J Respir Crit Care Med 2023;207:768-774 (PMID 36383197), online supplement; recommended by the ATS 2023 statement on race and ethnicity in lung function interpretation | read 2026-12-19 from the rspiro 0.5 R package (T. Lytras), which implements the publication; not yet compared line by line with the ERS/ATS supplement |
| SUN-2001 | In pulmonary arterial hypertension, VE/VCO2 is high and VD/VT stays high during exercise; PETCO2 is low and does not rise | Sun XG, Hansen JE, Oudiz RJ, Wasserman K. Exercise pathophysiology in patients with primary pulmonary hypertension. Circulation 2001;104:429-435 (PMID 11468205) | recalled: direction of findings, magnitudes are teaching choices |
| YASUNOBU-2005 | PETCO2 falls from rest to the anaerobic threshold in pulmonary arterial hypertension, unlike heart failure and normal subjects | Yasunobu Y, Oudiz RJ, Sun XG, Hansen JE, Wasserman K. Chest 2005;127:1637-1646 (PMID 15888840) | recalled: direction of findings, magnitudes are teaching choices |
| JONES-1979 | Estimated PaCO2 = 5.5 + 0.9 × PETCO2 − 0.0021 × VT (mL) for the estimated VD/VT on the older panel order and the laboratory report | Jones NL, Robertson DG, Kane JW. Difference between end-tidal and arterial PCO2 in exercise. J Appl Physiol 1979;47:954-960 (PMID 511720) | recalled: coefficients need a check |
| teaching | Conventions with no single published number (O2 pulse < 80% predicted, SpO2 fall ≥ 4 points, HR reserve > 20 beats/min, peak RER 1.05) | this project | teaching |
