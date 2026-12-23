# RL-B3 — bemor boshi va terisi, 2-bosqich

Branch: `rl/head-2` (asos: `int/rl` 6364fc2) · port 3022 · `int/rl`, `sx/main`, `master` ga **birlashtirilmagan**

## Oddiy tilda

Boshdagi soch, qosh va kiprik endi alohida ingichka tolalar: cheti yumshoq, nuqta-nuqta emas.
Ko'z tirqishidan ko'rinib turgan tomirlar yo'qoldi. Tepadagi dumaloq olingan joy endi faqat EVD tanlanganda chiqadi, tanlangan tomonda.
Xonadan chiqqanda atlas ko'rinishi to'liq avvalgi holiga qaytadi (tekshirildi).
**Bosh travma kraniotomiyasida hali yonga burilmagan.** Sinab ko'rildi, chiroyli chiqadi, lekin olingan suyak havoda qiyshiq turib qoladi
va bo'yindan tomirlar chiqadi. Buni to'g'rilash uchun boshqa papkadagi fayllar kerak, ro'yxati pastda.
Yana bir eski xato topildi: xonaga **ikkinchi marta** kirib operatsiya qilinsa, suyak oynasi ochilmaydi. Sababi aniq, yechimi pastda.

| Oldin | Keyin |
|---|---|
| ![](RL-B3/top-before.jpg) | ![](RL-B3/top-after.jpg) |
| ![](RL-B3/front-before.jpg) | ![](RL-B3/front-after.jpg) |
| ![](RL-B3/threeq-before.jpg) | ![](RL-B3/threeq-after.jpg) |
| EVD tanlanganda, o'ng tomon: ![](RL-B3/evd-patch.jpg) | Travma, soch olingan: ![](RL-B3/trauma.jpg) |

## Nima qilindi

| Kamchilik | Sabab | Yechim |
|---|---|---|
| Soch va qosh nuqta-nuqta, cheti keskin | Soch faqat nuqtali qatlamlardan yasalgan; niqob bitta uchburchakda tugardi | `strands.ts`: alohida tolalar, pikseldan ingichkasi shaffofroq chiziladi; niqob 1-2 sm ichida siyraklashadi; qatlamlar faqat ichkarida |
| Ko'z tirqishidan 4-12 piksel tomir | Qovoqlar orasidagi tirqish bo'sh ko'z kosasiga ochiq | `lids.ts`: tirqish nur bilan topiladi, qovoq qalinligi ichida yopiladi; kipriklar qo'shildi |
| Sochli boshda dumaloq olingan joy | Doira doim yoqilgan edi | `HeadPanel.tsx`: faqat EVD yoki Kocher teshigi tanlanganda |
| Doira noto'g'ri tomonda edi | Sahnada +x bemorning **chap** tomoni; "o'ng Kocher" chapga qo'yilgan | EVD da tanlangan tomon; markaz Kocher nuqtasidan 8-9 mm (oldingi yo'nalishda 42-45 mm) |
| Xona ichida yuklangan qatlam qopqoqlari | `polygonOffset` faqat kirish paytida o'chirilardi | `BrainScene.ts`: qopqoq xona ichida yaratilsa ham o'chiq |

Oldingi commitlarda (shu branch): `head-b3` meshi (bo'yin tomirlarni yopadi, yuz qalinligi T-Table 2023 bo'yicha), soch olingan holat,
3 shtiftli qisqich, "Shtiftlar va to'qima qalinligi" jadvali (PhD).

## polygonOffset: kirishdan oldin va chiqqandan keyin (`scripts/audit-materials.mjs`)

| Holat | Qopqoqlar: oldin / ichkarida / keyin | Solishtirilgan materiallar | Farq |
|---|---|---|---|
| Oddiy kirish | 447/447 · 0/447 · 447/447 | 901 | 0 |
| Travma kraniotomiyasi rejalangan | 447/447 · 0/447 · 447/447 | 901 | 0 |
| Ichkarida Desikan qatlami yuklangan | 447/447 · 0/517 (tuzatishdan oldin **70**/517) · 517/517 | 901 | 0 |
| Kesim tekisligi yoqilgan | 517/517 · 0/517 · 517/517 | 1042 | 0 (kesim yuzasi qayta quriladi, qiymatlari bir xil) |

Har materialda 13 qiymat: polygonOffset (3 ta), side, transparent, opacity, depth (3 ta), blending, colorWrite, visible, clippingPlanes soni.

## Raqamlar

- Soch: 139 364 uchburchak (oldin 105 112), qosh va kiprik 3 882 (oldin 4 016).
- Soch narxi: kadr medianasiga +1.3…2.0 ms (5 o'lchov: 12.2/10.9, 11.5/10.0, 13.0/11.4, 14.7/12.7, 12.5/10.9 ms). Oldingi soch shu mashinada +0.2 ms
  (bitta o'lchov: 12.0/11.8). O'lchov shovqini ≈ 1-2 ms. Soch olingan yoki operatsiya boshlangan bo'lsa narx yo'q.
- `audit-skin`: 9 ko'rinishning hammasida **0** piksel (oldin 0-12). Endi bitta piksel ham xato hisoblanadi.
- `audit-head.py`: suyak teridan chiqishi 0 (8000 nuqta), gumbaz medianasi 8.45 mm (p5 7.19, p95 9.70), 25 yuz nuqtasidan 24 tasi
  jadvaldagi ±1 SD ichida.

## Regressiya

Hammasi `a97f68e` commitida, bitta yugurishda, birinchi urinishda (undan keyin faqat shu hujjat qo'shildi). tsc va build ✓.

| Skript | ✓ | ✗ |
|---|---|---|
| `audit-prep` | 17 | 0 |
| `audit-skin` | 1 | 0 |
| `audit-materials` | 8 | 0 |
| `shot-face` | 1 | 0 |
| `shot-head` | 14 | 0 |
| `shot-or` | 18 | 0 |
| `shot-layers` | 13 | 0 |
| `audit-exposure` | 24 | 0 |
| `shot-craniotomy` | 43 | 0 |
| `shot-evd` | 29 | 0 |
| `shot-evd-ui` | 12 | 0 |
| `shot-dbs` | 19 | 0 |
| `shot-dbs-ui` | 16 | 0 |
| `audit-head.py` (`head-b3` meshi shundan keyin o'zgarmagan) | o'tdi | 0 |

## Bosh yonga burilishi: nega qilinmadi

Sinov (kodga kirmagan): xona, tana, chiroq va kamera "tepasi" miya atrofida 45° burildi, bo'yin buraldi. Miya va operatsiya maydoni joyida.

| Yotqizish, 45° | Suyak olingan qadam: hozir (chapda) va 45° (o'ngda) |
|---|---|
| ![](RL-B3/turn45-prep.jpg) | ![](RL-B3/turn45-bone.jpg) |

(O'ngdagi oynada suyak ko'rinishi burilishdan emas, pastdagi "ikkinchi kirish" xatosidan.)

Foyda: jarrohlik maydoni 79° o'rniga yuqoridan 36° ga keladi (maydon normali va xona tepasi orasidagi burchak).
Nima buziladi va nima kerak:

1. `src/or/anatomy/operativeField.ts`, `boneRest()`: "tepa" qattiq `(0, 0, 1)`. Suyak qopqog'i stolga nisbatan 45° qiyshiq turadi.
   Kerak: xona "tepasi"ni `room` dan olish va joyni xona koordinatasida tanlash.
2. `src/or/orMode.ts`: `UP` doimiy; reja ochilganda `scene.setUp(room.up)` kerak. Maydon kamerasi tik tepaga yaqinlashadi, `minPolarAngle` tekshirilsin.
3. `src/or/hands3d/SurgeonHands.ts`: yelka joyi bir marta, xona ochilganda hisoblanadi, `DOWN` doimiy. Burilgandan keyin qayta hisoblash kerak.
4. Bo'yin: teri buralganda atlasning bo'yin tomirlari teridan chiqadi (rasmda). Jag'dan pastdagi tomirlarni shu holatda yashirish yoki birga burash.
5. `room.ts` (shu vazifa ichida): `turn(deg)`, choyshab va qisqich qayta quriladi. PhD: burchak panelda, manba bilan yoki "taxminiy".

1-3 birlashtirilgandan keyin, bitta yozuvchi qilishi ma'qul. EVD va DBS burilmaydi (bosh neytral).

## Topilgan xato: ikkinchi kirishda suyak oynasi ochilmaydi

Takrorlash: xona → travma → chiqish → xona → travma → "suyak olindi" qadami. Oynada dura o'rniga atlas suyagi ko'rinadi.

![](RL-B3/second-visit.jpg)

Chapda ikkinchi kirish, o'ngda o'sha kadr sinov tuzatishi bilan. Sabab: `src/or/anatomy/fieldMask.ts` har kirishda yangi `uniforms` yaratadi, lekin
`customProgramCacheKey` o'sha-o'sha; three.js atlas materialining eski dasturini oladi, `onBeforeCompile` chaqirilmaydi va eski (o'chirilgan) niqob
qoladi. Yechim: kalitga har `FieldMask` uchun yangi raqam qo'shish (sinaldi, ishlaydi) yoki `uniforms` ni modul darajasida bitta qilish.
Bu fayl shu branchda o'zgarmagan, ya'ni xato avvaldan bor. `drill/cutout.ts` da ham shu usul, tekshirilmagan.

## Qolgan kamchiliklar

- Bosh yonga burilmagan (yuqorida). Ikkinchi kirish xatosi tuzatilmagan (yuqorida).
- Soch cheti yaqindan qaralganda qatlam boshlanadigan joyda mayda qora nuqtalar hali bilinadi. Chakka oldida soch (bakenbard) yo'q.
- `orMode.ts` dagi "Mikroskop" ko'rinishi izohda o'ng Kocher deb yozilgan, aslida chap tomonga qaraydi (+x). Endi u yerda soch ko'rinadi.
- Tepa nuqtada (vertex) teri qalinligi 6.9 mm, jadvalda 5.0 ± 1.5: gumbaz operatsiya maydoni uchun ataylab moslanmagan. Ko'z ostida 9.5 mm,
  jadval chegarasida (6.5 ± 3.0).
- Real foto bilan solishtirilmagan.
- Foydalanuvchining oddiy Chrome'ida va telefonda tezlik sinalmagan.

Manbalar: `ATTRIBUTION.md` (T-Table 2023, 10.1007/s00414-023-03087-x; shtiftlar 10.1038/s41598-024-55227-x). Yangi tashqi manba olinmadi.
Olingan joy radiusi 48 mm: taxminiy.
