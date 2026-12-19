# Yangi chat uchun: OR realizmi (2026-12-19)

## Nima qayerda

| Ish | Branch | Holat |
|---|---|---|
| Asosiy OR (pial sirt, likvor, tomirlar) | `sx/main` | ishlaydi; `audit-anatomy --strict` 1/4 |
| Real bemor boshi | `claude/rl-head-fab10b` → `int/rl` | handoff `RL-B2.md`; bo'yin, soch, lab, yuz qalinligi kamchilik |
| Jarroh qo'llari (3D) | `claude/rl-hands-a95dbd` → `int/rl` | handoff `RL-C1.md`; neyroxirurg ko'rmagan |
| Lokal ochish (operatsiya maydoni) | `claude/rl-open-6e9607` → `int/rl` | **tugamagan (WIP)**: audit, regressiya, hujjat yo'q; `headLayers.ts` va `duraOpen.ts` o'rniga `operativeField.ts` |
| AG-22 boshi | `origin/ag/AG-22` | **birlashtirilmasin** (RL-B2 sababi bilan) |
| AG-23 ho'l to'qima shaderi | `origin/ag/AG-23` | kodi tekshirildi (2026-12-19): **hali birlashtirilmasin**, pastdagi sabablar |

`int/rl` = `sx/main` + uchala agent ishi. `sx/main` ga hali birlashtirilmagan.

### AG-23 ko'rib chiqish (kod o'qildi, 7 DOI Crossref'da tasdiqlandi, sahnada sinalmadi)
Modul alohida fayl, `clearcoat: 0` va `clippingPlanes` qoidasi buzilmagan. Sahnaga ulashdan oldin tuzatiladi:
1. Shader faqat Directional va Point chiroqni hisoblaydi; operatsiya lampasi esa `SpotLight` (`src/or/room.ts`), shuning
   uchun ho'l yaltirash aynan asosiy chiroqqa javob bermaydi. `NUM_SPOT_LIGHTS` sikli kerak.
2. Qo'shimcha yaltirash va chet nuri soyani hisobga olmaydi: burr teshigi ichida ham porlashi mumkin.
3. Mikro-relyef dunyo koordinatasida: ag'darilayotgan loskutda naqsh "suzadi"; tinch holat koordinatasi kerak.
Ulash kraniotomiya birlashgach qilinadi (bir xil materiallarga tegadi).

## `int/rl` test natijasi

tsc va build o'tdi. 17 brauzer testi (2026-12-19, commit 60d7665):
- **Xatosiz (baholaydigan 13 tasi):** or 18, head 14, layers 13, real 9, tools 19, evd 29, evd-ui 12, drill 21, drill-ui 15,
  dbs 19, dbs-ui 16, skill 12 tekshiruv; face da sahifa xatosi yo'q.
- **audit-pick** diff 0 (418 bir xil); **audit-lesions** 0 nomuvofiqlik (86 hudud).
- **exposure** 3 kirish joyini yurgizdi, lekin u faqat rasm va o'lchov chiqaradi; baho `audit-exposure` da (RL-D1, tugamagan).
- **hands3d** 25 o'tdi, 2 xato: birinchi asbob (probe) "undefined". Alohida yugurtirilganda probe o'tdi, ya'ni test qo'l
  modeli yuklanishini kutmagan. `scripts/shot-hands3d.mjs` yuklanishni kutadigan qilinsin (4-vazifa).

Mac Chrome'da tezlik (FPS) va xotira hech qaysi ishda sinalmagan.

## Yangi yo'nalish: video asosida (foydalanuvchi talabi)

Manba: https://www.youtube.com/shorts/Cp74rEnwIVo (60 s, @Dr.Z_Neurosurgery izohlaydi; ichidagi 3D animatsiya
"Cirurgia no cérebro por trauma"). Faqat ko'rinish va tartib namunasi: undagi rasm va modellar loyihaga olinmaydi.
2026-12-19 da har 4 soniyadagi kadrlar ko'rildi, oraliqlar ko'rilmadi.

| Vaqt | Videodagi qadam | Ko'rinish belgisi | Bizda |
|---|---|---|---|
| ~4 s | Bemorni joylash, bosh qisqichi (Mayfield) | bosh yonga burilgan, qisqich shtiftlari | yo'q / tekshirish kerak |
| ~8 s | Tozalash, steril tayyorlash | sochi olingan silliq bosh | bosh bor (RL-B2), tayyorlash qadami yo'q |
| ~12 s | Teriga lokal anestetik | to'q sariq antiseptik plyonka; faqat operatsiya sohasi ko'rinadi, atrofi ko'k choyshab | yo'q |
| ~16 s | Ko'k Raney klipslari | kesma qirrasida qator klipslar (qon kamayishi uchun) | tekshirish kerak |
| ~20 s | Kesmani uzaytirish, arteriyani asrash | katta "savol belgisi" kesma, ko'rinib turgan arteriya | tekshirish kerak |
| ~23–27 s | Teri loskutini oldinga ag'darish | qalin loskut buklanadi, sochiq qisqichlari tortib turadi | tekshirish kerak |
| ~31–35 s | Burr teshiklari; perforator o'zi to'xtaydi | fil suyagi rangidagi silliq suyak, dumaloq teshiklar | burg'u mantiqi bor (SX-4) |
| ~39 s | Kraniotom bilan suyak darchasi | suyak qopqog'i butunlay olinadi, chetida suyak qalinligi ko'rinadi | tekshirish kerak |
| ~43 s | Suyak ostida dura | oqish-kulrang, tarang, tomirli parda | dura bor |
| ~47 s | Durani o'tkir asbob bilan ochish | xoch shaklida kesma, qopqoqlar chetga | halqa-qopqoq bor, xoch kesma yo'q |
| ~51 s | Miya ochiq, asosiy operatsiya | egatlar va yuza tomirlari | pial sirt bor |
| ~55 s | Qatlamlarni yopish | dura qaytariladi | yo'q |
| ~58 s | Suyak qopqog'ini plastinka-vint bilan mahkamlash | titan plastinka | yo'q |

Videodagi holat travma kraniotomiyasi: bitta operatsiya boshidan oxirigacha, ketma-ket qadamlar bilan.

### Foydalanuvchi qarorlari (2026-12-19)
- Tartib o'zgarmaydi: testlar → travma kraniotomiyasi → bosh/teri va qo'llar.
- Boshqaruv: asosiy qadamlar (kesma, burr teshiklari, suyak darchasi, durani ochish) qo'lda, o'lchov va xato oqibati
  bilan; qolganlari (yopinchiq, anestetik, klips, yopish, plastinka) tugma bilan.
- Gematoma hozircha yo'q: faqat ochish va yopish.

### Taklif qilinadigan qabul mezoni
Bitta "travma kraniotomiyasi" stsenariysi: yuqoridagi qadamlar tartib bilan, har qadamda bitta screenshot video kadri
bilan yonma-yon. PhD darajasi: har qadamda o'lchov (kesma uzunligi, loskut asosi eni, teshiklar orasi, qopqoq
maydoni, dura ochilishi) va xato qilinsa oqibati.

## Keyingi qadamlar (reja o'zgartirishlari kelgach tasdiqlanadi)
1. Foydalanuvchidan reja o'zgartirishlarini olish.
2. RL-D1 ni tugatish (audit-exposure, regressiya, hujjat), keyin `int/rl` ni `sx/main` ga `--no-ff` (rozilik bilan).
3. Video stsenariysi bo'yicha yetishmayotgan qadamlar.
4. AG-23 ni tekshirish; bosh kamchiliklari.

"Tekshirish kerak" deganlari hujjat yozilayotganda koddan tekshirilmagan.

## Yagona Claude Code prompti (bitta chat, ichida subagentlar)

```text
Neuro Atlas jarrohlik simulyatori. /Users/apple/Documents/Loyihalar/neuro-atlas/docs/handoff/NEW-CHAT.md ni o'qing.
Siz yagona Claude Code chatisiz: ishni o'zingiz boshqarasiz va subagentlar (Agent tool) ishlatishingizga ruxsat beraman.
Javoblar oddiy o'zbekcha. Avval mendan rejadagi o'zgartirishlarni so'rang, keyin qisqa reja ko'rsating.
Tartib: (1) siz o'zingiz "Promptlar" 1-vazifa (testlar, tekshiruv); (2) subagent: 2-vazifa (video stsenariysi) — birinchi
va eng muhimi; (3) u tugagach subagentlar: 3-vazifa (bosh) va 4-vazifa (qo'llar).
Subagent qoidalari: har biriga o'z worktree'si (isolation: worktree) va int/rl dan o'z branchi; bir vaqtda ko'pi bilan 2 ta
yozuvchi subagent, bir xil faylni ikkitasi tahrirlamaydi; brauzer testlari bir vaqtda bitta (Mac xotirasi); har subagentga
NEW-CHAT.md dagi o'z vazifasining to'liq matnini bering. Subagent natijasini o'zingiz screenshot bilan tekshiring,
keyin int/rl ga birlashtiring. sx/main ga faqat mening rozligim bilan.
```

Antigravity bu chatga kirmaydi: unga 5-prompt alohida beriladi.

## Promptlar

### 1. Asosiy chat (rejalash va tekshiruv) — birinchi shuni oching

```text
Neuro Atlas jarrohlik simulyatori, asosiy (integrator) rol. Papka /Users/apple/Documents/Loyihalar/neuro-atlas-sx, port 3021.
UMUMIY: javoblar oddiy o'zbekcha, kod izohlari inglizcha. Avval docs/handoff/NEW-CHAT.md ni (master branchida) o'qing:
video qadamlari jadvali sizning talabingiz. Video: https://www.youtube.com/shorts/Cp74rEnwIVo — ko'rinish va tartib namunasi,
undan rasm yoki model olinmaydi. Faqat ochiq litsenziya (CC BY-ND taqiq). public/meshes worktree'lar uchun umumiy: mavjud fayl
ustidan yozmang. sx/main va master ga o'zingiz birlashtirmang (hujjat bundan mustasno); o'z branchingizga bosqichma-bosqich
commit va push qiling. Commit oldidan tsc + npm run build && rm -rf dist. Headless Chrome ba'zan "Target closed" bilan qulaydi,
qayta yuguring; test paytida fayl tahrirlamang. "Tayyor" demasdan oldin screenshotni video qadami bilan yonma-yon solishtiring.
VAZIFA: (1) avval mendan rejadagi o'zgartirishlarni so'rang va NEW-CHAT.md ni yangilang; (2) int/rl branchida testlarni
yuguring (shot-or, head, layers, real, exposure, face, hands3d, tools, evd, evd-ui, drill, drill-ui, dbs, dbs-ui, skill,
audit-pick, audit-lesions) va natijani yozing; (3) boshqa agentlar ishini AI.md 6.2 bo'yicha tekshirib, mening rozligim bilan
sx/main ga --no-ff birlashtiring; (4) origin/ag/AG-23 (wetTissue.ts) ni tekshiring. ag/AG-22 birlashtirilmaydi.
Boshqa agentlar ishlayotgan fayllarni (operativeField, src/or/head, src/or/hands3d) tahrirlamang.
```

### 2. Operatsiya ochilishi (video stsenariysi) — eng muhim

```text
Neuro Atlas: "travma kraniotomiyasi" stsenariysi agenti. Branch int/rl dan yangi branch rl/craniotomy (alohida worktree), port 3024.
UMUMIY: javoblar oddiy o'zbekcha, kod izohlari inglizcha. Avval docs/handoff/NEW-CHAT.md ni (master branchida) o'qing:
video qadamlari jadvali sizning talabingiz. Video: https://www.youtube.com/shorts/Cp74rEnwIVo — ko'rinish va tartib namunasi,
undan rasm yoki model olinmaydi. Faqat ochiq litsenziya (CC BY-ND taqiq). public/meshes worktree'lar uchun umumiy: mavjud fayl
ustidan yozmang. sx/main va master ga o'zingiz birlashtirmang (hujjat bundan mustasno); o'z branchingizga bosqichma-bosqich
commit va push qiling. Commit oldidan tsc + npm run build && rm -rf dist. Headless Chrome ba'zan "Target closed" bilan qulaydi,
qayta yuguring; test paytida fayl tahrirlamang. "Tayyor" demasdan oldin screenshotni video qadami bilan yonma-yon solishtiring.
O'QING: src/or/anatomy/operativeField.ts, exposure.ts, fieldGrid.ts, fieldMask.ts, scripts/shot-exposure.mjs va audit-exposure.mjs
(bu tugamagan RL-D1 ishi).
1-bosqich: RL-D1 ni tugating (audit-exposure 3 kirish joyida, regressiya, docs/handoff/RL-D1.md).
2-bosqich: videodagi ketma-ketlik bitta stsenariy sifatida: steril yopinchiq (faqat operatsiya oynasi ochiq) va antiseptik
plyonka; lokal anestetik; "savol belgisi" kesma; qirrada ko'k Raney klipslari; yuza chakka arteriyasi saqlanadi; qalin teri
loskuti oldinga ag'dariladi va qisqichlarda turadi; burr teshiklari (perforator o'zi to'xtaydi); kraniotom bilan suyak
qopqog'i olinadi (qirrada suyak qalinligi ko'rinadi); oqish-kulrang tomirli dura; xoch shaklida ochish; miya; yopish: dura,
suyak qopqog'i, titan plastinka va vintlar.
QABUL: har qadamda screenshot; qatlamlar orasida havo yo'q; faqat ochilgan zona ko'rinadi. PhD: kesma uzunligi, loskut asosi,
teshiklar orasi, qopqoq maydoni, dura ochilishi va xato oqibati.
```

### 3. Bosh va teri

```text
Neuro Atlas: bosh va teri realizmi agenti. Branch int/rl dan rl/head-2 (alohida worktree), port 3022.
UMUMIY: javoblar oddiy o'zbekcha, kod izohlari inglizcha. Avval docs/handoff/NEW-CHAT.md ni (master branchida) o'qing:
video qadamlari jadvali sizning talabingiz. Video: https://www.youtube.com/shorts/Cp74rEnwIVo — ko'rinish va tartib namunasi,
undan rasm yoki model olinmaydi. Faqat ochiq litsenziya (CC BY-ND taqiq). public/meshes worktree'lar uchun umumiy: mavjud fayl
ustidan yozmang. sx/main va master ga o'zingiz birlashtirmang (hujjat bundan mustasno); o'z branchingizga bosqichma-bosqich
commit va push qiling. Commit oldidan tsc + npm run build && rm -rf dist. Headless Chrome ba'zan "Target closed" bilan qulaydi,
qayta yuguring; test paytida fayl tahrirlamang. "Tayyor" demasdan oldin screenshotni video qadami bilan yonma-yon solishtiring.
O'QING: docs/handoff/RL-B2.md, pipeline/tools/head_fit.py, src/or/head/.
VAZIFA: RL-B2 dagi kamchiliklar: bo'yinda ko'rinib qolgan ko'k tomirlar; teridagi chiziqcha/nuqtalar; hajmli soch va qosh;
lablar; yuzdagi yumshoq to'qima qalinligini manbaga keltirish (to'liq matnli manba, DOI Crossref bilan). Video 8-qadami:
sochi olingan, tozalangan bosh, operatsiya holatida yonga burilgan va Mayfield qisqichida (3 shtift).
src/or/anatomy/ ga tegmang (uni 2-agent tahrirlaydi).
```

### 4. Jarroh qo'llari

```text
Neuro Atlas: jarroh qo'llari agenti. Branch int/rl dan rl/hands-2 (alohida worktree), port 3023.
UMUMIY: javoblar oddiy o'zbekcha, kod izohlari inglizcha. Avval docs/handoff/NEW-CHAT.md ni (master branchida) o'qing:
video qadamlari jadvali sizning talabingiz. Video: https://www.youtube.com/shorts/Cp74rEnwIVo — ko'rinish va tartib namunasi,
undan rasm yoki model olinmaydi. Faqat ochiq litsenziya (CC BY-ND taqiq). public/meshes worktree'lar uchun umumiy: mavjud fayl
ustidan yozmang. sx/main va master ga o'zingiz birlashtirmang (hujjat bundan mustasno); o'z branchingizga bosqichma-bosqich
commit va push qiling. Commit oldidan tsc + npm run build && rm -rf dist. Headless Chrome ba'zan "Target closed" bilan qulaydi,
qayta yuguring; test paytida fayl tahrirlamang. "Tayyor" demasdan oldin screenshotni video qadami bilan yonma-yon solishtiring.
O'QING: docs/handoff/RL-C1.md, src/or/hands3d/.
VAZIFA: ko'rsatkich barmoq holati tabiiy bo'lsin; qo'l boshga tiralsin; qo'lqop ho'l va qonli yaltirasin; bipolyarning
bayonet shakli; qo'llar bir-biriga va jihozlarga kirmasin. Video asboblarini ushlash: skalpel, klips qo'yish, perforator,
kraniotom, pinset va qaychi (dura). Kamera bilan qo'l/yuz kuzatuvi hozircha to'xtatilgan.
```

### 5. Antigravity (AGY) — operatsiya jihozlari

```text
Neuro Atlas, Antigravity roli: operatsiya jihozlarini QURASIZ. Papka /Users/apple/Documents/Loyihalar/neuro-atlas-ag,
branch ag/AG-24 (origin/sx/main dan), port 3020. O'QING: AI.md 2, 4, 5.1-5.3.
UMUMIY: javoblar oddiy o'zbekcha, kod izohlari inglizcha. Avval docs/handoff/NEW-CHAT.md ni (master branchida) o'qing:
video qadamlari jadvali sizning talabingiz. Video: https://www.youtube.com/shorts/Cp74rEnwIVo — ko'rinish va tartib namunasi,
undan rasm yoki model olinmaydi. Faqat ochiq litsenziya (CC BY-ND taqiq). public/meshes worktree'lar uchun umumiy: mavjud fayl
ustidan yozmang. sx/main va master ga o'zingiz birlashtirmang (hujjat bundan mustasno); o'z branchingizga bosqichma-bosqich
commit va push qiling. Commit oldidan tsc + npm run build && rm -rf dist. Headless Chrome ba'zan "Target closed" bilan qulaydi,
qayta yuguring; test paytida fayl tahrirlamang. "Tayyor" demasdan oldin screenshotni video qadami bilan yonma-yon solishtiring.
VAZIFA: yangi papka src/or/props/ da protsedural (tashqi modelsiz) Three.js modullari: Mayfield qisqichi, ko'k Raney
klipsi va qo'ygichi, sochiq qisqichi, perforator va kraniotom uchliklari, titan plastinka va vint, teshikli steril choyshab,
antiseptik plyonka. Har biri: create(), dispose(), o'lcham mm da (manbali), demo sahifa va screenshot, uchburchak soni.
Boshqa fayllarga tegmang; sahnaga ulashni Claude qiladi. Handoff: docs/handoff/AG-24.md.
```
