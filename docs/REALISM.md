# Realizm rejasi: suyak ostidan miyagacha va odam boshi (RL)

> Yaratildi 2026-11-24 (foydalanuvchi talabi: "hammasi juda general, har detalga alohida agent"). Hujjat `docs/SURGERY.md` ning davomi.
> **Qaror (foydalanuvchi, 2026-11-24):** agentlar **aralash** (sahnaga tegadigan kod — Claude/subagentlar; asset va tadqiqot — Antigravity yo'laklari);
> hozir ochiladigan yo'laklar: **A) anatomiya (suyakdan miyagacha)** va **B) odam boshi (teri va yumshoq to'qima)**; sifat — **tibbiy video darajasi,
> Mac Chrome da ≥ 30 FPS** (iPad keyin). Qo'l/asboblar (C) va stol/xona (D) keyinroq. Anatomiya yo'li: **litsenziya muammosi bo'lmasin VA real chiqsin** → quyidagi 2-bo'lim.

## 0. Hozirgi muammolar (kuzatuv va o'lchov)

1. Suyak teshilgach (SX-4) pastda **havo**: tomirlar va miya havoda muallaq ko'rinadi. Oraliq qatlamlar yo'q: arachnoid, subaraxnoidal likvor, pia, subdural bo'shliq.
2. O'lchov (Kocher nuqtasi, o'ng): suyak 6.03 mm; qattiq parda (`g-cerebral-hemisphere-segment-of-dura-mater`) suyak tagida 6.09 mm da — **dura bor**.
   Meninges faqat 4 ta mesh: dura segmenti, falx, tentorium (2). Konveksitet bo'ylab to'liq dura yo'q, arachnoid va pia yo'q.
3. Miya po'stlog'i **55 ta alohida g'ijim mesh** (`telencephalon`, ≈ 3–3.5 ming yuz har biri): bitta yaxlit po'stloq yuzasi yo'q, silliq "bo'laklar". Tomirlar 246 ta mesh (437 ming yuz) — po'stloq yuzasiga **moslashmagan**.
4. Bosh terisi suyakdan offset bilan yasalgan umumiy "bo'lak" (`src/or/scalp.ts`): yuz, soch, quloq, teri qatlamlari yo'q.
5. Qo'l umuman o'xshamaydi; stol/xona sodda (C, D — keyinroq).

## 1. Maqsad qatlam ketma-ketligi (teridan po'stloqqacha; qalinliklar TAXMINIY, AG-21 manba bilan tasdiqlaydi)

| Qatlam | Taxminiy qalinlik | Hozir | Reja |
|---|---|---|---|
| Teri (epidermis + dermis) | 3–6 mm | umumiy offset mesh | B-1 |
| Teri osti yog' | 2–6 mm | yo'q | B-1 |
| Galea aponeurotica + bo'sh biriktiruvchi to'qima | 1–3 mm | yo'q | B-1 |
| Perikranium | ≈ 0.5 mm | yo'q | B-1 |
| Suyak (tashqi plastinka / diploe / ichki plastinka) | 6 mm (o'lchandi) | SX-4 voksel | tayyor |
| Epidural (potentsial) | 0 | — | A-3 |
| Dura | 0.3–1 mm | bitta segment | A-3: to'liq konveksitet |
| Subdural (potentsial) | 0 | — | A-3 |
| Arachnoid (+ trabekulalar) | 0.1–0.2 mm | yo'q | A-3 |
| Subaraxnoidal likvor | 1–5 mm (egatlarda chuqurroq) | yo'q | A-3 (shaffof suyuqlik) |
| Pia | ≈ 0.02 mm | yo'q | A-5 (yaltiroq parda sifatida) |
| Po'stloq (kulrang modda) | 2.5–4 mm | 55 bo'lak | A-1 |

## 2. Yondashuv: "litsenziya toza + real" (foydalanuvchi talabi)

Tashqi tayyor bosh modeli (litsenziya, koordinata mos kelmasligi xavfi) ham, faqat protsedural (sun'iy ko'rinish) ham emas. **Gibrid:**
- **Tuzilma** — o'z atlas meshlarimizdan (koordinatalar va nomlar saqlanadi): po'stloq yuzasi birlashtiriladi, qatlamlar undan offset bilan, tomirlar yuzaga yopishtiriladi.
- **Real detal** — ikki manbadan, ikkalasi ham litsenziyasi tekshirilgan: (a) **ochiq ma'lumotli sirt** (BigBrain, fsaverage, HCP, MNI152 CIVET va b. — AG-19 litsenziyani o'qib tanlaydi; NC ruxsat etiladi, ND yo'q) po'stloq egatlari uchun; (b) **protsedural PBR**: ho'l to'qima
  shaderi (yaltiroq parda, mikro-relyef, taxminiy sub-surface), po'stloq ranglari, tomir devori, pulsatsiya, likvor (shaffof, sinish). Teri/soch/ko'z uchun faqat **CC0 / CC BY** assetlar (masalan CC0 MakeHuman bazaviy mesh — AG-22 tekshiradi).
- Shu tufayli: litsenziya muammosi minimal (har manba `source` da), tashqi koordinata mos kelmasligi yo'q (atlasga register qilinadi), natija esa sun'iy "bo'lak" emas.

## 3. Ish paketlari

### A — Anatomiya (suyakdan miyagacha) — kod: Claude (+ subagentlar), tadqiqot: AGY
| ID | Vazifa | Kim | Tayyor mezoni |
|---|---|---|---|
| **A-0** | Audit: 5 nuqtada (Kocher, pterional, vertex, oksipital, temporal) suyak → dura → po'stloq masofalari; po'stloqdan > 1 mm uzoqdagi tomir segmentlari soni va ulushi; skrinshotlar | CC | raqamlar `docs/HISTORY.md` da; qaysi tomirlar "havoda" ekani ro'yxati; A-1…A-4 hajmi aniq |
| **A-1** | Yaxlit po'stloq yuzasi: 55 bo'lakni voksellashtirish → marching cubes → silliqlash → bitta suv o'tkazmaydigan mesh; gyrus id lari vertex yorlig'i (bosish/nom saqlanadi). Real egat tafsiloti uchun AG-19 tavsiyasi (ochiq sirt) bilan solishtirish | CC | bitta mesh, ≤ 600k yuz (LOD), nomlar saqlanadi, `audit-pick` diff 0 |
| **A-2** | Realistik po'stloq yuzasi: AG-19 tanlagan ochiq sirtni atlasga register qilish (affin + mahalliy), yoki A-1 + displacement | CC (AG-19 dan keyin) | egat chuqurligi manbaga mos; register xatosi mm da hujjatlashtirilgan |
| **A-3** | Meninges to'plami: konveksitet dura (ichki suyak yuzasidan offset 0.3–1 mm), arachnoid, subaraxnoidal likvor (shaffof suyuqlik: sinish, egatlarda chuqur), pia; dura ochish operatsiyasi (kesish, burish) | CC | suyak teshilgach: dura → likvor → po'stloq tartibi ko'rinadi, havo yo'q; kadr byudjeti ≤ 6 ms |
| **A-4** | Tomirlarni po'stloqqa yopishtirish: markaz chiziqlarini yuzaga relaksatsiya, egatlarga cho'kish; yetishmagan mayda pial tomirlarni protsedural o'stirish; ko'prik venalar → yuqori sagittal sinus; devor shaderi, arterial pulsatsiya | CC (+ AG-20 tadqiqot) | po'stloqdan > 0.5 mm uzoqda "havoda" tomir 0; vizual: tomirlar yuzaga yotadi |
| **A-5** | Ho'l to'qima shaderi va yorug'lik: pia yaltirashi, mikro-relyef, taxminiy SSS, rang (AG-21 referens) | CC | qora/yorug' rejimda screenshot, ≥ 30 FPS Mac |
| **A-6** | Dinamika: likvor oqishi dura ochilganda, miya pulsatsiyasi, brain shift (DBS modeli bilan bog'lash) | CC | videoda tabiiy; DBS shift mos |

### B — Odam boshi (teri va yumshoq to'qima)
| ID | Vazifa | Kim | Tayyor mezoni |
|---|---|---|---|
| **B-1** | Qatlamli bosh terisi (teri, yog', galea, perikranium, temporal mushak) va kesim: EVD "incision" qadamida teri kesiladi, qatlamlar ochiladi, retraktor | CC (+ AG-21 qalinliklar) | kesim chizig'i bo'ylab qatlamlar ketma-ket ko'rinadi |
| **B-2** | Real bosh/yuz: CC0/CC BY bazaviy mesh (AG-22 tanlaydi), atlas skulliga mos deformatsiya (teri qalinligi xaritasi), teri PBR + SSS, soch (kartalar), ko'z, quloq | CC (AG-22 dan keyin) | yuz tanish odam ko'rinishida; bosh suyagiga kirmaydi; ≥ 30 FPS |
| **B-3** | Steril qoplamalar, Mayfield pinlar, teri tozalash rangi, belgi chiziqlari | CC / keyin AGY asset | amaliy ko'rinish |

### Antigravity yo'laklari: avval qisqa tadqiqot, KEYIN o'zi real narsa quradi (foydalanuvchi talabi, 2026-11-24)
Har yo'lak ikki bosqich: **(1)** ≤ 1 kunlik tadqiqot hujjati (manba, litsenziya, usul tanlovi); **(2)** shu asosda **o'zi qurgan, sinovdan o'tkazilgan mahsulot**
(pipeline vositasi yoki sof modul) va qabul skripti. Sahnaga (BrainScene, orMode, UI) ulashni Claude qiladi; AGY faqat o'z fayllarida ishlaydi va `docs/handoff/<id>.md` ga
natijani, o'lchovni va screenshotni yozadi. Qabul mezoni bajarilmasa branch "tayyor" emas (AI.md 6.2).

| ID | (1) Tadqiqot | (2) QURADI | Tegadigan fayllar | Qabul (AGY o'zi yuguradi) |
|---|---|---|---|---|
| **AG-19** | Realistik po'stloq yuzasi manbalari (BigBrain, fsaverage, HCP, CIVET; litsenziya, format, MNI ga moslash) → `docs/research/cortex-surface.md` | **A-1 pipeline:** `pipeline/tools/pial_surface.py` — 55 ta `telencephalon` g'ijimini voksellashtirish (0.5 mm) → marching cubes → Taubin silliqlash → decimate (≤ 600k yuz) → bitta suv o'tkazmaydigan mesh; har vertexga gyrus id (eng yaqin asl mesh) | `pipeline/tools/pial_surface.py`, `public/meshes/gross/pial-unified.glb` (gitignore), `data/gross_pial_labels.json`, `scripts/audit-pial.py`, `pipeline/README.md` (retsept) | watertight; hajm asl birlashmadan ±3 %; Hausdorff ≤ 0.6 mm; yorliqlar 100 %; vaqt va hajm yozilgan |
| **AG-20** | Pial tomirlar realizmi (ochiq to'plamlar, protsedural o'stirish adabiyoti, devor/rang/pulsatsiya) → `docs/research/pial-vessels.md` | **A-4 vosita:** `pipeline/tools/vessel_snap.py` — tomir meshlarining markaz chizig'i va radiusi, po'stloq yuzasiga ≤ 6 mm ichida bo'lganlarni relaksatsiya bilan yuzaga yopishtirish (egatga cho'kish); `pial_vessels_grow.py` — yuzada mayda tomirlarni o'stirish (space colonization) | `pipeline/tools/vessel_snap.py`, `pipeline/tools/pial_vessels_grow.py`, `public/meshes/gross/vessels-snapped.glb`, `scripts/audit-vessels.py` | yuzaga ≤ 6 mm yaqin tomir uzunligining ≥ 95 % i po'stloqdan ≤ 0.5 mm; o'z-o'zini kesish 0; hajm (yuz soni) ≤ asl × 1.5 |
| **AG-21** | Qatlam qalinliklari va to'qima ranglari (DOI/PMID) → `docs/research/layer-thickness.md` (REALISM.md 1-bo'lim jadvalini tasdiqlash/tuzatish) | **A-3 generator:** `pipeline/tools/meninges_shells.py` — ichki suyak yuzasidan dura (konveksitet), po'stloqdan arachnoid va pia qobig'i (qalinlik xaritasi bilan), likvor hajmi chegarasi; `src/or/anatomy/layers.ts` — qalinliklar `Sourced<T>` bilan tipli | `pipeline/tools/meninges_shells.py`, `public/meshes/gross/meninges-*.glb`, `src/or/anatomy/layers.ts`, `scripts/audit-meninges.py` | qobiqlar bir-birini kesmaydi; o'lchangan qalinlik jadvaldagi diapazonda; suyak tagidagi dura mavjud dura meshiga mos (≤ 1 mm) |
| **AG-22** | Real bosh/yuz assetlari (CC0/CC BY: MakeHuman/MPFB, Smithsonian 3D va b.), teri PBR, soch, ko'z, quloq → `docs/research/head-assets.md` | **B-2 vosita:** `pipeline/tools/head_fit.py` — bazaviy boshni atlas skullga non-rigid moslash (teri qalinligi xaritasi bilan, suyakka kirmaydi) → `public/or/head.glb` + teri teksturalari | `pipeline/tools/head_fit.py`, `public/or/head.glb`, `public/or/skin/*`, `scripts/audit-head.py`, `ATTRIBUTION.md` | teri–suyak masofa ≥ minimal qalinlik hamma joyda; kirish 0; ≤ 150k yuz; fayl ≤ 20 MB |
| **AG-23** | (tadqiqot qisqa) ho'l to'qima shaderi: SSS taxminlari, ho'l yuza modellari, real vaqtli usullar → `docs/research/wet-tissue-shading.md` | **A-5 modul:** `src/or/anatomy/wetTissue.ts` — three.js material quruvchi (po'stloq/pia/tomir/dura/teri preset), `onBeforeCompile` bilan, `clippingPlanes` ga tegmaydi; mustaqil sinov sahifa `scripts/shader-demo.html` va skript (qora/yorug', FPS o'lchovi) | `src/or/anatomy/wetTissue.ts`, `scripts/shader-demo.html`, `scripts/shot-shader.mjs` | demo sahifada har preset screenshot (qora+yorug'); Mac Chrome da ≥ 60 FPS demo, sahna ichida ≥ 30 FPS ni Claude tekshiradi |

Tartib: AG-19 (A-1) birinchi (hammasi unga tayanadi; AG-20 va AG-21 tadqiqot bosqichi parallel, qurish bosqichi A-1 natijasi bilan); AG-22 va AG-23 mustaqil, parallel.
**Branch asosi: `origin/sx/main`** (`git switch -c ag/<id> origin/sx/main`): `src/or/` va `public/or/` faqat shu branchda bor. Yangi `src/or/anatomy/` papkasi AGY niki (sof modullar); sahnaga ulash `src/or/` boshqa fayllarida Claude'da.

## 4. Tartib

1. **A-0 audit** (CC, 1 sessiya) — hajm aniq bo'ladi; shu paytda AG-19…AG-23 parallel boshlanadi.
2. **A-1 → A-3 → A-4** (ketma-ket, po'stloq yuzasi hammasiga asos); A-2 AG-19 tayyor bo'lgach.
3. **B-1** (A-3 bilan parallel mumkin, boshqa fayllar), **B-2** AG-22 dan keyin.
4. A-5, A-6, B-3 — oxirida.
5. Keyin: C (qo'l, asboblar), D (stol, xona) — shu hujjatga qo'shiladi.
Har bir paket: screenshot (qora + yorug'), kadr byudjeti o'lchovi, referens bilan yonma-yon solishtirish; har yangi funksiyaga PhD darajasidagi imkoniyat (masalan: qatlam qalinligi xaritasi eksporti, po'stloq–suyak masofa xaritasi).

## 5. Xavflar

- Birlashtirilgan po'stloq yuzasi tanlash (bosish, yorliq, `audit-pick`) dvigatelini buzmasligi kerak: tanlash gyrus bo'laklari bo'yicha qoladi, ko'rinish yaxlit mesh bilan.
- Po'stloq mesh hajmi va likvor shaderi Mac FPS ga ta'siri: LOD va chunk bo'yicha yuklash.
- Ochiq sirt (BigBrain/fsaverage) va BodyParts3D tomirlari orasidagi register xatosi: tomirlar A-4 da yuzaga moslanadi, shuning uchun mm xato ko'rinmaydi, lekin anatomik aniqlik o'lchovi (register xatosi) hisobotga yoziladi.
- Real teri/yuz assetlari uchun CC0 sifati noaniq: bo'lmasa B-2 protsedural (displacement + PBR) bilan boshlanadi.
- Bu hujjatdagi qalinliklar TAXMINIY; klinik aniqlik talab qilinadigan joyda AG-21 manbasisiz ishlatilmaydi.

## 6. Holat, bosqichlar va keyingi qadam (yangilandi 2026-12-11)

> **2026-12-23: joriy holat va amaldagi promptlar `docs/handoff/NEW-CHAT.md` da.** Quyidagi jadval va 6.2–6.3 promptlari tarix uchun; ular bo'yicha
> ish boshlamang. O'zgargani: bosh uchun `rl-head` tanlandi (AG-22 birlashtirilmaydi), AG-23 va AG-24 keldi, `rl-*` ishlari `int/rl` da.

### 6.1 Bosqichlar xaritasi (kim, holat)

| # | Bosqich | Kim | Holat | Natija / qayerda |
|---|---|---|---|---|
| 0 | Sessiya boshi: `git fetch`, `ag/*` ni ko'rish | CC | har sessiya | AI.md 6.1–6.2 |
| 1 | **A-0** audit + qabul asbobi `scripts/audit-anatomy.mjs` | CC | ✅ 2026-11-25 (`5f7eb56`) | HISTORY "RL-A A-0", `docs/audit/anatomy-a0*.json/png` |
| 2 | **Qatlam dvigateli** (vaqtinchalik): `src/or/anatomy/` shells, `LayerStack`, likvor shaderi, `DuraOpening`, `LayersPanel` | CC | ✅ 2026-11-25 (`783f63c`) | to'lmagan bo'shliq 65.4 % → 4.0 % (yoriqsiz 1.68 %); `shot-layers` 15 ✓ |
| 3 | **B-1** qatlamli bosh terisi, kesma, retraktor; EVD `incision` ga ulangan | CC | ✅ 2026-11-25 (`38cd34b`) | `HeadLayers`; `shot-head` 15 ✓ |
| — | **AG-19** tadqiqot + `pial_surface.py` (A-1 yaxlit po'stloq) | AGY | ✅ 2026-12-11 tekshirildi, birlashtirildi | 500k yuz, watertight, hajm +0.16 %, yorliqlar 100 %; HD95/99 ✅, HD100 3.217 mm — ko'rinish meshi sifatida qabul qilindi |
| — | **AG-20** tadqiqot + `vessel_snap.py`, `pial_vessels_grow.py` (A-4) | AGY | ✅ 2026-12-11 birlashtirildi | AGY auditi 98.5 % (≤ 0.5 mm) qayta chiqdi; mustaqil audit buni tasdiqlamadi (muallaq 12.3 %) |
| — | **AG-21** tadqiqot + `meninges_shells.py`, `layers.ts` (A-3) | AGY | ✅ 2026-12-11 birlashtirildi | pia va qalinliklar ulandi; dura/araxnoid/likvor mesh'lari ishlatilmaydi (subdural oraliq median 0.9, p90 6.4 mm) |
| — | **AG-22** real bosh/yuz (CC0) + `head_fit.py` (B-2) | AGY | 👀 branch keldi (`88ec194`), **tekshirilmagan** | `rl-head` sessiyasi bilan ustma-ust — bittasini tanlash kerak |
| — | **AG-23** ho'l to'qima shaderi `wetTissue.ts` + demo (A-5) | AGY | ⏳ boshlanmagan | REALISM 3-bo'lim jadvali |
| 4 | **AG-19/20/21 ni tekshirish** va `sx/main` ga `--no-ff` | CC | ✅ 2026-12-11 | 9 DOI Crossref ✓, AGY auditlari qayta yugurildi |
| 5 | **A-1 ulash:** yaxlit pial sirt, tanlash 55 gyrusda | CC | ✅ 2026-12-11 | `realMeshes.ts`; `audit-pick` diff 0; LOD yo'q |
| 6 | **A-3:** likvor pia gacha, qalinliklar `layers.ts` dan | CC | 🔨 qisman | bo'shliq 1.43 % ✗ (maqsad ≤ 1 %), kirish 1 ✗ |
| 7 | **A-4 ulash:** po'stloqqa yopishgan tomirlar | CC | 🔨 qisman | muallaq 12.3 % ✗ (maqsad ≤ 5 %); pulsatsiya yo'q |
| 8 | **A-5:** AG-23 `wetTissue` presetlari sahnaga; **FPS o'lchovi Mac Chrome da** (≥ 30) | CC | ⏳ (AG-23 dan keyin) | foydalanuvchi o'z brauzerida tasdiqlaydi |
| 9 | **B-2:** AG-22 `head.glb` (teri PBR, soch, ko'z), `HeadLayers` bilan moslash; keyin **B-3** (qoplamalar, Mayfield, belgi) | CC | ⏳ (AG-22 dan keyin) | |
| 10 | **A-2** real egatlar (AG-19 tavsiyasi), **A-6** likvor oqishi, pulsatsiya, brain shift | CC | ⏳ oxirida | |
| 11 | **C** (qo'l, asboblar) va **D** (stol, xona) — rejasi shu hujjatga qo'shiladi | CC + AGY | ⏳ keyin | foydalanuvchi ochadi |

**Parallel sessiyalar (CC, 2026-12-03 ochilgan, `review/AG-19` dan):** `rl-head` (bosh/teri; `claude/rl-head-fab10b`, port 3022 — yarim ish, commit yo'q),
`rl-hands` (jarroh qo'llari; `claude/rl-hands-a95dbd`, 3023), `rl-open` (lokal qatlamma-qatlam ochish; `claude/rl-open-6e9607`, 3024) — oxirgi ikkitasida
fayl o'zgarishi yo'q. 2026-12-11 holatida uchalasi to'xtagan. `sx/main` ga ularni faqat asosiy sessiya tekshirib birlashtiradi.

**Ochiq qarorlar (foydalanuvchi):** (a) bosh uchun AG-22 yoki `rl-head`; (b) to'xtagan uch sessiyani davom ettirish.
`public/meshes` hamma worktree uchun umumiy symlink (`../neuro-atlas/public/meshes`); pipeline'lar 2026-12-11 da qayta yugurilgan.

**Sinalmagan (hamma bosqich uchun umumiy):** Mac Chrome da FPS va kadr byudjeti hali o'lchanmagan (headless dasturiy GL); vaqtinchalik qobiqlar va bosh terisi qalinliklari TAXMINIY (AG-21 kelgach almashadi).

### 6.2 Claude Code — yangi chat prompti (primary)

```text
Neuro Atlas — shlemsiz VR jarrohlik simulyatori, CC roli (mantiq, integratsiya, tekshiruv). Ish papkasi /Users/apple/Documents/Loyihalar/neuro-atlas-sx,
branch sx/main, port 3021. Javoblar o'zbekcha, kod izohlari inglizcha. Avval qisqa reja ko'rsating.

O'QING: docs/REALISM.md (6-bo'lim — holat jadvali va KEYINGI qadam), AI.md 6.1–6.2 va 9 (taxta), docs/HISTORY.md oxirgi 3 bo'lim
("RL-A A-0", "RL-A 2-qadam", "RL-B B-1"), CLAUDE.md. docs/SURGERY.md — faqat kerak bo'lsa.
HOLAT: A-0 ✅, B-1 ✅, AG-19/20/21 birlashtirilgan, A-1 ✅, A-3 va A-4 qisman (audit-anatomy --strict 1/4). AG-22 keldi — TEKSHIRILMAGAN.
branchlari keldi — TEKSHIRILMAGAN. AG-22, AG-23 hali yo'q.
KEYINGI QADAM (REALISM 6.1, 4-qator): AG-19 → AG-21 → AG-20 ni AI.md 6.2 bo'yicha tekshiring (qamrov — faqat "Tegadigan fayllar"; kod o'qish; AGY audit
skriptlarini qayta yuguring; 3–5 DOI Crossref), foydalanuvchiga xulosa, rozilik bilan sx/main ga --no-ff. AG-20/21 asosi master (48e4eb1) — birlashtirishda
faqat ularning fayllari kelishini tekshiring. AG-19 HD100 ❌ — foydalanuvchidan qaror so'rang (tavsiya: ko'rinish meshi sifatida qabul).
Keyin 5→6→7: A-1 (pial-unified.glb ko'rinishi, tanlash 55 gyrus bilan, audit-pick 0), A-3 (AG-21 qobiqlari LayerStack ga, layers.ts dan qalinliklar —
HeadLayers ham), A-4 (vessels-snapped.glb). Har biridan keyin: NA_URL=http://localhost:3021/ node scripts/audit-anatomy.mjs --strict (maqsad: 4 ✓).
public/meshes (gitignore): pipeline'ni sx worktree'da yuguring yoki ../neuro-atlas-ag/public/meshes/gross/ dan nusxa oling — qaysi biri, hisobotda ayting.
QOIDALAR: master ga KOD yo'q (faqat hujjat); sx/main ga commit+push. Commit oldidan npx tsc -p tsconfig.app.json --noEmit && npm run build && rm -rf dist;
prettier --no-semi --single-quote --print-width 180; commit xabari o'zbekcha (nima va NEGA) + "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>".
Testlar (NA_URL=http://localhost:3021/): audit-anatomy (--strict), shot-layers, shot-head, shot-evd, shot-evd-ui, shot-drill, shot-drill-ui, shot-dbs,
shot-dbs-ui, shot-skill, shot-or, shot-tools, audit-pick (diff 0), audit-lesions (0). Uzoq skriptlarni fonda faylga yozdirib kuting (Monitor/until).
Dasturiy GL sekin: testlarda rig.manual + tick(1/60). OR rejimida dev tutqichlari: __orMode.anatomy() / dura() / head() / evd().
Atlas suyaklari juft yupqa qatlam (parity), koordinatalar MNI mm (sahna (−x,z,y)). Har yangi funksiyaga PhD darajasidagi imkoniyat taklif qiling.
Sinalmagan narsani ochiq yozing (ayniqsa Mac FPS). Bosqich oxirida: REALISM.md 6.1 jadvali, AI.md taxtasi, HISTORY.md yangilansin.
```

### 6.3 Antigravity (AGY) — yangi chat prompti (primary)

```text
Neuro Atlas — Antigravity roli: tadqiqot + o'zi QURADI (pipeline vositasi yoki sof modul) + qabul skripti. Ish papkasi ../neuro-atlas-ag (port 3020),
javoblar o'zbekcha, kod izohlari inglizcha. O'QING: AI.md 2, 4, 5.1–5.3 (qoidalar, protokol, handoff shabloni), docs/REALISM.md 1–3 va 6.1 (holat jadvali).
SIZNING NAVBATINGIZ (parallel, mustaqil):
  1) AG-23 — ho'l to'qima shaderi: docs/research/wet-tissue-shading.md (qisqa) + src/or/anatomy/wetTissue.ts (three.js material quruvchi: po'stloq, pia,
     tomir, dura, teri presetlari; onBeforeCompile, clippingPlanes ga TEGMAYDI, clearcoat 0) + scripts/shader-demo.html + scripts/shot-shader.mjs
     (har preset qora+yorug' screenshot, demo FPS). Qabul: REALISM.md 3-bo'lim jadvali.
  2) AG-22 — real bosh/yuz: docs/research/head-assets.md (faqat CC0 / CC BY, litsenziya sahifasidan iqtibos; CC BY-ND TAQIQ) + pipeline/tools/head_fit.py
     (atlas skullga non-rigid moslash, suyakka kirmaydi) → public/or/head.glb + public/or/skin/* + scripts/audit-head.py + ATTRIBUTION.md. Qabul: REALISM 3.
     Eslatma: bosh terisi qatlamlari (B-1) CC da allaqachon bor — src/or/anatomy/headLayers.ts (HEAD_FRACTIONS); head.glb shu qatlamlar ustiga tushishi kerak.
BRANCH: har vazifa — git fetch && git switch -c ag/<id> origin/sx/main (MASTER EMAS: src/or/ faqat sx/main da; AG-20/21 master dan ochilgan edi — takrorlamang).
QOIDALAR: faqat vazifa jadvalidagi "Tegadigan fayllar"; src/or/ ning boshqa fayllariga, BrainScene, orMode, UI ga tegmang (ulashni Claude qiladi);
data/raw va public/meshes commit qilinmaydi; Python — pipeline/.venv/bin/python; manbalar DOI → Crossref API sarlavhasi bilan tekshiriladi.
YAKUN: tsc + build o'tsin; o'z qabul skriptingizni yuguring va raqamlarni docs/handoff/<id>.md ga yozing (AI.md 5.3 shabloni: nima qilindi, fayllar,
tekshiruv, ochiq savollar, "Oddiy tilda" bo'limi, screenshotlar docs/handoff/<id>/); mezon bajarilmasa — "tayyor emas" deb ochiq yozing.
git push origin ag/<id>. Holat taxtasini (AI.md 9) O'ZGARTIRMANG — uni faqat Claude yangilaydi.
KEYIN (foydalanuvchi ochganda): C (qo'l, asboblar) va D (stol, xona) yo'laklari — REALISM.md ga qo'shiladi.
```
