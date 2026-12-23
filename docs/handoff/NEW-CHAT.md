# Yangi chat va agentlar uchun: OR realizmi (2026-12-23)

**Yangi chat ochsangiz:** pastdagi "1. Yagona Claude Code prompti" ni nusxalang. Antigravity uchun "2. Antigravity prompti".
Avvalgi matn (eski promptlar bilan) git tarixida: `git show 22f37e8:docs/handoff/NEW-CHAT.md`.

## Hozirgi holat

| Ish | Branch | Holat |
|---|---|---|
| Yig'ma branch | `int/rl` | bosh (RL-B2), qo'llar (RL-C1), operatsiya maydoni (RL-D1), **travma kraniotomiyasi** (RL-D2), test vositalari. Tekshirilgan |
| Bosh va teri, 2-bosqich | `rl/head-2` | kod tayyor, **birlashtirilmagan**: `RL-B3.md` yo'q, to'liq regressiya yo'q |
| Jarroh qo'llari, 2-bosqich | `rl/hands-2` | kod ishlaydi, **birlashtirilmagan**: 3 ta test xatosi, `RL-C2.md` yo'q |
| Operatsiya jihozlari (Antigravity) | `origin/ag/AG-24` | yangi, **tekshirilmagan**; faqat `src/or/props/` (11 modul), sahnaga ulanmagan |
| Ho'l to'qima shaderi (Antigravity) | `origin/ag/AG-23` | 3 ta tuzatish kodda bor (SpotLight, soya, tinch holat koordinatasi); **sahnada sinalmagan** |
| Asosiy OR | `sx/main` | `int/rl` hali birlashtirilmagan; faqat foydalanuvchi roziligi bilan |
| AG-22 boshi | `origin/ag/AG-22` | **birlashtirilmasin** (`RL-B2.md` dagi sabab) |

To'rttala branch (`rl/head-2`, `rl/hands-2`, `ag/AG-23`, `ag/AG-24`) `int/rl` bilan alohida-alohida to'qnashuvsiz birlashadi; `rl/head-2` +
`rl/hands-2` juftligi ham (2026-12-23, `git merge-tree`).

### Tekshiruv natijalari
- **`int/rl`** (2026-12-20, `6364fc2`; undan keyin faqat test vositalari qo'shildi): craniotomy 42, or 18, head 14, layers 13, tools 19,
  evd 29, drill 21, dbs 19, skill 12, audit-exposure 24 — hammasi xatosiz. hands3d da "probe undefined" xatosi bor: bu ilova xatosi (asbob qo'l
  modeli yuklanmasdan tanlansa, qo'lga tushmaydi), `rl/hands-2` da tuzatilgan.
- **`rl/hands-2`** (2026-12-23, `7dbf74c`): or 18 xatosiz; craniotomy 63 o'tdi, **1 xato**; hands3d 23 o'tdi, **2 xato**:
  1. `cr-craniotome`: qo'lning 2 nuqtasi maydonga 0.09 mm kirgan.
  2. `bipolar` (o'ng va chap): tekislangandan keyin 9 nuqta asbob ichida (0.116 mm).

  Kadr: qo'l bilan 33.8 ms, qo'lsiz 30.8 ms (median); sichqoncha harakati 3.6 ms (p95 10.2).
- **`rl/head-2`** (2026-12-23, `bbc4e91`): audit-prep 10 xatosiz (shtiftlar suyakda, suyak 5.3–8.3 mm); audit-skin: 9 ko'rinishda
  0–12 piksel sizadi (ko'z tirqishidagi tomirlar), bo'yin va kalla toza. Soch 105 ming uchburchak, +0.6 ms. shot-head 14, shot-or 18, shot-face xatosiz.
- Bu o'lchovlar headless Chrome + Mac GPU da. **Foydalanuvchining oddiy Chrome'ida tezlik va xotira sinalmagan.**

### Rasmlarda ko'rilgan kamchiliklar (2026-12-23)
Qo'llar: qaychi va klips qo'ygichni barmoqlar halqadan ushlamagandek; kraniotomda barmoqlar yoyilib, erkin turibdi; yeng bilan qo'lqop orasida
yalang'och bilak; anestetik shprits kesma boshlanganda ham joyida qolgan, teridagi do'mboqchalar haddan tashqari yirik.
Bosh: soch va qosh nuqta-nuqta, cheti keskin; bosh travma kraniotomiyasida yonga burilmagan; sochli holatda tepada dumaloq olingan joy.
Kraniotomiya: miya yuzasi tomirlari uzuq-uzuq, pulsatsiya yo'q; qon oqmaydi (faqat kichik dog'); loskut cheti qutidek; suyak oynasi 55 cm²,
og'ir travmada odatda kattaroq. Batafsil: `RL-D2.md` (`int/rl` da).

## Foydalanuvchi qarorlari (o'zgarmaydi)
- Bitta Claude Code chati, ichida subagentlar (ruxsat berilgan). Antigravity alohida.
- Asosiy qadamlar (kesma, burr teshiklari, suyak darchasi, durani ochish) qo'lda, o'lchov va xato oqibati bilan; qolganlari tugma bilan.
- Gematoma hozircha yo'q: faqat ochish va yopish.
- `int/rl` ga tekshirilgandan keyin birlashtirish mumkin; `sx/main` ga faqat foydalanuvchi roziligi bilan.
- Kamera bilan qo'l/yuz kuzatuvi to'xtatilgan. Javoblar oddiy o'zbekcha.

## Qoidalar va vositalar (hamma agent uchun)
- Worktree sozlash: `public/meshes` ga symlink (`ln -s /Users/apple/Documents/Loyihalar/neuro-atlas/public/meshes public/meshes`; umumiy, mavjud
  fayl ustidan YOZILMAYDI) va `cp -cR /Users/apple/Documents/Loyihalar/neuro-atlas-sx/node_modules node_modules` (vite keshi alohida bo'lsin).
- **Brauzer testlari bir vaqtda bitta.** Parallel yursa Mac bandligidan "timeout" bilan yiqiladi, bu kod xatosi emas. Navbat, GPU va uzun kutish
  tayyor (`int/rl`, `rl/head-2`, `rl/hands-2` da bor):
  `NA_URL=http://localhost:<port>/ scripts/or-verify.sh <log-papka> [skript nomlari]` (nomsiz: to'liq ro'yxat);
  bitta skript: `NA_GPU=1 scripts/or-lock.sh node --import ./scripts/or-preload.mjs scripts/<x>.mjs <papka>`.
  tsc va build parallel yursa bo'ladi. Test paytida o'sha worktree'da fayl tahrirlanmaydi.
- Fayllar bo'linadi: bir faylni ikki yozuvchi tahrirlamaydi; ko'pi bilan 2 ta yozuvchi subagent.
- Muhim narsa vaqtinchalik papkada saqlanmaydi (kompyuter qayta yonganda o'chadi). Tez-tez commit va push (`--force` yo'q).
- Limit tugab agent uzilsa: branch'dagi oxirgi commit va `git status` dan davom etiladi.
- Commit oldidan: `npx tsc -p tsconfig.app.json --noEmit && npm run build && rm -rf dist`. Xabar o'zbekcha: nima va NEGA.
- "Tayyor" demasdan oldin screenshot ko'riladi. Klinik raqam manbali (DOI Crossref bilan) yoki "taxminiy" deb yoziladi. CC BY-ND taqiq.
- Har yangi funksiyada PhD/neyroxirurg darajasi ham bo'ladi.
- Tegilmasin: `public/brand/` va `scripts/_x_tmp.mjs` (`master` papkasida, foydalanuvchining commit qilinmagan fayllari).

## Yangi yo'nalish: video asosida (foydalanuvchi talabi)

Manba: https://www.youtube.com/shorts/Cp74rEnwIVo (60 s, @Dr.Z_Neurosurgery izohlaydi; ichidagi 3D animatsiya
"Cirurgia no cérebro por trauma"). Faqat ko'rinish va tartib namunasi: undagi rasm va modellar loyihaga olinmaydi.
2026-12-19 da har 4 soniyadagi kadrlar ko'rildi, oraliqlar ko'rilmadi.

| Vaqt | Videodagi qadam | Ko'rinish belgisi | Bizda |
|---|---|---|---|
| ~4 s | Bemorni joylash, bosh qisqichi (Mayfield) | bosh yonga burilgan, qisqich shtiftlari | bor, `rl/head-2` da: 3 shtiftli qisqich; bosh yonga burilmagan |
| ~8 s | Tozalash, steril tayyorlash | sochi olingan silliq bosh | bor, `rl/head-2` da: sochi olingan holat |
| ~12 s | Teriga lokal anestetik | to'q sariq antiseptik plyonka; faqat operatsiya sohasi ko'rinadi, atrofi ko'k choyshab | bor (choyshab, plyonka, anestetik) |
| ~16 s | Ko'k Raney klipslari | kesma qirrasida qator klipslar (qon kamayishi uchun) | bor |
| ~20 s | Kesmani uzaytirish, arteriyani asrash | katta "savol belgisi" kesma, ko'rinib turgan arteriya | bor, qo'lda |
| ~23–27 s | Teri loskutini oldinga ag'darish | qalin loskut buklanadi, sochiq qisqichlari tortib turadi | bor; loskut cheti juda to'g'ri |
| ~31–35 s | Burr teshiklari; perforator o'zi to'xtaydi | fil suyagi rangidagi silliq suyak, dumaloq teshiklar | bor, qo'lda |
| ~39 s | Kraniotom bilan suyak darchasi | suyak qopqog'i butunlay olinadi, chetida suyak qalinligi ko'rinadi | bor, qo'lda |
| ~43 s | Suyak ostida dura | oqish-kulrang, tarang, tomirli parda | bor |
| ~47 s | Durani o'tkir asbob bilan ochish | xoch shaklida kesma, qopqoqlar chetga | bor, qo'lda |
| ~51 s | Miya ochiq, asosiy operatsiya | egatlar va yuza tomirlari | bor; tomirlar uzuq-uzuq, pulsatsiya yo'q |
| ~55 s | Qatlamlarni yopish | dura qaytariladi | bor |
| ~58 s | Suyak qopqog'ini plastinka-vint bilan mahkamlash | titan plastinka | bor |

Videodagi holat travma kraniotomiyasi: bitta operatsiya boshidan oxirigacha, ketma-ket qadamlar bilan.

### Foydalanuvchi qarorlari (2026-12-19)
- Tartib o'zgarmaydi: testlar → travma kraniotomiyasi → bosh/teri va qo'llar.
- Boshqaruv: asosiy qadamlar (kesma, burr teshiklari, suyak darchasi, durani ochish) qo'lda, o'lchov va xato oqibati
  bilan; qolganlari (yopinchiq, anestetik, klips, yopish, plastinka) tugma bilan.
- Gematoma hozircha yo'q: faqat ochish va yopish.

## Keyingi qadamlar (tartib bilan)
1. **Qo'llarni tugatish** (A-vazifa) va **boshni tugatish** (B-vazifa): ikki subagent, fayllari alohida.
2. Ikkalasini tekshirib `int/rl` ga `--no-ff`, birga to'liq regressiya.
3. **AG-24 va AG-23 ni tekshirib ulash** (C-vazifa): bitta yozuvchi, chunki kraniotomiya va materiallarga tegadi.
4. Foydalanuvchi o'z Chrome'ida ko'radi (tezlik, ko'rinish), rozi bo'lsa `int/rl` → `sx/main`.
5. Qolganlari: uzluksiz miya tomirlari (Antigravity, AG-25), pulsatsiya, qon oqishi, `audit-anatomy --strict` (oxirgi marta 1/4).

---

# PROMPTLAR

## 1. Yagona Claude Code prompti

```text
Neuro Atlas jarrohlik simulyatori. /Users/apple/Documents/Loyihalar/neuro-atlas/docs/handoff/NEW-CHAT.md ni to'liq o'qing.
Siz yagona Claude Code chatisiz: ishni o'zingiz boshqarasiz, subagentlar (Agent tool) ishlatishingizga ruxsat beraman.
Javoblar oddiy o'zbekcha. Avval mendan rejada o'zgarish bor-yo'qligini so'rang, keyin "Keyingi qadamlar" tartibida ishlang.
Boshlashdan oldin holatni tekshiring: git fetch, git worktree list, har branchning oxirgi commiti va git status.
(1) Ikki subagent: A-vazifa (qo'llar) va B-vazifa (bosh). Ularga hujjatdagi vazifa matnini va "Qoidalar va vositalar" bo'limini bering.
Mavjud branch va worktree'da davom etsinlar. (2) Natijani o'zingiz screenshot va scripts/or-verify.sh bilan tekshirib, int/rl ga --no-ff
birlashtiring. (3) Bitta subagent: C-vazifa. (4) Menga http://localhost:3021 da nimani ko'rishimni ayting.
sx/main ga faqat mening rozligim bilan. Har bosqich oxirida NEW-CHAT.md dagi holatni yangilang.
```

### A-vazifa: jarroh qo'llarini tugatish

```text
Branch rl/hands-2, worktree /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/agent-a0cc28233ab24fe1f (branch shu yerda ochiq,
yangi worktree ochmang; u yo'q bo'lsa, branchdan yangisini oching), port 3023. O'qing: docs/handoff/NEW-CHAT.md (master), RL-C1.md, RL-D2.md.
1) 3 test xatosi: cr-craniotome (qo'l maydonga 0.09 mm), bipolar o'ng va chap (9 nuqta 0.116 mm). Chegarani yumshatmang, pozani tuzating.
2) Rasmdagi kamchiliklar: halqali asboblarda (qaychi, klips qo'ygich) barmoq halqada bo'lsin; kraniotomda tabiiy ushlash; yeng va qo'lqop
orasidagi yalang'och bilak yopilsin; kesma boshlanganda shprits olib qo'yilsin, anestetik do'mboqchalari kichik bo'lsin.
3) Regressiya: shot-hands3d shot-craniotomy shot-or shot-tools shot-drill shot-drill-ui shot-evd shot-dbs shot-skill.
4) docs/handoff/RL-C2.md ("Oddiy tilda" bo'limi va siqilgan rasmlar bilan), commit, push.
Fayllar: src/or/hands3d/, src/or/craniotomy/, src/or/orMode.ts, src/or/tools/, scripts/shot-hands3d.mjs, scripts/shot-craniotomy.mjs,
pipeline/tools/hand_grips.py. src/or/head/, room.ts, scalp.ts, anatomy/, props/ ga tegmang.
Hisobot: commit, sonlar, rasm yo'llari, qolgan kamchiliklar.
```

### B-vazifa: bosh va terini tugatish

```text
Branch rl/head-2, worktree /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/agent-a54e98c11f30a9c4d (branch shu yerda ochiq,
yangi worktree ochmang; u yo'q bo'lsa, branchdan yangisini oching), port 3022. O'qing: docs/handoff/NEW-CHAT.md (master), RL-B2.md, RL-D2.md.
1) Rasmdagi kamchiliklar: soch va qosh nuqta-nuqta va cheti keskin (yumshoq, tolali o'tish); ko'z tirqishidan sizayotgan bir necha piksel tomir;
sochli holatda tepadagi dumaloq olingan joy (operatsiya tanlanmaguncha bo'lmasin).
2) Travma kraniotomiyasida bosh yonga burilgan holat (video ~4 s): atlas miyasi qimirlamaydi, xona/tana/kamera nisbatan buriladi. EVD, DBS,
choyshab va asboblar buzilsa, qilmang va nima kerakligini yozing.
3) src/scene/BrainScene.ts dagi polygonOffset o'zgarishi: xonadan chiqqanda har material avvalgi qiymatiga qaytishini tekshiring.
4) Regressiya: audit-prep audit-skin shot-face shot-head shot-or shot-layers audit-exposure shot-craniotomy shot-evd shot-dbs;
scripts/audit-head.py. 5) docs/handoff/RL-B3.md ("Oddiy tilda", oldin/keyin rasmlar), commit, push.
Fayllar: src/or/head/, src/or/scalp.ts, src/or/room.ts, pipeline/tools/head*, bosh skriptlari; strings.ts, ORPanel.tsx, index.css ga faqat
qo'shimcha. src/or/anatomy/, hands3d/, craniotomy/, orMode.ts, tools/, props/ ga tegmang.
Hisobot: commit, sonlar, rasm yo'llari, qolgan kamchiliklar.
```

### C-vazifa: AG-24 jihozlari va AG-23 shaderini ulash (A va B birlashgandan keyin)

```text
int/rl dan yangi branch rl/integrate-ag (alohida worktree), port 3024. O'qing: docs/handoff/NEW-CHAT.md (master), RL-D2.md,
origin/ag/AG-24 dagi AG-24.md, origin/ag/AG-23 dagi AG-23.md, AI.md 6.2.
1) Ikkala branchni ko'rib chiqing (diff, DOI Crossref'da, clearcoat 0, dispose), keyin o'z branchingizga oling.
2) AG-24: har jihozni hozirgisi bilan yonma-yon rasmda solishtiring (klips, perforator, kraniotom, plastinka, qisqich, choyshab, plyonka).
Faqat yaxshirog'ini src/or/craniotomy/props.ts dagi CraniotomyProps interfeysi orqali ulang. Qo'l ushlashlari asbob o'lchamiga bog'liq: asbob
almashsa, hands audit qayta o'tsin. Choyshab va plyonka hozir bosh shakliga mos geometriya; gumbazsimon AG-24 varianti yomonroq bo'lsa, olmang.
3) AG-23: wetTissue ni po'stloq, tomir, dura va loskut ostiga ulang; fieldMask va cutout shader yamoqlari bilan zanjirda ishlashini
tekshiring. Kadr vaqtini oldin/keyin o'lchang (GPU, median/p95); sezilarli sekinlashsa, o'chirgich qo'ying.
4) To'liq regressiya, docs/handoff/RL-E1.md, commit, push. Hisobot: nima olindi, nima olinmadi va nega.
```

## 2. Antigravity prompti (AG-25, taklif: uzluksiz miya tomirlari)

```text
Neuro Atlas, Antigravity roli. Papka /Users/apple/Documents/Loyihalar/neuro-atlas-ag, port 3020, yangi branch ag/AG-25 (origin/int/rl dan).
O'QING: AI.md 2, 4, 5.1-5.3; docs/handoff/NEW-CHAT.md (master); docs/handoff/AG-20.md, AG-19.md va RL-D2.md.
MUAMMO: operatsiya oynasida miya yuzasi tomirlari uzuq-uzuq: AG-20 to'ri po'stloqqa botib ketadi; mustaqil audit tomirlarning
12.3 % ini muallaq deb topgan (maqsad <= 5 %).
VAZIFA: pipeline/tools/ da yangi skript: tomirlar pial yuza ustida uzluksiz yotsin (egat ustidan ko'prik bo'lib o'tishi mumkin, botmasin),
daraxt uzilmasin, qalinligi silliq kamaysin, arteriya va vena ajralsin. Natija YANGI fayl nomida (public/meshes umumiy: mavjud faylga yozmang).
Pulsatsiya uchun har nuqtaga faza/masofa atributi. src/ ga tegmang, sahnaga ulashni Claude qiladi.
QABUL: scripts/audit-vessels.py va mustaqil o'lchov: muallaq <= 5 %, botgan qism foizi, uzilishlar soni, uchburchak soni; demo va screenshot.
Javoblar oddiy o'zbekcha, kod izohlari inglizcha. Faqat ochiq litsenziya (CC BY-ND taqiq), DOI Crossref bilan. Commit oldidan tsc + build.
Boshqa branchga birlashtirmang. Handoff: docs/handoff/AG-25.md.
```
