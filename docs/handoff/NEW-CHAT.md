# Yangi chat va agentlar uchun: OR realizmi (2026-12-24)

**Yangi chat ochsangiz:** pastdagi "1. Yagona Claude Code prompti" ni nusxalang. Antigravity uchun "2. Antigravity prompti".
Avvalgi matn (eski promptlar bilan) git tarixida: `git show 22f37e8:docs/handoff/NEW-CHAT.md`.

**Navbatdagi ish (2026-12-24): umumiy atlas interfeysi — shisha, tugma animatsiyasi, ranglar. Hujjat va prompt: `docs/handoff/UI-PRO.md`.**

## Hozirgi holat

| Ish | Branch | Holat |
|---|---|---|
| Yig'ma branch | `int/rl` | bosh, qo'llar (ikkalasi 2-bosqich bilan), operatsiya maydoni, travma kraniotomiyasi, yangi asboblar, ho'l to'qima shaderi. travma kraniotomiyasida bosh yonga burilgan. Miya tomirlari uzluksiz. Tekshirilgan, push qilingan (`a424c27`) |
| Bosh va teri, 2-bosqich (B-vazifa) | `rl/head-2` | ✅ `int/rl` da, hujjat `RL-B3.md` |
| Jarroh qo'llari, 2-bosqich (A-vazifa) | `rl/hands-2` | ✅ `int/rl` da, hujjat `RL-C2.md` |
| AG-24 jihozlari + AG-23 shaderi (C-vazifa) | `rl/integrate-ag` | ✅ `int/rl` da, hujjat `RL-E1.md` (nima olindi, nima olinmadi va nega) |
| Bosh yonga burilgan holat | `rl/head-turn` | ✅ `int/rl` va `sx/main` da, hujjat `RL-F1.md` |
| Uzluksiz miya tomirlari (AG-25 asosida) | `rl/vessels` | ✅ `int/rl` va `sx/main` da, hujjat `RL-G1.md` |
| Umumiy atlas (tomonlar, egatlar, kesimlar, chuqurlik, logo, xona tugmasi) | `atlas/pro-or` | tayyor, or-verify to'liq ro'yxati xatosiz (2026-12-24); birlashtirilmagan |
| Asosiy OR | `sx/main` | ✅ `int/rl` foydalanuvchi roziligi bilan birlashtirildi (2026-12-23 `1b74082`, 2026-12-24 `8540a4a` va `a6046ae`); keyingi birlashtirish ham faqat rozilik bilan |
| AG-22 boshi | `origin/ag/AG-22` | **birlashtirilmasin** (`RL-B2.md` dagi sabab) |

### Tekshiruv natijalari (`int/rl`)
- 2026-12-24, tomirlar: to'liq ro'yxat, 27 skript (yangi: `shot-vessels`), xatosiz. Mesh o'lchovlari: `audit-vessel-gap.py`, `audit-vessel-breaks.py`.
  Yangi mesh `public/meshes/gross/vessels-pial-smooth.glb` (retsept `pipeline/README.md` 8b); bo'lmasa eski tomirlar chiziladi.
- 2026-12-24, bosh burilishi: to'liq ro'yxat, 26 skript (yangi: `audit-turn`, `audit-skin-turn`), xatosiz. Keyin 60° dagi xato tuzatildi va shu
  faylga bog'liq 7 skript qayta o'tdi; `shot-craniotomy --turn 0|30|45|60` da 64 tadan. Qolgan skriptlar tuzatishdan keyin qayta yurgizilmagan.
- 2026-12-23: to'liq ro'yxat, 24 skript, `25d3986` da: hammasi xatosiz (craniotomy 63, hands3d 25, audit-exposure 24, audit-revisit 6, audit-wet 14).
- Bosh va qo'llar birlashganda chiqqan xato (dura kesishda ikki qo'l bir-biriga 2.2-2.6 mm kirardi) `3fa23f5` da tuzatildi.
- Ho'l to'qima shaderi kadrni 2-7 % sekinlashtiradi (1x da median 13.1-14.9 → 13.3-15.5 ms). Sinash uchun `__orMode.wet(false)`.
- Topilib tuzatilgan eski xato: xonaga ikkinchi kirishda suyak oynasida dura o'rniga atlas suyagi ko'rinardi (`fieldMask` shader kaliti).
  Yangi test `audit-revisit` shuni qo'riqlaydi. `or-verify.sh` ro'yxatiga audit-prep, audit-skin, audit-materials, audit-revisit qo'shildi.
- Sichqoncha harakati: median 4.4 ms, p95 18.5 (avval 3.1 / 8.4): qo'l endi to'liqroq tekshiriladi.
- Bu o'lchovlar headless Chrome + Mac GPU da. **Foydalanuvchining oddiy Chrome'ida tezlik va xotira sinalmagan.**

### Qolgan kamchiliklar
Qo'llar: bosh 45° da bilak skalpelda 83°, perforatorda 72° gacha, lekin klips qo'ygichda 109°, qaychida 88°; 60° da ko'p asbobda 100° dan oshadi; kraniotom ushlagan qo'l ko'pincha tayanchsiz; qo'l oynaning katta
qismini to'sadi (ayniqsa dura kesishda); bilak kuchli bukilganda qo'lqop bilan yeng orasida tor tirqish.
Bosh: faqat travma kraniotomiyasida buriladi (pterional hali to'g'ri); bo'yin mushaklari taranglashmaydi, yelka ostida yostiqcha yo'q;
teri olingan ko'rinishda bo'yin tomirlari burilmagan. Soch chizig'i ortida yaqindan mayda nuqtalar.
Ho'l to'qima effekti o'rtacha: miya qizg'ishroq, haqiqiydagidek yaltiramaydi (rang va yaltirash ko'z bilan tanlangan).
Kraniotomiya: tomirlar pulsatsiyasi yo'q (`_pulse_dist` atributi tayyor), yirik yuza venalari ajralib turmaydi; qon oqmaydi; loskut cheti qutidek; suyak oynasi og'ir travmadagidan kichik.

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
| ~4 s | Bemorni joylash, bosh qisqichi (Mayfield) | bosh yonga burilgan, qisqich shtiftlari | bor: 3 shtiftli qisqich, bosh 45° burilgan (0/30/45/60° tanlanadi) |
| ~8 s | Tozalash, steril tayyorlash | sochi olingan silliq bosh | bor: sochi olingan holat |
| ~12 s | Teriga lokal anestetik | to'q sariq antiseptik plyonka; faqat operatsiya sohasi ko'rinadi, atrofi ko'k choyshab | bor (choyshab, plyonka, anestetik) |
| ~16 s | Ko'k Raney klipslari | kesma qirrasida qator klipslar (qon kamayishi uchun) | bor |
| ~20 s | Kesmani uzaytirish, arteriyani asrash | katta "savol belgisi" kesma, ko'rinib turgan arteriya | bor, qo'lda |
| ~23–27 s | Teri loskutini oldinga ag'darish | qalin loskut buklanadi, sochiq qisqichlari tortib turadi | bor; loskut cheti juda to'g'ri |
| ~31–35 s | Burr teshiklari; perforator o'zi to'xtaydi | fil suyagi rangidagi silliq suyak, dumaloq teshiklar | bor, qo'lda |
| ~39 s | Kraniotom bilan suyak darchasi | suyak qopqog'i butunlay olinadi, chetida suyak qalinligi ko'rinadi | bor, qo'lda |
| ~43 s | Suyak ostida dura | oqish-kulrang, tarang, tomirli parda | bor |
| ~47 s | Durani o'tkir asbob bilan ochish | xoch shaklida kesma, qopqoqlar chetga | bor, qo'lda |
| ~51 s | Miya ochiq, asosiy operatsiya | egatlar va yuza tomirlari | bor, tomirlar uzluksiz; pulsatsiya yo'q |
| ~55 s | Qatlamlarni yopish | dura qaytariladi | bor |
| ~58 s | Suyak qopqog'ini plastinka-vint bilan mahkamlash | titan plastinka | bor |

Videodagi holat travma kraniotomiyasi: bitta operatsiya boshidan oxirigacha, ketma-ket qadamlar bilan.

### Foydalanuvchi qarorlari (2026-12-19)
- Tartib o'zgarmaydi: testlar → travma kraniotomiyasi → bosh/teri va qo'llar.
- Boshqaruv: asosiy qadamlar (kesma, burr teshiklari, suyak darchasi, durani ochish) qo'lda, o'lchov va xato oqibati
  bilan; qolganlari (yopinchiq, anestetik, klips, yopish, plastinka) tugma bilan.
- Gematoma hozircha yo'q: faqat ochish va yopish.

## Keyingi qadamlar (tartib bilan)
1. ✅ Qo'llar (A) va bosh (B) tugadi, `int/rl` ga birlashtirildi.
2. ✅ C-vazifa (`rl/integrate-ag`) tugadi, `int/rl` ga birlashtirildi.
3. ✅ `int/rl` → `sx/main` birlashtirildi. Foydalanuvchi o'z Chrome'idagi tezlik va ko'rinish haqida hali fikr yozmagan: so'rang.
4. ✅ Bosh yonga burildi (`RL-F1.md`), `int/rl` va `sx/main` da (2026-12-24).
5. ✅ Uzluksiz miya tomirlari (`RL-G1.md`), `int/rl` va `sx/main` da (2026-12-24).
6. **Navbatdagi, foydalanuvchi tanlaydi:** pterionalda ham boshni burish; pulsatsiya, qon oqishi; bilak bukilishi;
   `audit-anatomy --strict` (oxirgi marta 1/4).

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

### A-vazifa: jarroh qo'llarini tugatish (✅ bajarildi)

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

### B-vazifa: bosh va terini tugatish (✅ bajarildi)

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

### C-vazifa: AG-24 jihozlari va AG-23 shaderini ulash (✅ bajarildi)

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

## 2. Antigravity prompti (AG-25: uzluksiz miya tomirlari, ✅ bajarildi va ulandi)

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
