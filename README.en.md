# HemaVision Lite

[![tests](https://github.com/zhansaya-afk/hemavision-lite/actions/workflows/tests.yml/badge.svg)](https://github.com/zhansaya-afk/hemavision-lite/actions/workflows/tests.yml)
[![version](https://img.shields.io/badge/version-1.2.9-blue)](CHANGELOG.md)
[![license MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![open app](https://img.shields.io/badge/open-PWA-orange)](https://zhansaya-afk.github.io/hemavision-lite/)

[Русский / Қазақша](README.md) · **English**

**An offline app that screens for anemia risk from a photo of the inside of the lower eyelid.**
It does not diagnose: it shows a risk scale (low / medium / high) and tells the user when to get a blood test.
It does not measure hemoglobin.

- Runs in the phone browser and **works without internet** after the first load (PWA).
- The photo **never leaves the phone**: no server, no analytics, no CDN, no network requests after installation.
- Flow: short survey → camera with quality check → mark the eyelid and the white of the eye → colour indices → risk zone → report for the doctor (PDF) → history.
- Interface languages: Kazakh and Russian.

## The problem

In Kazakhstan about 28.7% of women aged 15–49 have anemia (WHO estimate, 2019). In villages the hard part is getting to a blood test:
a nurse at a district hospital in the Karaganda region wrote to us that of the 30–40 people she refers each month, 20–25 are tested.
The barriers she named are distance, time and money. HemaVision is meant to help a village nurse decide who should get a blood test first.

## For judges and mentors: check it in 2 minutes

| Step | What to do | What you will see |
|---|---|---|
| 1 | Open **https://zhansaya-afk.github.io/hemavision-lite/** on a phone or laptop | Start screen, RU / KZ switch |
| 2 | Fill in the survey (age, sex, complaints) | Children under 5 are refused; red flags send the user to a doctor |
| 3 | Take a photo of the eyelid or press "Upload photo" | Camera: oval frame and live light and blur check. An uploaded photo is checked after marking (step 5) |
| 4 | Trace the pink part of the lower eyelid with a finger and tap the white of the eye (diagram on screen) | Which tissue the answer is based on |
| 5 | See the result and open "Report for the doctor" | Quality check (overexposure, coloured light, blur; a bad photo gets "estimate unreliable" with no numbers), then a low / medium / high zone without a hemoglobin number; PDF via print |
| 6 | Ask the assistant, e.g. "қан анализін қашан тапсыру керек?" (when should I get a blood test?) | Answer from the offline knowledge base in the language of the question |
| 7 | Turn on airplane mode and open the app again | Everything works offline; the photo is not sent anywhere |

Where to check that the numbers and code are honest:

- Accuracy and limits: [`model/metrics.md`](model/metrics.md): 211 adults from the open Eyes-defy dataset (clip-on lens photos, not a smartphone), patients never seen in training: AUC 0.65 [0.57; 0.73], sensitivity 0.80, specificity 0.38; within Italy AUC 0.89, within India 0.51 (no signal). Our earlier figure AUC 0.79 relied on the difference between countries; the analysis is in [`model/feature_compare.md`](model/feature_compare.md). **Accuracy on smartphone photos has not been measured yet.**
- Privacy: [`PRIVACY.md`](PRIVACY.md): no server and no analytics, the photo is not stored.
- Tests: `npm test` (Node 18+): the JS formulas are checked against a reference from the research Python code.
- Research behind the scale: [github.com/zhansaya-afk/jjghg](https://github.com/zhansaya-afk/jjghg).

This is risk screening, not a diagnosis: at medium and high risk the app advises a complete blood count.

## Research base: repository [jjghg](https://github.com/zhansaya-afk/jjghg)

HemaVision Lite is the mobile part of the project. Before it came a research stage in Python (autumn 2026);
the code is open at **[github.com/zhansaya-afk/jjghg](https://github.com/zhansaya-afk/jjghg)**:

| In the research (Python, Google Colab) | How it relates to the app |
|---|---|
| Colour formulas `anemia/color.py` (sRGB↔linear, CIELAB, HSI, EI, HHR) | Reference: the formulas in `src/color.js` are checked against it by a test (`tools/make_golden.py` → `tests/golden.json`) |
| Automatic eyelid and sclera detection, segmenter trained on doctors' masks from Eyes-defy | The app uses manual marking for now: it is more reliable in a browser and shows which tissue the answer is based on |
| Two-tissue model, evaluated only on unseen patients (`scripts/evaluate.py`) | Both models are trained on the same open Eyes-defy dataset; the app uses a simplified eyelid-only scale (see "Honest numbers") |
| Country effect: research core AUC 0.87 overall, ≈ 0.78 within one country | This is why the app and its reports say that smartphone accuracy is not verified |
| Phantom experiment: 4 phones × 3 lights ([docs/phantom](https://github.com/zhansaya-afk/jjghg/tree/main/docs/phantom)), the main test **failed** | Hence the coloured-light check on the white of the eye and the "retake" refusal under coloured light |
| AI Personalizer built on rules and a knowledge base (RU + KZ), pilot protocol | The app has its own light offline version of the assistant (22 topics, RU/KZ) |

## Try it in 1 minute

1. Open **https://zhansaya-afk.github.io/hemavision-lite/** on a phone (Chrome on Android or Safari on iPhone).
2. Android: menu ⋮ → "Install app". iPhone: "Share" → "Add to Home Screen".
3. Turn on airplane mode and open the app from the home screen: everything works.
4. No camera or a black screen: use the "Upload photo" button.

Locally: `python3 -m http.server 8000` in the repository root → `http://localhost:8000` (the camera needs https or localhost).

## Screenshots

| Survey | Marking the tissue | Result and plan | Assistant | Report for the doctor |
|---|---|---|---|---|
| ![](docs/screenshots/03_survey.png) | ![](docs/screenshots/05_roi.png) | ![](docs/screenshots/06_result.png) | ![](docs/screenshots/12_assistant.png) | ![](docs/screenshots/07_report.png) |

The eye in the screenshots is a drawing, not a photo of a person. The interface is in Russian/Kazakh.

## Architecture

```
index.html ─ app.js (screens, session state)
  ├─ src/personalizer.js  survey: refusal under 5, red flags, notes (teenagers, pregnancy)
  ├─ src/assistant.js     personal plan + assistant: search over kb/*.json, red flags
  ├─ src/camera.js        rear camera, oval frame, capture; fallback: file upload
  ├─ src/quality.js       light, overexposure, sharpness (Laplacian), is the eyelid visible, light colour from the sclera
  ├─ src/roi.js           manual marking: brush on the eyelid, taps on the white of the eye
  ├─ src/color.js         sRGB↔linear, CIELAB, HSI, EI, HHR: pure functions
  ├─ src/features.js      tissue mask (no glare, shadows, lashes), white balance by sclera, medians
  ├─ src/risk.js          model.json → probability → zone; bad quality → "estimate unreliable", no numbers
  ├─ src/report.js        report for the doctor (browser print to PDF)
  ├─ src/store.js         history in IndexedDB on the phone
  └─ sw.js, manifest      offline: all files cached, responses only from cache
tools/  train_model.py (Colab: training the scale), make_golden.py (formula reference), make_i18n.py (texts)
tests/  node --test: formulas vs reference, quality, scale, survey rules
```

**Why manual marking.** We do not guess where the eyelid is: the user traces the pink tissue with a finger,
and the program removes glare, shadows and lashes inside the marking. This is more reliable than automatic
segmentation in a browser and makes the answer checkable: you can see which tissue it is based on.

**Why the white of the eye.** The sclera is almost white, so it shows the colour of the light. The app uses it only
as a **check**: if the sclera is strongly yellow or blue (|b\*| > 15) or in shadow, it refuses with "retake" and no numbers.
**White balance by the sclera is not applied in the scale:** the scale was trained on eyelid features without it (Eyes-defy
has no sclera marking, `feature_set: "raw"`). The balancing code (linear RGB, von Kries model) exists in `src/features.js`
and is tested, but does not affect the answer: it does not currently protect against warm or evening light; only the refusal does.

## AI Personalizer (offline assistant)

After the result the app builds a **personal plan** (`src/assistant.js → personalPlan`): rules based on the risk zone
and survey answers. Red flags come first, then when to get a blood test, what to tell the doctor (heavy periods,
pregnancy, adolescence), no self-treatment with iron, nutrition, the report for the doctor. **Survey answers never change the photo-based zone.**

The **assistant** answers questions from its knowledge base (`kb/ru.json`, `kb/kk.json`, 22 topics, Russian and Kazakh):
- semantic search: TF-IDF over character 3–4-grams with an "anchor": a topic is considered only if it shares
  a word stem with the question; the answer language follows the question language;
- safety before search: red flags in the question (chest pain, fainting, blood in stool,
  bleeding) → advice to see a doctor today, 103/112;
- weak match → an honest "I did not find an answer", not a random topic; the app shows how it understood the question;
- the base contains no drug names or doses (checked by a test). Works offline, sends nothing.

Search check: held-out set `tests/assistant_holdout.json`, 20 new questions written after tuning.
First run: **14 of 20 correct (70%)**; in version 1.2.7: **15 of 20** (the base was not tuned on these questions),
0 missed urgent cases, off-topic questions → "I don't know".
This is a small set from one author, not an independent evaluation.

## Formulas

All features are medians over clean tissue pixels, not the colour of an average pixel.

| Index | Formula | Meaning |
|---|---|---|
| EI (Erythema Index) | log10(R) − log10(G) | hemoglobin absorbs green → pallor lowers EI |
| a\* (CIELAB, D65) | from linear RGB via XYZ | redness |
| L\* | lightness | for reference only, not in the scale (it picks up the country) |
| HHR (High Hue Ratio) | share of pixels with HSI hue \|H\| < 10° | share of "red" tissue; reference only, not in the scale (picks up country and light) |
| rel_lRG | ln((R/G)eyelid / (R/G)sclera), linear RGB | eyelid colour relative to the sclera, the light cancels out (computed, not in the scale yet) |

## Tests

```bash
npm test          # = node --test, needs Node 18+
```

The JS formulas are checked against the reference `tests/golden.json` (15 colours + a synthetic frame with glare and lashes):
Lab tolerance 0.2 (OpenCV computes gamma from a table), everything else 1e-3. Separate tests check that
a "warm" light multiplier cancels out in eyelid/sclera ratios, that the "unreliable" zone never shows
a probability, that survey answers do not change the photo zone, and that both model coefficients have the sign "paler → higher risk".

On GitHub the tests run automatically on every change (Node 18 and 22, `.github/workflows/tests.yml`);
the result is the "tests" badge at the top.

## Risk scale and honest numbers

The scale is a logistic regression on 2 eyelid features (EI and a\*), `model/model.json`
(version `logreg-2026-12-15`). Before version 1.2.9 it had 4 features (EI, a\*, L\*, HHR); L\* and HHR were removed, see
below and [`model/feature_compare.md`](model/feature_compare.md). It was trained with `tools/train_model.py` in Google Colab on the open
Eyes-defy-anemia dataset (adults, Italy and India, clip-on macro lens + LED photos). Evaluation is per patient
(StratifiedGroupKFold, 5 folds); zone thresholds are chosen only on training folds. Full output: `model/metrics.md`.

| Metric | Value (211 patients, 41% with anemia by WHO criteria) |
|---|---|
| AUC, all | 0.65 [95% CI 0.57; 0.73] |
| AUC within Italy (122, 19% anemia) | 0.89 [0.83; 0.95] |
| AUC within India (89, 71% anemia) | 0.51 [0.38; 0.65], chance level |
| Sensitivity at the "low risk" threshold | 0.80 [0.71; 0.87] |
| Specificity at the same threshold | 0.38 [0.30; 0.47] |
| Share with anemia in zones: low / medium / high | 26% (65) / 38% (108) / 74% (38) |
| Baseline "country only" | AUC 0.74 |
| Baseline "always normal" | accuracy 0.59, AUC 0.5 |

How to read this honestly:

- **Why the AUC went down.** The previous scale (EI, a\*, L\*, HHR) gave AUC 0.79, but within India 0.41, which is
  worse than a coin. HHR is almost 0 for everyone in India and 0.28 on average in Italy: it is a country feature (the tint of the frames), not
  an anemia feature, and it is also the most light-sensitive. L\* had the sign opposite to physiology (darker eyelid → higher risk).
  Country alone gives AUC 0.74, almost all of the old 0.79. The new scale is more honest: both coefficients have the sign
  "paler → higher risk", and its AUC does not rely on the country.
- The zones are now in order: 26% → 38% → 74% anemia. "Low risk" is not "healthy": 26% of the people in the low zone had anemia,
  and within India 68% (17 of 25), the same as in the medium zone. The other price is low specificity: at sensitivity 0.80
  the scale advises a blood test to many healthy people. For screening this is an acceptable error, but not a reason to boast about accuracy.
- Within India there is no colour signal for any feature set (a model trained only on India gives AUC ≈ 0.5).
  We do not know why: different frames, a different share of anemia, different skin. So transfer to Kazakhstan is not guaranteed.
- This is not an independent evaluation: one dataset, one lens, one protocol.
- The scale was trained on features without white balance (the dataset has no sclera marking), so the app computes them the same way
  (`feature_set: "raw"`). Marking the white of the eye is needed only to check for coloured light: under coloured light the app refuses without numbers.
  The app still computes L\* and HHR and shows them in the report for reference; they are not part of the scale.
- **Accuracy on smartphone photos has not been measured.** A phone is a different domain. This is the main limitation
  and the next step (a pilot with a blood test on the same day).

## Privacy and security

- No network requests after installation: check in DevTools → Network in airplane mode.
- CSP: `default-src 'self'`, only our own scripts, no inline code and no third-party domains.
- The photo is not stored by default; history keeps only numbers. A thumbnail only if the user ticks the box.
- "Delete all history" is one button. Details: `PRIVACY.md`.

## Limitations

- Not a diagnosis and not a hemoglobin measurement.
- The scale is built on photos of adults taken with a macro lens (AUC 0.65 on them, no signal within India); not verified on smartphones.
- Yellow light, flash, make-up and eye inflammation distort colour.
- Children under 5 are refused. Teenagers and pregnant women get a warning "the result is less reliable".

## Roadmap

Done:

- [x] Research on the open Eyes-defy dataset: colour formulas, segmentation, model, patient-level evaluation ([jjghg](https://github.com/zhansaya-afk/jjghg)).
- [x] Phantom experiment: 4 phones × 3 lights, the main test failed, hence the refusal under coloured light.
- [x] Offline RU/KZ app: quality check, risk scale, report for the doctor, history, assistant ([CHANGELOG](CHANGELOG.md)).
- [x] Interviews with health workers: a doctor, nurses, a lab technician.
- [x] Found and removed the country confound from the scale (v1.2.9).

Next:

- [ ] Assistant: 20 new "blind" questions from the team (10 RU + 10 KZ), one honest run; answers reviewed by a doctor.
- [ ] Tissue marking: avoid accidental marks when zooming, first-use hint.
- [ ] Automatic suggestion of the eyelid and sclera (the person only confirms). Checked without people on 83 open phone photos
      with doctors' masks (Apache 2.0): overlap with the mask (IoU).
- [ ] Ethics committee application through a medical partner. A physician has agreed orally to support the pilot; the written agreement is pending.
- [ ] Pilot: consecutive adults until 30 anemia cases are reached (≈ 120–140 people),
      ordinary phone photo and a complete blood count on the same day, model frozen. We compute AUC,
      sensitivity and specificity on the phone. Stop rule set in advance: sensitivity < 80% or specificity < 70% → do not deploy.
- [ ] After the pilot: if the phone is clearly worse, retrain on these photos; registration as a medical device is a separate stage.

## Team

Team **PowerGirls**, Nazarbayev Intellectual School of Karaganda:

| Member | Role |
|---|---|
| Zhansaya Askhat | research, interviews with health workers, documentation |
| Moldir Zhomart | prototype (app) and model, checking the assistant's Kazakh answers |
| Aiym Serikbek | finance and business model |
| Kirill Nabiyev | scientific supervisor |

What the team did itself: chose the problem and the format (risk screening, not diagnosis; offline; Kazakh language),
interviewed health workers, shot the phantom experiment on 4 phones, ran training and evaluation of the research model in Google Colab,
tested the app on our own phones, corrected the assistant's Kazakh answers as native speakers, and set the assumptions of the business model.

## How we used AI

Commits authored by **"Claude"** were made by AI, so anyone can check this section against the history.

- **Tool:** Claude Code (Anthropic), an AI programming assistant.
- **What the AI did:** wrote the app code and tests from the team's tasks; trained and compared the versions of the app's risk scale
  with scripts in `tools/`; helped with calculations, including the finance model; drafted texts (the assistant's answers,
  the interface, the Kazakh translation, the README, letters and competition documents).
- **What the team did:** chose the problem, set the tasks, interviewed health workers, shot the phantom experiment,
  tested the app on phones, corrected the assistant's Kazakh answers, chose which version of the risk scale to use,
  and decided what goes into the app. Since December, changes enter through pull requests that the team merges.
- **Where the numbers come from:** accuracy comes from a script run on an open dataset ([`model/metrics.md`](model/metrics.md)),
  not from AI-generated text. There is no patient data in the repository.
- **There is no neural-network chatbot inside the app.** The assistant searches a ready knowledge base (`kb/*.json`),
  and the risk scale is a logistic regression on 2 color features. Everything runs on the phone without internet.
- **Not checked yet:** a doctor has not reviewed the assistant's answers, and a native speaker has checked only
  the assistant's Kazakh, not the Kazakh interface.

## Code, libraries, data

See `LIBRARIES.md`. The app has no third-party libraries at runtime.
Training data: Eyes-defy-anemia (Kaggle), CC BY-SA 4.0 as stated on Kaggle; images are not stored in this repository.

## Publishing on GitHub Pages

Settings → Pages → Source: "Deploy from a branch", the branch with this code, folder `/ (root)`. No build step.
