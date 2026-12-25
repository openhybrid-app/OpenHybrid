# 04 — Training research and reference ledger

*Evidence review for the 0.41.0 design, checked 25 December 2026. This is training-product research, not medical advice. Claims are separated into **supported** (review/meta-analysis/position stand), **emerging** (plausible but heterogeneous/limited), **product heuristic** (a conservative engineering/policy choice, not a law) and **unsupported** (should not be implied).*

## A. What the design takes from the evidence

| Principle | Evidence classification | Practical product rule for OpenHybrid |
|---|---|---|
| Progressive overload through gradual load/rep/volume increases | Supported (ACSM 2009; Schoenfeld et al. 2017; Pelland et al. 2026) | Provide deterministic progression policies; default Double progression remains conservative; never auto-increase without evidence. |
| Weekly volume drives hypertrophy/strength with diminishing returns; response is individual | Supported direction; exact ceilings uncertain (Schoenfeld 2017; Pelland 2026) | Track effective working sets/volume transparently; volume progression adds sets only under an explicit policy/ceiling; do not label a dose as optimal for everyone. |
| A range of loads can build muscle when effort is sufficient; heavier loads favour maximal strength | Supported (Schoenfeld 2017; Lopez 2021) | Keep goal-specific policy (`strength`/`hypertrophy`/`endurance`) configurable and explained; do not treat one rep range as universal. |
| Training close to failure can support hypertrophy but is not required for every set; distance from failure matters | Supported/emerging (Refalo 2023) | Failure is optional and explicit; AMRAP/failure sets flagged; autoregulation treats missing/invalid RIR as unknown and never forces failure. |
| RIR/RPE self-report is useful but not a measurement; accuracy varies by experience, rep range, exercise and fatigue | Supported limitation (Zourdos 2016; Helms 2016; Larsen 2021) | Effort is optional; validate RIR 0–4 in half steps/RPE 6–10; treat conflicts/invalid imports as neutral; show confidence/“effort not rated”; never require RPE for progress. |
| Autoregulation using RPE/RIR or velocity can support strength outcomes and daily adjustments | Emerging to supported (Larsen 2021 systematic review; Helms 2018; Zourdos 2016) | Offer one `autoregulated` policy using optional target effort and recorded effort; missing effort falls back to completed work; recovery holds load increases, never silently rewrites the long-term policy. |
| Percentage-based (%1RM/TM) programming is useful when a reliable max exists; percentage accuracy is limited by 1RM error and daily fluctuation | Established coaching practice; 1RM estimates have error (Hopkins 2000; ACSM 2009) | Training max is a first-class, dated, user-confirmed object; store requested %, computed load and rounded load; never fabricate a TM from a first-ever set; label estimates. |
| Rest interval duration affects performance/volume; longer rest may modestly benefit hypertrophy/strength, but short rest can still build strength | Supported/emerging (Grgic 2017; Grgic 2018; Singer 2024) | Per-set rest is a prescription field with precedence; existing movement tiers remain defaults; no universal “short rest is bad” claim. |
| Repetition tempo/duration has not shown a clear general hypertrophy advantage across typical ranges | Supported limitation (Schoenfeld et al. 2015) | Tempo is an explicit prescription/metadata applied to the set and shown in logger; do not auto-progress based on tempo or claim TUT superiority. |
| Drop sets can provide a time-efficient stimulus with broadly similar hypertrophy in limited evidence | Emerging (Sødal et al. 2023; Havers et al. 2026) | Support logging/prescription with explicit volume/set/PR/e1RM accounting; do not require them or count them as multiple normal sets; progression anchors exclude them by default. |
| Rest-pause, myo-reps, cluster sets and other advanced systems are plausible/used; direct long-term evidence is limited/heterogeneous | Emerging/limited (Tsartsapakis et al. 2026; Sødal 2023 for drops; cluster/rest-pause evidence limited) | First-class structures for advanced users, off by default in simple flow; count as one set structure; record segments; avoid inflated volume/PR; progression eligibility configurable and explained. |
| Planned deloads are common practice; direct evidence for optimal protocol is limited; Delphi consensus defines a planned period of reduced training stress | Emerging/consensus with low certainty (Bell et al. 2023; Rogerson et al. 2024) | Deload is a previewable policy/rule (volume/load/effort options), never silent; phase/deload context wins over readiness push; completed deload is not “wasted progress”; editable defaults. |
| Detraining after training cessation reduces performance; magnitude depends on duration/training status | Supported direction; exact day thresholds heuristic (Bosquet 2013) | Graduated return (ease-back/restart) with explicit thresholds; no medical/illness inference; reuse or adjust weight/sets via preview; do not delete/rewrite plan. |
| Concurrent endurance and strength training is generally compatible for maximal strength/hypertrophy, with possible interference for explosive performance depending on modality/volume/proximity | Supported/emerging (Wilson 2012; Schumann 2022; Fyfe 2014) | Hard running/hybrid load can add a recovery/workload caution layer to recommendations (hold increase, explain), never a blanket ban or automatic program rewrite. |
| Readiness/recovery multi-signal monitoring (HRV, resting HR, sleep, wellness, load) is useful context; individual baselines matter; missing/stale data is unknown | Supported principle; weights/thresholds heuristic (Plews 2013; Buchheit 2014; Bourdon 2017; Fullagar 2015; Mah 2011) | Keep evidence-gated readiness/risk context; show source/freshness; recovery is an advisory hold layer over progression policy, not an autonomous program rewrite or diagnosis. |
| ACWR/acute-chronic ratios are contested as injury predictors; mathematical coupling and arbitrary thresholds | Critique supported (Impellizzeri 2020; Lolli 2019); original ACWR hypothesis conceptual (Gabbett 2016) | Never claim injury prediction; describe load relative to baseline; require baseline evidence; ACWR thresholds remain product heuristics; recovery caution does not overwrite long-term progression. |
| Performance/strength estimates and linear projections carry error | Supported methods principle (Hopkins 2000) | Label estimated 1RM/goal projections as estimates, gate on evidence/confidence, no false-precision ETA. |

## B. What is established vs coaching preference vs speculative

### Established / supported enough for defaults

- Progressive overload and the value of tracking load/reps/volume.
- A mix of intensity zones/rep ranges (heavier for maximal strength; broad ranges with sufficient effort for hypertrophy).
- Recording real performed work exactly; distinguishing warm-ups, working sets, holds/carries and bodyweight/assisted loads.
- Measurement error in 1RM/e1RM, RIR/RPE, sRPE, readiness and wearable recovery signals.
- General compatibility of concurrent strength and endurance training for maximal strength/hypertrophy; context-dependent interference risk for power/explosive work.

### Emerging / evidence-limited (offer, explain, do not force)

- Specific RIR/RPE-based autoregulation formulas, magnitude of load adjustments and effort-target ranges.
- Advanced set methods (drop sets, rest-pause, myo-reps, cluster sets) and exact volume equivalents; individual response/technique mastery matters.
- Optimal deload cadence, load reduction %, volume reduction % and duration; Delphi consensus describes intent, not one proven protocol.
- Return-to-training thresholds (15/41/42 days) and reduction percentages (5–20%); direction is supported, exact cut-offs are heuristics.
- Wave loading, undulating periodisation, daily undulating periodisation for general lifters (evidence mixed/context-specific).
- HRV/sleep/readiness composite weights and fixed thresholds.

### Product heuristics (must be tunable, labelled and testable)

- Double/linear/rep-first/autoregulated rule behaviours and default goal buffers (+0/+1/+2).
- Equipment step reference/ceiling bounds (compound 10%/20%, isolation 5%/10% relative to load) — inspired by general 2–10% progression guidance, not a universal law.
- Repeated-miss window: 3 comparable sessions in 14–56 days with no >1% e1RM improvement → hold/review.
- Recovery hold when readiness/risk caution is present; never auto-reduce on one signal.
- Training-max percentage rounding to owned plates/ladders and 2.5%/5% defaults.
- Definition of “set equivalent” for advanced structures (cluster/drop/etc.) chosen for transparent accounting, not physiological equivalence.
- ACWR zones, readiness weights, fixed sleep/HRV thresholds — retained as descriptive context only.

### Unsupported / avoid

- Injury prediction, diagnosing overtraining, medical claims based on training logs/readiness scores.
- Claiming drop sets/rest-pause/myo-reps are superior or necessary for everyone.
- Claiming one deload protocol is proven optimal.
- Fabricating e1RM/PR/bodyfat/training data; presenting RIR as an exact measurement; presenting estimates without “est.” or missing data as zero.
- Converting a recovery advisory into silent long-term program/progression rewrites.

## C. References (DOI/URL; checked 25 Dec 2026)

**Progression, volume and load**

1. American College of Sports Medicine (2009). Progression Models in Resistance Training for Healthy Adults. *Med Sci Sports Exerc* 41(3):687–708. <https://doi.org/10.1249/MSS.0b013e3181915670>
2. Schoenfeld BJ, Ogborn D, Krieger JW (2017). Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. *J Sports Sci* 35(11):1073–1082. <https://doi.org/10.1080/02640414.2016.1210197>
3. Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW (2017). Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis. *J Strength Cond Res* 31(12):3508–3523. <https://doi.org/10.1519/JSC.0000000000002200>
4. Lopez P, Radaelli R, Taaffe DR, et al. (2021). Resistance Training Load Effects on Muscle Hypertrophy and Strength Gain: Systematic Review and Network Meta-analysis. *Med Sci Sports Exerc* 53(6):1206–1216. <https://doi.org/10.1249/MSS.0000000000002585>
5. Pelland JC, Remmert JF, Robinson ZP, Hinson SR, Zourdos MC (2026). The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains. *Sports Med* 56:481–505. <https://doi.org/10.1007/s40279-025-02344-w>
6. Refalo MC, Helms ER, Trexler ET, Hamilton DL, Fyfe JJ (2023). Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis. *Sports Med* 53:649–665. <https://doi.org/10.1007/s40279-022-01800-z>

**Autoregulation, RPE/RIR and estimates**

7. Zourdos MC, Klemp A, Dolan C, et al. (2016). Novel Resistance Training-Specific Rating of Perceived Exertion Scale Measuring Repetitions in Reserve. *J Strength Cond Res* 30(1):267–275. <https://doi.org/10.1519/JSC.0000000000001098>
8. Helms ER, Cronin J, Storey A, Zourdos MC (2016). Application of the Repetitions in Reserve-Based Rating of Perceived Exertion Scale for Resistance Training. *Strength Cond J* 38(4):42–49. <https://pmc.ncbi.nlm.nih.gov/articles/PMC4961270/>
9. Helms ER, Byrnes RK, Cooke DM, et al. (2018). RPE vs. Percentage 1RM Loading in Periodized Programs Matched for Sets and Repetitions. *Front Physiol* 9:247. <https://doi.org/10.3389/fphys.2018.00247> (supporting comparison summarised in Larsen et al. 2021)
10. Larsen S, Kristiansen E, van den Tillaar R (2021). Effects of subjective and objective autoregulation methods for intensity and volume on enhancing maximal strength during resistance-training interventions: a systematic review. *PeerJ* 9:e10663. <https://doi.org/10.7717/peerj.10663>
11. Hopkins WG (2000). Measures of reliability in sports medicine and science. *Sports Med* 30(1):1–15. <https://doi.org/10.2165/00007256-200030010-00001>

**Rest intervals, tempo and advanced set methods**

12. Grgic J, Lazinica B, Mikulic P, Krieger JW, Schoenfeld BJ (2017). The effects of short versus long inter-set rest intervals in resistance training on measures of muscle hypertrophy: A systematic review. *Eur J Sport Sci* 17(8):983–993. <https://doi.org/10.1080/17461391.2017.1340524>
13. Grgic J, Schoenfeld BJ, Skrepnik M, Davies TB, Mikulic P (2018). Effects of Rest Interval Duration in Resistance Training on Measures of Muscular Strength: A Systematic Review. *Sports Med* 48:137–151. <https://doi.org/10.1007/s40279-017-0788-x>
14. Singer A, et al. (2024). Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy. *Front Sports Act Living* 6:1429789. <https://doi.org/10.3389/fspor.2024.1429789>
15. Schoenfeld BJ, Ogborn DI, Krieger JW (2015). Effect of repetition duration during resistance training on muscle hypertrophy: a systematic review and meta-analysis. *Sports Med* 45(4):577–585. <https://doi.org/10.1007/s40279-015-0304-0>
16. Sødal LK, Kristiansen E, Larsen S, van den Tillaar R (2023). Effects of Drop Sets on Skeletal Muscle Hypertrophy: A Systematic Review and Meta-analysis. *Sports Med Open* 9:66. <https://doi.org/10.1186/s40798-023-00620-5>
17. Tsartsapakis I, Zafeiroudi A, Kouthouris C (2026). Effects of Advanced Resistance Training Systems on Muscle Hypertrophy and Strength in Recreationally Trained Adults: A Systematic Review and Meta-Analysis. *J Funct Morphol Kinesiol* 11(1):80. <https://doi.org/10.3390/jfmk11010080>
18. Havers T, Micke F, Geisler S, Held S (2026). Acute and Chronic Effects of Drop-Set Training: A Meta-Analysis and Systematic Review. *Sports Med Open* 12:38. <https://doi.org/10.1186/s40798-026-01012-1>

**Deloads, return and concurrent training**

19. Bell L, Strafford BW, Coleman M, Androulakis Korakakis P, Nolan D (2023). Integrating Deloading into Strength and Physique Sports Training Programmes: An International Delphi Consensus Approach. *Sports Med Open* 9:87. <https://doi.org/10.1186/s40798-023-00633-0>
20. Rogerson D, Nolan D, Korakakis PA, Immonen V, Wolf M, Bell L (2024). Deloading Practices in Strength and Physique Sports: A Cross-sectional Survey. *Sports Med Open* 10:26. <https://doi.org/10.1186/s40798-024-00691-y>
21. Bosquet L, Berryman N, Dupuy O, et al. (2013). Effect of training cessation on muscular performance: a meta-analysis. *Scand J Med Sci Sports* 23(3):e140–e149. <https://doi.org/10.1111/sms.12047>
22. Wilson JM, Marin PJ, Rhea MR, Wilson SM, Loenneke JP, Anderson JC (2012). Concurrent training: a meta-analysis examining interference of aerobic and resistance exercises. *J Strength Cond Res* 26(8):2293–2307. <https://doi.org/10.1519/JSC.0b013e31823a3e2d>
23. Schumann M, Feuerbacher JF, Sünkeler M, et al. (2022). Compatibility of Concurrent Aerobic and Strength Training for Skeletal Muscle Size and Function: An Updated Systematic Review and Meta-Analysis. *Sports Med* 52(3):601–612. <https://doi.org/10.1007/s40279-021-01587-7>
24. Fyfe JJ, Bishop DJ, Stepto NK (2014). Interference between concurrent resistance and endurance exercise: molecular bases and the role of individual training variables. *Sports Med* 44(6):743–762. <https://doi.org/10.1007/s40279-014-0162-1>

**Monitoring, sleep and load**

25. Foster C, Florhaug JA, Franklin J, et al. (2001). A new approach to monitoring exercise training. *J Strength Cond Res* 15(1):109–115. <https://doi.org/10.1519/00124278-200102000-00019>
26. Plews DJ, Laursen PB, Stanley J, Kilding AE, Buchheit M (2013). Training adaptation and heart rate variability in elite endurance athletes: opening the door to effective monitoring. *Sports Med* 43:773–781. <https://doi.org/10.1007/s40279-013-0071-8>
27. Buchheit M (2014). Monitoring training status with HR measures: do all roads lead to Rome? *Front Physiol* 5:73. <https://doi.org/10.3389/fphys.2014.00073>
28. Bourdon PC, Cardinale M, Murray A, et al. (2017). Monitoring Athlete Training Loads: Consensus Statement. *Int J Sports Physiol Perform* 12(Suppl 2):S161–S170. <https://doi.org/10.1123/ijspp.2017-0202>
29. Fullagar HH, Skorski S, Duffield R, Hammes D, Coutts AJ, Meyer T (2015). Sleep and athletic performance: the effects of sleep loss on exercise performance, and physiological and cognitive responses to exercise. *Sports Med* 45:161–186. <https://doi.org/10.1007/s40279-014-0260-0>
30. Mah CD, Mah KE, Kezirian EJ, Dement WC (2011). The effects of sleep extension on the athletic performance of collegiate basketball players. *Sleep* 34(7):943–950. <https://doi.org/10.5665/SLEEP.1132>
31. Impellizzeri FM, Tenan MS, Kempton T, Novak A, Coutts AJ (2020). Acute:Chronic Workload Ratio: Conceptual Issues and Fundamental Pitfalls. *Int J Sports Physiol Perform* 15(6):907–913. <https://doi.org/10.1123/ijspp.2019-0864>
32. Lolli L, Batterham AM, Hawkins R, et al. (2019). Mathematical coupling causes spurious correlation within the conventional acute-to-chronic workload ratio calculations. *Br J Sports Med* 53(15):921–922. <https://doi.org/10.1136/bjsports-2017-098110>
33. Gabbett TJ (2016). The training-injury prevention paradox: should athletes be training smarter and harder? *Br J Sports Med* 50(5):273–280. <https://doi.org/10.1136/bjsports-2015-095788>

## D. How the evidence changes the 0.41 specification

1. **One deterministic rule engine, not opaque AI.** The literature supports progressive overload, optional RIR/RPE autoregulation and percentage/TM programming with honest uncertainty; none supports a black-box unverifiable model. Rules, evidence and fallbacks must be inspectable.
2. **RIR/RPE are optional context, never a measurement gate.** Missing/invalid/conflicting effort falls back to completed-work rules and is labelled unrated. RPE and RIR share one normalized stored value.
3. **Complex set structures are supported but do not distort accounting.** Drop/rest-pause/myo/cluster evidence is limited but use is real; implement transparent set-equivalent/volume/PR/e1RM/progression eligibility rules and show them in UI.
4. **Deloads are planned stress reduction with configurable, previewable rules.** Do not present one deload as proven; respect phase context and never let high readiness cancel a planned deload silently.
5. **Return after a break is graded and non-medical.** Retain 15/42-day staging as a documented heuristic; no illness/injury inference; athlete chooses/adjusts; history not rewritten.
6. **Recovery/hybrid context is an advisory layer.** Keep existing evidence-gated readiness/risk; add a separate visible adjustment (e.g. “Held: recovery signals elevated” or “Held: hard running session yesterday”) that does not alter the stored progression policy and explains what evidence would clear it.
7. **Training max is explicit and dated.** Never fabricate a TM from a first-ever set; store source and manual/auto update; show computed percentage loads and rounding.
8. **Equipment constraints are hard; rounding is transparent.** Owned ladders/plates bound recommendations; display requested vs rounded/held with reason; avoid one-size-fits-all percentage step caps that punish weighted calisthenics or explicit 2.5 kg dumbbell setups.
9. **Keep the ordinary path evidence-honest and fast.** No mandatory daily check-in, RIR entry or explanation step before logging; suggestions never auto-log/auto-complete.
