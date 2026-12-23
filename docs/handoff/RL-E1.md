# RL-E1 — Antigravity jihozlari (AG-24) va ho'l to'qima shaderi (AG-23)

Branch: `rl/integrate-ag` (asos: `int/rl` 3fa23f5) · kod commitlari `9b7de6f`, `c1829e4` · port 3024 · boshqa branchga **birlashtirilmagan**

## Oddiy tilda

Antigravity yasagan jihozlar hozirgilari bilan yonma-yon rasmga olindi. Yaxshirog'i olindi, yomonrog'i olinmadi.
Endi perforator, kraniotom, skalpel va shprits haqiqiysiga o'xshaydi; suyak plastinkasi bir butun, avval uzilgan zanjirdek edi.
Miya, dura va loskutning ichki tomoni iliqroq va nam ko'rinadi, avval kulrang va quruq edi. O'zgarish kuchli emas, lekin rasmda bilinadi.
Buning narxi kichik: har kadrga 0.2-1.6 ms qo'shildi.
Choyshab, plyonka, bosh qisqichi va klipslar avvalgicha qoldi: Antigravity varianti yomonroq chiqdi.

| Oldin (chapda) va hozir (o'ngda) |
|---|
| Miya: ![](RL-E1/miya.jpg) |
| Dura va loskut osti: ![](RL-E1/dura-loskut.jpg) |

## Jihozlar: nima olindi

Uchtalik rasmlarda: oldingi · AG-24 aslida · hozirgi.

| Jihoz | Qaror | Sabab |
|---|---|---|
| Perforator | olindi, moslab | Keskich, mufta va 14/11 halqasi ko'rinadi. AG-24 da qovurg'alar yonga chiqib turardi, tuzatildi |
| Kraniotom | olindi, moslab | Egri oyoqcha va spiral keskich. AG-24 da keskich dastaga yetmay havoda turardi, tuzatildi |
| Skalpel | olindi, moslab | Haqiqiy 3-dasta shakli, chiziqlari va shkalasi bor |
| Shprits | olindi | Shkala, porshen, to'q sariq igna asosi |
| Plastinka | faqat shakli | Ikki teshikli "suyakcha" shakli bir butun. AG-24 metalli bu xonada qora ko'rinadi, shuning uchun rangi o'zimizniki |
| Teshik qopqog'i | olinmadi | Shakli deyarli bir xil, AG-24 niki qora |
| Raney klipsi | olinmadi | Ikki alohida plita; hozirgisi qirrani o'rab turgan yagona prujina |
| Klips qo'ygich, dura qaychisi, pinset | olinmadi | Qaychida halqa yo'q, qisqich halqalari boshqa joyda; barmoqlar halqadan chiqib ketardi |
| Bosh qisqichi | olinmadi | Qattiq ramka: juft shtift orasi 52 mm, bizda 66 mm (har biri 7 mm chetda) va o'qdan 12.5° qiyshiq |
| Choyshab, plyonka | olinmadi | Gumbaz shaklida: bosh shakliga tushmaydi, plyonka to'rtburchak bo'lib choyshabdan chiqib turadi |
| Sochiq qisqichi, bipolyar | olinmadi | Sochiq qisqichi ilgak o'rnini bosmaydi; bipolyar kraniotomiyada ishlatilmaydi (rasmda solishtirilmadi) |

![perforator](RL-E1/perforator.jpg)
![perforator uchi: oldin, hozir](RL-E1/perforator-uchi.jpg)
![kraniotom uchi: oldin, hozir](RL-E1/kraniotom-uchi.jpg)
![skalpel oldin, hozir; shprits hozir (har rasmda chapdagi bizniki, o'ngdagi AG-24)](RL-E1/skalpel-shprits.jpg)
![plastinka](RL-E1/plastinka.jpg)
![klips: bizniki, AG-24](RL-E1/klips.jpg)
![choyshab va plyonka: bizniki, AG-24](RL-E1/choyshab.jpg)
![bosh qisqichi: bizniki, AG-24](RL-E1/qisqich.jpg)

"Uchi" rasmlarida har yarmida chapdagi asbob bizniki, o'ngdagisi AG-24.

**Qo'l ushlashi.** Ushlashlar avvalgi dasta o'lchamiga hisoblangan. Shuning uchun barmoq tegadigan qism o'lchami saqlandi, AG-24 dan ish uchi va
bezaklar olindi. Ushlashlar qayta hisoblanmadi; qo'l tekshiruvi qayta o'tdi (pastda).

**Mutaxassis uchun.** Panelda "Ushlash" ichida asbobning o'lchami yoziladi. Bular savdo o'lchamlari, **taxminiy**: AG-24 keltirgan maqolalar
jihoz mavzusida, lekin o'lchamlarni tasdiqlamaydi.

Kod: `src/or/craniotomy/models.ts` (yangi), `props.ts`, `grips.ts`. Ishlatilmagan `src/or/props/` o'chirildi, asl nusxasi `ag/AG-24` branchida.

## Ho'l to'qima shaderi

Ulangan joylar: po'stloq, miya tomirlari, maydondagi dura va uning qopqoqlari, loskutning ichki tomoni. Atlas materiallariga tegmaydi.

| AG-23 dagi muammo | Yechim |
|---|---|
| Material ikkinchi marta yamalsa, eski shader dasturiga bog'lanib qolardi | Kalitda yamash soni bor. Tuzatish olib tashlansa, `audit-wet` yiqiladi (tekshirildi) |
| Dura tomirlari oqarib ketardi | Sochilgan nur to'qimaning o'z rangini oladi |
| Buklanayotgan loskutda relyef "suzardi" (bizda nuqtalar har kadrda ko'chadi) | Relyef `uv` dan olinadi |
| Po'stloq haddan tashqari qizil, yaltirash ko'rinmasdi | Qizillik kamaytirildi, yaltirash kengaytirildi (ko'z bilan tanlangan) |

`fieldMask` va `cutout` bilan zanjir ikki xil tartibda sinaldi: kesilgan piksellar soni bir xil, shader xatosi yo'q.

**Kadr vaqti** (`scripts/perf-wet.mjs`, headless Chrome, Mac GPU; shader navbat bilan yoqib-o'chirildi; median / p95, ms):

| Ko'rinish | 1286×800: o'chiq → yoniq | Retina (2×): o'chiq → yoniq |
|---|---|---|
| Dura kesish | 13.1 / 21.1 → 13.3 / 21.7 | 18.9 / 32.8 → 19.4 / 33.7 |
| Miya ochiq, jarroh | 13.1 / 20.8 → 13.5 / 20.5 | 18.9 / 32.8 → 19.6 / 34.1 |
| Miya ochiq, mikroskop | 14.9 / 24.8 → 15.5 / 25.8 | 23.0 / 40.9 → 24.4 / 43.9 |

Har holatda 8 yugurish, ikki marta takrorlandi (jadvalda ikkinchisi; Retina: 4 yugurish, bir marta), har biri 65 kadr. Tinch paytda yugurishlar orasidagi farq medianada 0.1-0.5 ms, p95 da 8 ms gacha.
Boshqa ish yurgan paytda vaqtlar ikki barobargacha oshdi, lekin yoniq va o'chiq orasidagi farq kichikligicha qoldi.
Shader qo'shilishidan oldingi kod: 13.3 / 13.3 / 15.1 ms, ya'ni o'chirilgan holat bilan bir xil. Sekinlashuv 2-7 %, shuning uchun panelga o'chirgich
qo'yilmadi. Sinov uchun: `__orMode.wet(false)`.

## Manbalar

Ikkala branchdagi 17 DOI ning hammasi Crossref'da bor va sarlavhasi mos. Ikki izoh: `10.7759/cureus.14893` umurtqa operatsiyasi haqida
(kraniotom o'lchamiga manba emas); `10.3171/2009.5.jns081481` klips haqida, AG-24 uni skalpelga ham qo'ygan edi.
`clearcoat` hamma joyda 0.

## Tekshiruv

To'liq ro'yxat (`scripts/or-verify.sh`, 24 skript) `c1829e4` da bir marta yurdi: 23 skript o'tdi, `audit-exposure` yiqildi (20 ✓, 4 ✗).

**Yiqilish sababi.** Bu tekshiruv miyani bir xil pushti rangga bo'yab, pikselini sanaydi. Suyuqlik yaltirashi pushti rangni oqartirgan va
piksellar sanoqqa kirmagan. Tekshiruvga shaderni o'chirish qo'shildi (u sheen va specular'ni avvaldan o'chiradi), chegaralar o'zgarmadi.
Qayta yurganda 24 ✓. Natija `int/rl` kodidagi bilan aynan bir xil: 91.8 / 97.4 / 95.8 %. Tuzatishdan keyin faqat shu skript qayta yurdi,
to'liq ro'yxat emas; `src/` o'zgarmagan.

| Skript | ✓ | ✗ | Skript | ✓ | ✗ |
|---|---|---|---|---|---|
| shot-or | 18 | 0 | shot-drill | 21 | 0 |
| shot-head | 14 | 0 | shot-drill-ui | 15 | 0 |
| shot-layers | 13 | 0 | shot-dbs | 19 | 0 |
| shot-real | 9 | 0 | shot-dbs-ui | 16 | 0 |
| shot-exposure | faqat rasm | 0 | shot-skill | 12 | 0 |
| audit-exposure (qayta) | 24 | 0 | audit-prep | 17 | 0 |
| shot-craniotomy | 64 | 0 | audit-skin | 1 | 0 |
| shot-face | 1 | 0 | audit-materials | 8 | 0 |
| shot-hands3d | 25 | 0 | audit-revisit | 6 | 0 |
| shot-tools | 19 | 0 | audit-wet (yangi) | 14 | 0 |
| shot-evd | 29 | 0 | audit-pick | diff 0 | 0 |
| shot-evd-ui | 12 | 0 | audit-lesions | 86 hudud, farq 0 | 0 |

Qo'llar: 6 asbobning hammasida maydon va asbob ichida 0 nuqta. Kraniotomiyada kadr 11.7 / 18.7 ms, ko'rsatkich harakati 4.4 / 18.5 ms.

## Hali to'g'ri emas yoki tekshirilmagan

1. Miya yuzasining yaltirashi hali kuchsiz: chiroq ostidagi haqiqiy miyadek porlamaydi. Rang va yaltirash ko'z bilan tanlangan, o'lchov emas.
2. Pulsatsiya o'chiq: sahna faqat biror narsa o'zgarganda chiziladi.
3. AG-23 dagi namlik va qon ta'minoti boshqaruvlari (`setWetTissueHydration`, `setWetTissuePerfusion`) panelga chiqarilmagan.
4. "O'quv ko'rinishi"dagi butun dura qatlami shadersiz qoldi.
5. Foydalanuvchining oddiy Chrome'ida va telefonda tezlik o'lchanmagan.
6. Neyroxirurg asboblarni ko'rmagan.
7. Avvaldan qolgan va tegilmagan: bosh yonga burilmagan, skalpel va perforatorda bilak ~100° bukiladi, qo'l oynani to'sadi, miya tomirlari uzuq-uzuq.
