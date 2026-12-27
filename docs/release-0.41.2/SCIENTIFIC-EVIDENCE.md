# OpenHybrid 0.41.2 — Scientific evidence and limitations

This register separates recognised sports-science/product references from
OpenHybrid's own heuristics. It is not medical advice; OpenHybrid never
diagnoses injury, illness or overtraining.

## Session-RPE / training load

- **Foster C., et al. (2001).** A new approach to monitoring exercise training.
  *Journal of Strength and Conditioning Research*, 15(1), 109–115. Session-RPE
  (`RPE × duration`) as a practical internal-load measure.
- **Impellizzeri F.M., et al. (2020).** Internal and external training load:
  15 years post. *Sports*, 8(3), 37. Distinguishes internal load constructs,
  warns against treating all load metrics as interchangeable.
- **Gabbett T.J. (2016).** The training–injury prevention paradox: should
  athletes be training smarter and harder? *British Journal of Sports Medicine*,
  50(5), 273–280. Acute:chronic workload ratio concept.
- **Impellizzeri F.M., et al. (2020).** Acute:chronic workload ratio criticisms
  (methodological/spurious correlation concerns). *International Journal of
  Sports Physiology and Performance*. OpenHybrid therefore presents ACWR/load
  ratio as descriptive context, gates it behind baseline history and never calls
  it an injury prediction.
- **Williams S., et al. (2017).** Better way to determine the acute:chronic
  workload ratio? *British Journal of Sports Medicine*, 51(3), 209–210.
  EWMA-based acute/chronic load rationale. OpenHybrid uses spans 7 and 28 days
  with λ = 2/(span+1).

## Readiness, HRV, sleep and recovery

- **Plews D.J., et al. (2013).** Training adaptation and heart rate variability
  in elite endurance athletes: opening the door to effective monitoring.
  *Sports Medicine*, 43(9), 773–781. HRV rolling baseline monitoring.
- **Buchheit M. (2014).** Monitoring training status with HR measures: do all
  roads lead to Rome? *Frontiers in Physiology*, 5, 73. HRV context and
  interpretation limitations.
- **Halson S.L. (2014).** Sleep and the elite athlete. *Sports Medicine*,
  44(Suppl 1), S13–S23. Sleep duration/quality relevance.
- **Saw A.E., Main L.C., Gastin P.B. (2016).** Monitoring the athlete training
  response: subjective self-reported measures trump commonly used objective
  measures: a systematic review. *British Journal of Sports Medicine*, 50(5),
  281–291. Subjective wellness value.
- **OpenHybrid readiness composite** is an app-specific weighted heuristic
  combining HRV, sleep, load ratio, resting HR and wellness. It is not validated
  as a clinical or injury-risk instrument; weights, bands and confidence labels
  are documented product choices, and missing/stale signals are excluded rather
  than imputed with poor values.

## Strength

- **Epley B. (1985).** Poundage chart / 1RM estimation formula
  `load × (1 + reps/30)`. OpenHybrid restricts use to 1–12 external weighted
  reps and returns the actual load for singles; it is a directional estimate,
  not a tested max.
- **Zourdos M.C., et al. (2016).** Novel resistance training-specific
  RPE scale measuring repetitions in reserve. *Journal of Strength and
  Conditioning Research*, 30(1), 267–275. RIR/RPE effort relationship.
- **Helms E.R., et al. (2018).** RPE and velocity relationships for the back
  squat, bench press and deadlift. *Journal of Strength and Conditioning
  Research*. RPE/RIR practical application and individual variability.
- **Schoenfeld B.J., Ogborn D., Krieger J.W. (2016).** Effects of resistance
  training frequency on measures of muscle hypertrophy: systematic review and
  meta-analysis. *Sports Medicine*, 46, 1689–1697. Volume/frequency context.
- **Schoenfeld B.J., Grgic J., Ogborn D., Krieger J.W. (2017).** Strength and
  hypertrophy adaptations between low- vs high-load resistance training.
  *Journal of Strength and Conditioning Research*. Load/rep-range context.
- **Israetel R., et al. volume landmarks (MV/MEV/MAV/MRV)** are used as
  heuristic population reference bands, not individual prescriptions. Muscle
  credits from compound/secondary muscles are explicitly heuristic.

## Running and endurance physiology

- **Daniels J.T. (2013).** *Daniels' Running Formula* (3rd ed.). Human Kinetics.
  VDOT/VDOT-like race-performance and training-pace model. OpenHybrid implements
  the standard Daniels–Gilbert oxygen-cost and %VO₂max equations; output is a
  model estimate, not laboratory VO₂ max.
- **Gilbert J. / Daniels** performance equations as widely published in running
  physiology literature; threshold pace treated as approximate 60-minute
  performance for threshold-derived VDOT.
- **Seiler S. (2010).** What is best practice for training intensity and duration
  distribution in endurance athletes? *International Journal of Sports
  Physiology and Performance*, 5(3), 276–291. Intensity distribution context;
  OpenHybrid shows recorded zone time only, never infers missing zones.
- **Coyle E.F., et al. / aerobic efficiency** literature supports pace:HR
  coupling only under comparable conditions; OpenHybrid labels it as context and
  warns terrain/weather/effort confound correlation.

## Body composition

- **Helms E.R., Aragon A.A., Fitschen P.J. (2014).** Evidence-based
  recommendations for natural bodybuilding contest preparation; and general
  weight-management literature on short-term body-weight fluctuation from
  glycogen, sodium, water and gut content. OpenHybrid uses 7-day averages and a
  21-day least-squares trend to reduce single-weigh-in noise and never
  interprets short-term change as fat or muscle gain.
- **Body-fat estimates** (e.g. caliper/BIA equations) are intentionally not
  implemented; entered body fat is treated as a reading with unknown method
  error.

## Provider / wearable estimates

- **Garmin Firstbeat / FIT documentation** for Training Effect, Training Load,
  Training Stress Score, recovery time and HR-zone time: consumer-device
  estimates derived from HR/HRV and activity data, proprietary and not directly
  comparable to sRPE. OpenHybrid preserves them in their own units and source
  fields, never adds them to sRPE.
- **FIT SDK activity/session/record fields** define cadence semantics by sport:
  running stride-rate cycles/min vs steps/min; cycling revolutions/min.
  OpenHybrid converts FIT running stride cadence ×2 exactly once only from
  explicit stride-rate evidence and preserves raw values.

## Evidence limitations stated in product copy

- ACWR, HRV, readiness and fatigue scores cannot diagnose injury, illness or
  overtraining; they describe recent context against the athlete's own baseline.
- Missing data is not zero and not poor recovery; insufficient evidence lowers
  confidence or hides interpretation.
- Device calories, Training Effect, provider load and VO₂ max remain estimates.
- e1RM, VDOT, race projections, endurance score and muscle credits are modelled
  heuristics with documented limitations, not direct measurements.
