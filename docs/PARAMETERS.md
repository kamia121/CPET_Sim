# Why each pattern has its ranges

The numbers themselves are in `docs/PARAMETER-RANGES.md`, generated from `src/core/patterns.js`. This file gives the physiological reason for each defining range and the source it leans on (ids from `docs/SOURCES.md`). Shared defaults (normal PaCO2 near 40 mmHg, VD/VT falling to about 0.17 to 0.20, VT plateau at 50 to 60% of VC, SpO2 stable) come from W6e-C7-VD, W6e-C7-PCO2 and W6e-C7-VT. The tests in `tests/patterns.test.mjs` check that each pattern produces its defining findings in most cases, using the same limits as the key.

## normal

Capacity 92 to 115% of predicted and an anaerobic threshold of 52 to 62% of predicted peak VO2 sit around the reference means (W6e-C7-VO2, W6e-T7.6). ΔVO2/ΔWR near 10 mL/min/W (W6e-C7-WR). HR reaches 95 to 102% of 220 − age (W6e-C7-HR). Respiratory compensation lowers PaCO2 by 4 to 7 mmHg near peak.

## heart_failure

Low stroke volume reserve: capacity 40 to 58% of predicted, an early anaerobic threshold (26 to 35% of predicted peak VO2), a flattening O2 pulse (plateau above 45 to 62% of the VO2 range), and a shallow ΔVO2/ΔWR above the anaerobic threshold (4.5 to 6.5 mL/min/W) because O2 delivery lags demand (W6e-C7-WR, W6e-T6.1). Slow VO2 kinetics (tau 65 to 95 s). High VE/VCO2 from alveolar dead space (vdAlv 0.12 to 0.19) and a lower PaCO2 set point (33 to 36.5 mmHg), consistent with W6e-C7-VEQ and Ch 9 branch point 4.3. Peak HR 74 to 86% of predicted reflects beta-blockade and chronotropic impairment. Breathing reserve and SpO2 are normal. Oscillatory ventilation appears in 40% of cases (W6e-T6.1). The proportions are teaching choices.

## pah

The same O2 transport limitation as heart failure (capacity, anaerobic threshold, O2 pulse, ΔVO2/ΔWR), with more dead space (vdAlv 0.22 to 0.30) and lower PaCO2 (30.5 to 33.5 mmHg), which gives a lowest VE/VCO2 in the 40s and a low, falling PETCO2. SpO2 falls 5 to 10 points with exercise (W6e-T6.1, Ch 9 branch point 4.3). Younger and mostly female demographics reflect pulmonary arterial hypertension cohorts and are a teaching choice.

## copd_dh

FEV1 26 to 40% of predicted gives an MVV of roughly 30 to 65 L/min (W6e-C7-BR). VE is capped at 92 to 100% of MVV and the capacity of the O2 transport chain is set high (92 to 108%), so ventilation ends the test: breathing reserve is near zero, HR reserve is large, and PaCO2 can rise at peak. IC falls 0.12 to 0.20 L per 10 L/min of VE (dynamic hyperinflation, W6e-T6.1) and caps VT. The anaerobic threshold is set at or just above its lower limit for age; it is often reached late or not at all. Moderate alveolar dead space (vdAlv 0.15 to 0.22) gives a normal to mildly high VE/VCO2.

## deconditioning

Capacity 60 to 73% of predicted with an anaerobic threshold from 5 points below to 1 point above its lower limit for age, normal ΔVO2/ΔWR, normal gas exchange and breathing reserve, and HR reaching 96 to 102% of predicted at the low peak VO2, so the O2 pulse is reduced but keeps rising. This follows the description of reduced fitness in W6e Ch 9 (Flowchart 4, normal breathing reserve and gas exchange) and is the main contrast case for heart failure.
