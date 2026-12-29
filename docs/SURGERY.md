# SURGERY.md: shlemsiz VR jarrohlik simulyatori, ish paketi

> **Yagona hujjat** Claude Code (CC) va Antigravity (AGY) uchun. Yo'nalish: foydalanuvchi talabi (2026-11-22/23), ya'ni
> Wraith-VR darajasidagi jarrohlik simulyatoriga **VR shlemsiz**, Mac kamerasi va aylanma yo'llar bilan yaqinlashish.
> Reja: `PLAN.md` 5.8. Boshlang'ich qatlamlar (qo'l HT-1, bosh "3D oyna" HP-1): `docs/HANDS.md`.

## 0. Qat'iy qarorlar

1. **Saytda ko'rinmaydi (foydalanuvchi qarori, 2026-12-27).** Kod `master` da bor, lekin quarkneuro.com `VITE_SIMULATOR=off` bilan quriladi: operatsiya xonasi va kamera
   funksiyalari saytga kirmaydi (`src/ui/simulator.tsx`, `scripts/check-site.mjs`). Atlasdan ularga yagona eshik: `src/ui/simulator.tsx`. Avvalgi qoida: Master'ga BIRLASHTIRILMAYDI, simulyator kodi **`sx/main`** integratsiya branchida yashaydi. Umumiy loyihaga qaysi qism
   kirishi (veb / faqat Mac / faqat iPad) keyin foydalanuvchi tomonidan hal qilinadi (AG-8 tadqiqoti shu qaror uchun).
   Master'ga faqat **hujjatlar** yoziladi: shu fayl, `AI.md` taxtasi, `PLAN.md`, AGY tadqiqotlari.
2. Master → `sx/main` yo'nalishida birlashtirish mumkin va kerak (har SX boshida, master'dagi tuzatishlar kelishi uchun).
   Teskari yo'nalishda mumkin emas.
3. **Ta'lim simulyatori.** Har operatsiya ekranida "ta'lim uchun; real bemor uchun reja emas" ogohlantirishi turadi
   (App Store 1.4.1, `docs/research/app-store.md`). Masofa va baholar "o'rtacha atlas miyasi" bo'yicha hisoblanadi; bu interfeysda yoziladi.
4. **Litsenziya.** 3D asset va teksturalar faqat **CC0 yoki CC BY** bo'ladi, CC BY-ND va "editorial" taqiqlanadi. Rhoton va
   operatsiya video-rasmlari ishlatilmaydi: vizual o'zimizniki, faktlar DOI bilan beriladi (Crossref va eutils orqali tekshirilgan).
5. **Kamera maxfiyligi.** Modellar va WASM o'z originimizdan yuklanadi. Kadr brauzerdan chiqmaydi. Kamera faqat foydalanuvchi
   yoqqanda ishlaydi va tab yashirilganda to'xtaydi.
6. **Kiritish qatlami alohida.** Dvigatel `HandFrame` / `FaceObs` / asbob holatini qabul qiladi va manbasiga qaramaydi
   (sichqoncha, MediaPipe, marker qalam, keyinchalik native Mac/iPad). Har funksiya **sichqoncha bilan ham** ishlashi shart.
7. Har SX bilan **PhD/neyroxirurg darajasidagi** imkoniyat ham qo'shiladi (o'lchov, eksport, adabiyotga bog'lash).

## 1. Sharoit (papkalar, portlar, branchlar)

| Papka | Branch | Port | Kim | Nima uchun |
|---|---|---|---|---|
| `neuro-atlas` | `master` | 3019 | Claude (integrator) | Umumiy loyiha; hujjatlar; AGY ishini tekshirish |
| `neuro-atlas-sx` | `sx/main` | 3021 | Claude Code (SX sessiyalari) | **Simulyator kodi** |
| `neuro-atlas-ag` | `ag/AG-*` | 3020 | Antigravity | Tadqiqot, kontent, asset pipeline |

`neuro-atlas-sx` papkasi bo'lmasa, uni yaratish:
```bash
cd /Users/apple/Documents/Loyihalar/neuro-atlas && git fetch origin && git worktree add ../neuro-atlas-sx sx/main
```
```bash
cd ../neuro-atlas-sx && npm ci && ln -s ../../neuro-atlas/public/meshes public/meshes
```
```bash
npx vite --port 3021 --strictPort
```
Tekshiruv (headless, sintetik qo'l va bosh; hammasi ✓ bo'lishi kerak):
```bash
NA_URL=http://localhost:3021/ node scripts/shot-hands.mjs /tmp/sx-check
```
Qolgan auditlar (`audit-pick` diff 0, `audit-lesions` 0) ham `NA_URL=http://localhost:3021/` bilan ishga tushiriladi.

**Headless'ga oid eslatmalar:** dasturiy WebGL taxminan 1.5 kadr/s ishlaydi, shuning uchun testlar `engine.ticks` ni kutadi,
vaqtni emas. Kamera yo'q, uning o'rnida `__handsDev.synthHand/synthFace` + `engine.feed/feedFace` ishlatiladi. Haqiqiy
kamera yo'li `--camera` (Chrome soxta kamerasi) bilan tekshiriladi. Dev'dagi tutqichlar: `__atlas`, `__scene`, `__hands`, `__handsDev`.

**Mavjud kod (sx/main):** `src/hands/` (tracker, engine, rig, synth, oneEuro, mapping, useHands, HandsLayer, strings),
`src/scene/sceneRef.ts`, `BrainScene` API (`externalHover/externalTap/orbitBy/dollyBy/setEye/withEye`),
`public/models/` (hand_landmarker.task, blaze_face_short_range.tflite).

## 2. Yo'l xaritasi (CC: SX vazifalari, tartib bilan)

Har SX uchun bitta sessiya, bitta yoki bir necha commit `sx/main` ga, push `origin sx/main`.

| ID | Vazifa | Bog'liqlik | Tayyor bo'lish mezoni (DoD) |
|---|---|---|---|
| **SX-1** ✅ | **Virtual operatsiya xonasi.** "Operatsiya" ko'rinishi (menyuda yoqiladi): protsedurali xona (pol, devorlar, operatsiya stoli, jarrohlik chirog'i yorug'lik konusi bilan, qoplamalar), bemor boshi (teri bosh suyagi meshidan: offset va silliqlash), soddalashtirilgan Mayfield moslamasi; "OR" yorug'lik rigi; kamera presetlari "jarroh" va "mikroskop" (tor FOV, vinyetka); HP-1 "3D oyna" bilan ishlaydi. Assetlar avval protsedurali bo'ladi, keyin AG-11 dan keladi | — | Atlasga qaytganda holat aynan tiklanadi; qora va yorug' rejim screenshot; Mac'da FPS o'lchovi (qo'l + bosh yoqilgan holda); `audit-pick` 0. **PhD:** xona masshtabi mm da, ruler/o'lchov asbobi |
| **SX-2** ✅ | **Asbob dvigateli (HT-2).** Zond, kateter va burg'u (protsedurali modellar); chimdilgan qo'l asbobni ushlaydi; uchi = chimdish nuqtasi 3D da (sirtga ray + qo'l yaqinligi orqali chuqurlik); `three-mesh-bvh` bilan eng yaqin tuzilmagacha masofa (mm) va to'qnashuv; xavf HUD'i; geympad titrashi (Gamepad API `vibrationActuator`); sichqoncha zaxirasi | SX-1 | Sintetik qo'l testi: asbob uchi koordinatasi, masofa ±0.5 mm (ma'lum nuqtaga nisbatan), to'qnashuv hodisasi. **PhD:** uchining traektoriyasi yoziladi (vaqt, xyz) |
| **SX-3** ✅ mantiq (2026-11-24, `a9ad416`) | **OP-1 EVD (ventrikulostomiya).** Kocher nuqtasi avtomatik (koronar chok = frontal va parietal suyak chegarasi; qiymatlar AG-9 dan); qadamlar: holat → belgilash → burg'u teshigi → qattiq parda → kateterni o'tkazish (yo'nalish orientirlari) → qorinchaga tushganda "likvor" signali → chuqurlik → hisobot. **Baholash:** vaqt, urinishlar soni, ideal burchakdan og'ish, uchdan Monro teshigigacha masofa, kesib o'tilgan tuzilmalar, titrash RMS, yo'l samaradorligi. CSV eksport, mashg'ulotlar tarixi va o'rganish egri chizig'i | SX-2, **AG-9**, AG-12 | Ideal va noto'g'ri traektoriyalar uchun sintetik testlar (to'g'ri va noto'g'ri baho chiqishi kerak); ogohlantirish ko'rinadi; screenshotlar |
| **SX-4** ✅ | **Suyakni burg'ulash.** Bosh suyagining kichik voksel bo'lagi (≈ 40 mm, 0.5 mm), meshdan SDF, marching cubes yoki surface nets; burg'u vokselni o'chiradi; chang zarrachalari, protsedurali ovoz (WebAudio), titrash; ichki plastinkadan o'tilsa ogohlantirish | SX-2 | Teshik chuqurligi o'lchami to'g'ri chiqadi; kadr byudjeti ≤ 8 ms (Mac). **PhD:** suyak qalinligi xaritasi |
| **SX-5** | **Kuzatiladigan qalam (6DoF).** Chop etiladigan marker (ArUco yoki AprilTag; kutubxona AG-13 tavsiyasi bo'yicha), kamera ichki parametrlari (oddiy kalibrlash), qalam uchi offseti, qo'l kuzatuvi bilan birlashtirish | SX-2, **AG-13** | Aniqlikni o'lchash protokoli (chop etilgan katakli qog'oz): xato mm da hujjatlashtiriladi |
| **SX-6** ✅ mantiq | **OP-2 DBS.** AC–PC, nishonlar (STN/GPi/Vim, AG-9), kirish nuqtasini tanlash, traektoriya xavfi (tomirlar, egatlar, qorincha), mikrodrayv, MER ovoz naqshlari (talamus → ZI → STN → SNr), makrostimulyatsiya nojo'ya ta'sirlari kontakt joyiga qarab (kapsula, medial lemnisk, III nerv) | SX-3 | Har nishon uchun ideal traektoriya testi; MER ketma-ketligi to'g'ri. **PhD:** koordinata eksporti, atlaslararo farq |
| **SX-7** | **Mikroskop va pterional** (keyinroq): CSG suyak qopqog'i, Silviy yorig'ini soddalashtirilgan ajratish, anevrizma klipsi (noto'g'ri klips → insult hududi, shikastlanish simulyatori bilan bog'lanadi) | SX-4, SX-6 | Alohida rejalashtiriladi |

## 3. Antigravity vazifalari (tafsilot `AI.md` 5.4)

Tartib: **AG-9 → AG-10 → AG-12 → AG-11 → AG-13 → AG-8**.

| ID | Nima | Natija | Qayerga birlashtiriladi |
|---|---|---|---|
| AG-9 | EVD va DBS ssenariylari (orientirlar mm, traektoriya, qadamlar, asoratlar, baholash) | `docs/research/procedures/*.md` | master (hujjat) |
| AG-10 | Operatsiya xonasi uchun ochiq assetlar ro'yxati | `docs/research/or-assets.md` | master (hujjat) |
| AG-12 | Simulyator validatsiyasi va mahorat o'lchovlari adabiyoti | `docs/research/sim-metrics.md` | master (hujjat) |
| AG-11 | AG-10 da tanlangan assetlarni yuklab, glb + Draco ga o'tkazish | `pipeline/tools/or_assets.py` va `public/or/*.glb` | **`sx/main`** (master'ga emas) |
| AG-13 | Marker kuzatuvi kutubxonalari (litsenziya, aniqlik, kalibrlash) + chop etiladigan marker | `docs/research/marker-tracking.md` | master (hujjat) |
| AG-8 | Kamera funksiyalari: veb / Mac / iPad | `docs/research/camera-platforms.md` | master (hujjat) |

## 4. Promptlar (foydalanuvchi yangi chatga nusxalaydi)

### 4.1 Claude Code: SX vazifasi (har yangi SX uchun bitta yangi sessiya)
```
Quark Neuro — shlemsiz VR jarrohlik simulyatori. Avval o'qi: docs/SURGERY.md (to'liq), keyin CLAUDE.md va AI.md 2-bo'lim.
Ish papkasi: /Users/apple/Documents/Loyihalar/neuro-atlas-sx (branch sx/main, port 3021). Papka bo'lmasa SURGERY.md 1-bo'lim bo'yicha yarat.
master'ga HECH NARSA birlashtirma; sx/main ga commit qil va origin sx/main ga push qil.
Boshida: git fetch, master'ni sx/main ga birlashtir (faqat master → sx/main), shot-hands.mjs bilan hammasi ✓ ekanini tekshir.
Keyin SURGERY.md 2-bo'limdagi navbatdagi ⏳ SX vazifani (AI.md 9-bo'lim taxtasiga qara) bajar: avval menga qisqa reja ko'rsat,
so'ng bajar. DoD dagi testlarni scripts/ ga qo'sh, 2–4 screenshot ol, tsc + build. Oxirida SURGERY.md va AI.md taxtasidagi
holatni yangila (master'da, faqat hujjatlar), docs/HISTORY.md ga tafsilot yoz (sx/main da). Javoblar o'zbekcha.
```

### 4.2 Antigravity: jarrohlik vazifalari
```
Quark Neuro loyihasi. /Users/apple/Documents/Loyihalar/neuro-atlas/AI.md ni o'qi (0–5, 7, 9-bo'limlar) va docs/SURGERY.md ni to'liq o'qi.
Sen — Antigravity, bajaruvchi. Ish papkang: ../neuro-atlas-ag (port 3020). SURGERY.md 3-bo'limdagi tartib bo'yicha taxtadagi
(AI.md 9) birinchi ⏳ vazifani ol: AG-9, AG-10, AG-12, AG-11, AG-13, AG-8. Har biri uchun `git switch -c ag/<id> origin/master`
(AG-11 bundan mustasno: `origin/sx/main` dan boshla). Faqat vazifadagi "Tegadigan fayllar"ga yoz; src/ ga tegma (AG-11 ham
faqat pipeline/ va public/or/ ga yozadi). Har manba ochib tekshirilsin (DOI → Crossref sarlavhasi, NCBI → eutils), sana bilan.
Tugagach docs/handoff/<id>.md yoz, branchni push qil va menga qisqa xulosa ber. Javoblar o'zbekcha.
```

### 4.3 Claude Code: integrator (AGY ishini tekshirish)
```
Quark Neuro. AI.md 6.1–6.2 va docs/SURGERY.md ni o'qi. origin'dagi yangi ag/* branchlarni tekshir (6.2 protokoli: qamrov, diff,
manbalarni Crossref/eutils bilan 3–5 tasini qayta tekshirish, tsc/build/auditlar). Hujjat vazifalari roziligim bilan master'ga;
AG-11 (assetlar) esa faqat sx/main ga birlashtiriladi (neuro-atlas-sx papkasida). Natijani menga ayt. Javoblar o'zbekcha.
```

## 5. Har SX uchun tekshiruv ro'yxati

- [ ] Boshida master → `sx/main` birlashtirilgan, `shot-hands.mjs` hammasi ✓.
- [ ] Yangi funksiya **sichqoncha bilan ham** ishlaydi; qo'l va bosh bilan ham ishlaydi.
- [ ] Headless test(lar) `scripts/` da (sintetik kiritish, sonli tekshiruvlar), 2–4 screenshot (≈ 900×560), qora va yorug' rejim.
- [ ] `npx tsc -p tsconfig.app.json --noEmit && npm run build && rm -rf dist`; `audit-pick` 0.
- [ ] Ta'lim ogohlantirishi (operatsiya ekranlarida). Asset litsenziyalari `ATTRIBUTION.md` da.
- [ ] Commit o'zbekcha (nima va NEGA), `Co-Authored-By` qatori; push `origin sx/main`. Master'ga faqat hujjat yangilanishlari.
- [ ] Haqiqiy kamera bilan sinalmagan narsalar ochiq yoziladi ("tekshirilmadi").

## 6. Qayta taqsimot (2026-11-23): CC — kritik va tekshiruv, AGY — qolgani

**Sabab.** AGY tez ishlaydi (AG-9, AG-10 bir kunda tugadi), CC esa har SX ga ko'p vaqt sarflaydi. Shuning uchun AGY ga **kodli, lekin
kritik bo'lmagan** ishlar ham beriladi; CC shartnoma (interfeys) yozadi, tekshiradi va xatolarni o'zi tuzatadi.

**CC da qoladi (kritik):** interfeys/tur shartnomalari (`types.ts`); SX-3 asosiy mantiq (Kocher nuqtasini mesh'lardan topish, traektoriya
baholash, Kakarla darajasi, hodisalar); SX-4 voksel dvigateli (SDF → mesh, kadr byudjeti); SX-5 poza matematikasi; SX-6 traektoriya xavfi
va AC–PC mantiqi; barcha AGY kodini tekshirish (diff, tsc, build, auditlar, screenshot), xatolarni tuzatish, `sx/main` ga birlashtirish,
Mac'dagi tezlik o'lchovi.

**AGY ga o'tadi (mantiq emas, ma'lumot, UI, tovush, test):**

| ID | Nima | Kirish (CC beradi) | Tegadigan fayllar | Qayerga |
|---|---|---|---|---|
| AG-11 | Assetlar → glb + Draco (AG-10 asosida; Sketchfab tokeni kerak) | `docs/research/or-assets.md` | `pipeline/tools/or_assets.py`, `public/or/*`, `ATTRIBUTION.md` | sx/main |
| AG-14 | Xonaga assetlarni ulash: `src/or/assets.ts` (manifest, Draco yuklash, jonli tanlov: asset yo'q bo'lsa protsedurali zaxira); stol, chiroq, bosh ramasi almashadi | `public/or/manifest.json` (AG-11), `room.ts` joylari | `src/or/assets.ts`, `room.ts` faqat `buildTable/buildLamp/buildProps` | sx/main |
| AG-15 | EVD ma'lumot va UI qobig'i: `src/or/evd/data.ts` (orientirlar, qadam jadvali, chegaralar, har qiymatda manba), uz/en matnlar, qadam yo'riqnomasi paneli (mantiqsiz), mashg'ulotlar tarixi (localStorage), o'rganish egri chizig'i, CSV eksport tugmasi | `src/or/evd/types.ts` (CC yozadi), `docs/research/procedures/evd.md` | `src/or/evd/data.ts`, `src/or/evd/strings.ts`, `src/or/evd/EvdPanel.tsx`, `src/or/evd/history.ts` | sx/main |
| AG-16 | DBS ma'lumot va MER tovushi: `src/or/dbs/data.ts` (nishonlar, AC–PC, MER jadvali, nojo'ya ta'sirlar), `merAudio.ts` (WebAudio, `merPattern(target, depthMm)` sof funksiya + tovush) | `src/or/dbs/types.ts` (CC), `docs/research/procedures/dbs.md` | `src/or/dbs/data.ts`, `merAudio.ts`, `strings.ts` | sx/main |
| AG-17 | Burg'u hissi: chang zarrachalari, WebAudio burg'u tovushi (tezlik/qarshilikka qarab), titrash namunalari | `src/or/drill/types.ts` (CC) | `src/or/drill/dust.ts`, `drillAudio.ts` | sx/main |
| AG-18 | Yagona tekshiruv: `scripts/check-all.mjs` (shot-or, shot-tools, shot-hands, audit-pick, audit-lesions, qora+yorug' screenshotlar) va bir sahifa hisobot `docs/handoff/checks/<sana>.md` | mavjud skriptlar | `scripts/check-all.mjs`, `docs/handoff/checks/*` | master + sx/main |
| AG-12, AG-13, AG-8 | Tadqiqotlar (oldingidek, faqat hujjat) | — | `docs/research/*` | master |

**Qoidalar (AI.md 4-bo'lim qoidasiga o'zgartirish).**
1. AGY `sx/main` dagi kodga **faqat jadvaldagi "Tegadigan fayllar"** doirasida yozadi, `ag/<id>` branchda (`git switch -c ag/AG-15 origin/sx/main`),
   `sx/main` ga push qilmaydi. `src/or/tools/engine.ts`, `src/or/orMode.ts`, `src/scene/BrainScene.ts`, `src/hands/*` ga tegmaydi.
2. **Shartnoma avval:** CC har vazifa uchun kichik `types.ts` yozib `sx/main` ga qo'yadi; AGY unga amal qiladi, o'zgartirmaydi
   (o'zgartirish kerak bo'lsa handoff'da yozadi).
3. AGY tugagach: `check-all` (AG-18 tayyor bo'lgach) natijasini handoff'ga qo'shadi. CC: diff o'qiydi, tsc/build/auditlar, 1–2 screenshot,
   mantiq xatosini o'zi tuzatadi (AGY ga qaytarmaydi, vaqt tejaladi), so'ng `sx/main` ga `--no-ff`.
4. Ma'lumot qiymatlari (mm, foizlar) AG-9/AG-12 hujjatlariga **izohda manba bilan** bog'lanadi; manbasiz son kiritilmaydi.

**Tartib (parallel):** CC: avval `types.ts` shartnomalari (EVD, DBS, drill), so'ng SX-3 mantig'i. AGY bir vaqtda: AG-18 → AG-15 → AG-11 → AG-14 →
AG-16 → AG-17 (AG-11 token kutadi: u bloklansa keyingisiga o'tadi). SX-4/SX-5/SX-6 mantig'i CC da, tayyor shartnoma va ma'lumot bilan.

> **Realizm (2026-11-24):** suyak ostidagi qatlamlar, tomirlar va bosh terisi bo'yicha alohida reja — `docs/REALISM.md` (RL-A, RL-B, AG-19…AG-22).
