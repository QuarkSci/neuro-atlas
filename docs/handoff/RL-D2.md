# RL-D2 — travma kraniotomiyasi: ssenariy boshidan oxirigacha

Branch: `rl/craniotomy` (asos: `int/rl` 60d7665, RL-D1 ustida) · port 3024 · `sx/main`, `master`, `int/rl` ga **birlashtirilmagan**

## Oddiy tilda

Operatsiya xonasi panelida "Travma kraniotomiyasi" bor. 15 qadam videodagi tartibda yuradi: choyshab, og'riqsizlantirish, savol belgisi
kesmasi, ko'k klipslar, loskut, teshiklar, kraniotom, suyak oynasi, dura, miya va yopish.
To'rt qadam qo'lda, sichqoncha bilan: **kesma, teshiklar, kraniotom, dura**. Qolgani tugma bilan.
Xato qilsangiz, panel nima bo'lganini va oqibatini yozadi. Har qadam qaytariladi; o'rganish uchun istalgan qadamga o'tish mumkin.
Gematoma yo'q: "Miya ochiq (asosiy bosqich)" qadami uning joyini saqlab turadi.

| | |
|---|---|
| ![](RL-D2/02-drape.jpg) 1. Choyshab, plyonka | ![](RL-D2/05-incision.jpg) 3. Kesma |
| ![](RL-D2/06-clips.jpg) 4. Klipslar | ![](RL-D2/07-flap.jpg) 5. Loskut, ilgaklar |
| ![](RL-D2/08-burr-drilling.jpg) 6. Perforator | ![](RL-D2/11-craniotome.jpg) 7. Kraniotom |
| ![](RL-D2/12-boneflap-off.jpg) 8. Suyak olindi, dura | ![](RL-D2/14-brain-open.jpg) 10. Miya ochiq |
| ![](RL-D2/15-brain-microscope.jpg) 11. Mikroskop | ![](RL-D2/19-plates.jpg) 14. Plastinka va vintlar |
| ![](RL-D2/20-skin-closed.jpg) 15. Teri tikildi, yakun | |

## Nima qilindi

| Qism | Fayl |
|---|---|
| Qadamlar, o'lchov, xatolar, qaytarish | `src/or/craniotomy/scenario.ts` |
| Reja, chegaralar, xato matnlari, manbalar | `src/or/craniotomy/plan.ts` |
| Asboblar (klips, ilgak, perforator, kraniotom, plastinka) — almashtirsa bo'ladigan interfeys | `src/or/craniotomy/props.ts` (`CraniotomyProps`) |
| Maydondagi chiziqlar va buyumlar | `src/or/craniotomy/overlay.ts` |
| Panel, yakuniy jadval | `src/or/craniotomy/CraniotomyPanel.tsx` |
| Loskut, suyak qopqog'i, dura, miya geometriyasi | `src/or/anatomy/operativeField.ts`, `exposure.ts` |

Xatolar: chakka arteriyasi kesildi yoki yaqin, loskut asosi tor, kesma o'rta chiziqdan o'tdi, oddiy burg'u durani teshdi, teshiklar
orasi katta, kraniotom tez yurdi, suyak cheti sinusga yaqin, suyak oynasi kichik, dura cheti qolmadi, meningeal arteriya kesildi,
dura kam ochildi.

PhD: kesma uzunligi, loskut asosi va balandligi nisbati, arteriya va o'rta chiziqqacha masofa, teshiklar orasi, suyak qalinligi, suyak va
dura yuzasi, sinusgacha masofa, qolgan dura hoshiyasi; hisobotni nusxalash.

## Sayqal (integrator sharhidan keyin)

| Kamchilik | Sabab | Yechim |
|---|---|---|
| Loskut suyakning uchdan birini yopardi | 13 mm qalin loskut buklanishda 18 mm ichkariga turtib chiqardi | Buklanish joyida to'qima siqiladi (qalinlikning 28 %), radius kichik; oldingi teshik 4 mm orqaga |
| Dura kichik to'rtburchak, cheti tishli | Qopqoq ikki kesma uchi orasidagi to'g'ri chiziqda buklanardi; panjara chiziqqa qiyshiq edi | Asos suyak chetiga qarab yoy bo'lib egiladi; panjara buklanishga parallel |
| Mushak to'q qizil, chiziqli | Tekstura | Rang so'ndirildi, tolalar mayda, ustida yupqa fassiya; kesma qiya, yog' va galea ko'rinadi |
| Suyak qopqog'i havoda | Boshning tik yonida turardi | Stol choyshabiga, botiq tomoni pastga, kontakt soyasi bilan |
| Plyonka loydek | Teri rangi bo'yalgan edi | Alohida shaffof yaltiroq parda, mayin burmalar |
| Plastinkalar suyakdan ko'tarilgan | Tekis plastinka egri suyakda | Har nuqtasi suyak yuzasiga egiladi |

## Raqamlar (`scripts/shot-craniotomy.mjs`, 42 tekshiruv ✓, ✗ 0)

Skript butun operatsiyani haqiqiy sichqoncha hodisalari bilan bajaradi.

- Kesma 260 mm, asos 134, balandlik 102 (nisbat 0.76), arteriyagacha ≈ 5 mm.
- 5 teshik, oralari 36 / 68 / 54 / 50 / 43 mm; suyak qopqog'i 55 cm², sinusgacha 48 mm.
- Dura ochilishi 32.5 cm² (60 %; sayqaldan oldin 24 cm²), hoshiya 6 mm.
- Qatlamlar (625 nuqta): yumshoq to'qima suyakdan ≤ 0.55 mm, suyak ≥ 2.0 mm.
- Sichqoncha harakati: median 0.10 ms, p95 0.30 ms (React holati yangilanmaydi).
- Xonadan chiqilganda sahna tiklanadi: 455 → 455 obyekt, kamera joyida.
- Kadr narxi (900×560, Apple M4 GPU, median / p95): amaliyotsiz xona 15.4 / 21.3 ms, choyshab 13.2 / 22.6 ms, miya ochiq 16.9 / 29.3 ms.
  Miya ochiq qadamiga birinchi sakrash ≈ 1.4 s.

## Regressiya

| Skript | Natija |
|---|---|
| `shot-craniotomy` | 42 ✓ |
| `audit-exposure` (chegaralar o'zgarmagan) | Kocher 91.3 %, peshona 94.2 %, pterional 92.8 %; oqish 0 px |
| `shot-or` | 18 ✓ |
| `shot-head` | 14 ✓ |
| `shot-layers` | 13 ✓ |
| `shot-exposure` | xatosiz tugadi (✓/✗ hisoblamaydi, faqat surat oladi) |
| `shot-tools` | 19 ✓ |
| `shot-drill`, `shot-drill-ui` | 21 ✓, 15 ✓ |
| `shot-evd` | 29 ✓ |
| `shot-dbs`, `shot-dbs-ui` | 19 ✓, 16 ✓ |

✗ yo'q. Kompyuter band bo'lganda `shot-head`, `shot-evd`, `shot-dbs`, `shot-dbs-ui`, `shot-drill-ui` va bir marta `shot-craniotomy` brauzer
kutish vaqti tugab to'xtadi; qayta yurgizilganda o'tdi. `audit-exposure`, `shot-or`, `shot-layers`, `shot-exposure`, `shot-tools`,
`shot-drill` plyonka rangining oxirgi kichik o'zgarishidan oldin yurgizilgan (u faqat travma amaliyotida ko'rinadi).

## Haqiqatdan farqlar

- **Suyak oynasi kichik:** 55 cm²; og'ir travmada odatda ancha kattaroq ochiladi. Loskut buklanish chizig'i chegaralaydi.
- **Miya tomirlari uzuq-uzuq:** AG-20 tomirlari po'stloqqa botgan; ochiq joyda 1.1 mm ko'tarildi, lekin uzluksiz emas. Pulsatsiya yo'q.
- **Dura qopqoqlari** suyak cheti ustiga tekis yotadi; ip bilan tortilishi sxematik.
- **Qon yo'q:** kesmada, teshikda va arteriya kesilganda qon oqishi faqat matnda.
- **Loskut silindr bo'ylab buklanadi,** og'irlik ostida osilmaydi, pastki cheti qutidek to'g'ri. Quloq oldidagi burchakda choyshab g'ijim.
- Loskutning yog' chizig'i faqat ikki uchida ko'rinadi: qolgan joyini klipslar yopadi.
- Yodli plyonka endi alohida yaltiroq parda, lekin burmalari juda mayin, rangi haqiqiydan to'qroq bo'lishi mumkin.
- **Qo'l yo'q:** asbob o'zi suzadi. `src/or/hands3d` ga ulash kerak.
- Choyshabsiz boshlang'ich ko'rinishda teri ustida mayda oq chiziqlar (kalla ko'rinishi) qolgan.
- Chegaralar (120 mm/s, 20 mm, 85 mm, nisbat 1.2, hoshiya 4 mm) **taxminiy o'quv qiymatlari**; panelda ham shunday yozilgan.

Manbalar (DOI sarlavhasi tekshirilgan): Pinar & Govsa 2006, 10.1007/s00276-006-0094-z (chakka arteriyasi); Vogel 2011,
10.3171/2011.3.JNS101310 (perforator 9/1652 = 0.54 %); Brown 2024, 10.1007/s10143-024-02307-1.

## Boshqa papkalarda kerak

- `src/or/hands3d/`: qo'lni asbobga bog'lash uchun `Overlay.hold()` beradigan nuqta, yo'nalish va asbob turi bo'yicha ushlash.
- `src/or/props/` (AG-24): `CraniotomyProps` interfeysini bajaradigan modellar; `Overlay` konstruktorining ikkinchi argumenti (hozir `defaultProps`).
- `src/or/head/`: choyshabsiz holatda teri ostidagi kalla/tomir chiziqlarini berkitish.
