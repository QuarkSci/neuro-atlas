# RL-D1 — operatsiya maydoni: qatlam-baqatlam, faqat kerakli joyni ochish

Branch: `rl/craniotomy` (asos: `int/rl` 60d7665) · port 3024 · `sx/main`, `master`, `int/rl` ga **birlashtirilmagan**

## Oddiy tilda

Uch amaliyotda (Kocher teshigi, peshona va pterional kraniotomiya) bosh steril choyshab bilan yopiladi, faqat operatsiya oynasi ochiq qoladi.
Har qadam faqat o'z qatlamini ochadi: teri, yog', galea, periost, chakka mushagi, suyak, dura, miya.
Choyshab ustidagi tirnalgan chiziqlar, jigarrang "soqol" teri, teshikdagi tik yoriq va yassi periost to'rtburchagi yo'qoldi.

![kocher](RL-D1/kocher-2.jpg)
![kocher, mikroskop](RL-D1/kocher-6-microscope.jpg)
![peshona](RL-D1/frontal-6.jpg)
![pterional, mushak](RL-D1/pterional-3.jpg)
![pterional, miya](RL-D1/pterional-6.jpg)

## Nima edi va sababi

| Nuqson | Sabab | Yechim |
|---|---|---|
| Choyshab/teri ustida ingichka chiziqlar | Dasturiy rasterizator (SwiftShader) qirrasi bilan turgan uchburchaklarning chuqurligini xato hisoblaydi: ostidagi kalla, tomir, po'stloq "yaltiraydi" | Choyshab yopiq turganda ostidagi atlas chizilmaydi (`FieldMask` `cover` va `near` qoidalari) |
| Choyshab teriga yopishgan bo'yoqdek | Niqob orqali kesilgan teri nusxasi edi | `drapeSheet.ts`: haqiqiy mato to'ri, hoshiyasi oyna bo'yicha aniq, burmalari bor |
| Jigarrang, dog'li teri | Soch qoldig'i teksturasi | Maydonning o'z terisi: boshning teri materiali, to'liq olingan soch |
| Teshik tepasida tik yoriq | Devor halqasi yopilmagan | Devorlar yopiq halqa, suyak 3 qatlam (tashqi, diploe, ichki) |
| Yassi periost to'rtburchagi | Panjara kesma chegarasidan tor edi | Periost kesma bo'ylab kengaytirildi, ho'l tolali tekstura |
| Dura tomirlari "multfilm" | Tasodifiy chiziqlar | Atlasning o'rta meningeal arteriyasi (haqiqiy yo'li) duraga tushirildi |
| Miya ustida qizil arteriyalar ikki marta | A-4 tomirlari yoqilganda atlas qismlarining orqa yuzalari ("cap") chizilib qolardi | `realMeshes.ts`: ular ham o'chiriladi |
| Mayfield qisqichi maydonga kirardi | Qisqich nuqtalari o'ng chakkada | Choyshab ostida ko'rinmaydi; choyshabsiz pterional uchun nuqtalar boshqa joyda (`room.setPins`) |

## Tekshiruv (`audit-exposure.mjs`, chegaralar o'zgartirilmadi)

| | dura ochilguncha po'stloq | oynadan tashqarida | oyna ichida ko'ringan po'stloq (90–110 %) |
|---|---|---|---|
| Kocher | 0 px | 0 px | 71 mm² = 91.2 % |
| Peshona | 0 px | 0 px | 751 mm² = 91.8 % |
| Pterional | 0 px | 0 px | 559 mm² = 92.8 % |

Oldin 81 / 89 / 77 % edi. Sababi haqiqiy: dura qopqog'i buklangan joyda juda yo'g'on o'ralib po'stloqni to'sardi (0.4 mm matoga 1.2–4 mm
yoy); pterionalda yana o'sha "cap" arteriyalari. Ikkalasi geometriyada tuzatildi, mezon emas.

**Halol eslatma:** choyshab yopiq turganda po'stloq dura ochilguncha umuman chizilmaydi, shuning uchun birinchi ustun endi "niqob to'g'ri
ishlayaptimi" ni tekshiradi, qatlamlar orasida tirqish yo'qligini emas.

`NA_GPU=1` — `audit-exposure`, `shot-exposure`, `shot-craniotomy` ni Mac GPU'sida yurgizadi (bir necha barobar tez). Kocher va peshona
suratlari dasturiy rejimda ham ko'rildi.

## Raqamlar

O'lchovlar endi yuzaning o'zida olinadi (`arcMm`, `areaMm2`): tekislikdagi koordinata markazdan uzoqda 10–30 % cho'zilgan edi.
Rejalash vaqti: 0.33–0.64 s.

## Qolgan farqlar

- Yog' qatlami soyada zaytun rangga og'adi; qon va ho'llik (A-6) yo'q.
- Loskut silindr bo'ylab buklanadi: haqiqiy terining notekis osilishi yo'q.
- Choyshab bo'yin va quloq yonida biroz "bosh shakliga yopishgan".

## Regressiya

`shot-or` 18, `shot-head` 14, `shot-layers` 13, `shot-evd` 29, `shot-tools` 19 — hammasi ✓, ✗ yo'q. `tsc` va `npm run build` o'tdi.
