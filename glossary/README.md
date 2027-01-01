# Atamalar lug'ati

`terms.json`: atlasdagi har bir atamaning lotincha, inglizcha, o'zbekcha, ruscha (`ru`, sinonimlari `ruAlt`) va keyin qoraqalpoqcha (`kaa`) nomi.
Tarjima shu lug'atdagi nomlar bilan yoziladi. `terms.json` da 34 ta asosiy atama ikki manba bilan solishtirilgan.

`ru-names.json`: atlasdagi qolgan har bir ruscha nom qayerdan olingani. `ifaa` (TA98 kodi va jadvaldagi yozuv), `wiki` (nom uchragan maqola),
`web` (bitta maqola), `built` (manbali so'zlardan tuzilgan), `map` (atlas sohasining kodi va tavsifi), `none` (manba yo'q: saytda lotincha, taklif `suggested` da).

`kaa-names.json`: qoraqalpoqcha nomlar manbasi: `book` (rasmiy darslik, 2019, beti bilan), `wiki`, `built`, `native` (ona tilida so'zlashuvchi aytgan, sanasi bilan), `none`.

Ona tili qoraqalpoqcha bo'lgan tibbiyot talabasi saytni ko'rib chiqdi (2027-01-01): "miy baǵanası" emas, **"miy paǵanası"**; miyacha = **"kishi miy"** (sinonimi "miyshe"). Qolgan qoraqalpoqcha gaplarni to'g'ri dedi.

## Qoidalar

- **Ruscha nom faqat manbadan.** Ikkala manbada ham topilmasa `ru` bo'sh qoladi, lotinchasi ko'rsatiladi, `note` ga sababi yoziladi.
- **`checkedBy` bo'sh = mutaxassis ko'rmagan.** Ikki manbada borligi tekshirilgan degani emas. Mutaxassis ko'rmagan til saytda faqat "sinov" belgisi bilan turadi (2026-12-30).
- **Lotincha nom yetarli emas:** bir nom ikki tuzilmada uchraydi (nucleus arcuatus gipotalamusda ham, uzunchoq miyada ham bor). Shuning uchun har atama TA98 kodi bilan bog'lanadi.
- `la` va `uz` atlasdagi (`src/data/content/`) nomga aynan teng.

## Manbalar

1. `ifaa`: IFAA (Xalqaro anatomlar assotsiatsiyalari federatsiyasi) saytidagi TA98 lotincha-ruscha jadvallari, https://ifaa.unifr.ch/Public/TNAEntryPage/prop/ViewTA98LARU.html .
   Sayt tarjimalarni ochiq mulk (public domain) deb e'lon qilgan. Ruscha ustun **tugallanmagan**: ko'p qator bo'sh, xatolar bor ("гвердая", "эадная спайка", crus cerebri = "вентральная часть"), shuning uchun ko'chirilmaydi, solishtiriladi.
   Terminologia Neuroanatomica (CC BY-ND) dan matn olinmaydi.
2. `wiki`: rus Vikipediyasi maqolasining sarlavhasi va boshidagi nomlar (CC BY-SA 4.0); `ru-names.json` da nom maqola matnining istalgan joyida uchragan bo'lishi mumkin. Ilmiy manba emas, ikkinchi ko'z sifatida.

Yetishmayotgani: chop etilgan rasmiy ruscha ro'yxat yoki darslik bilan solishtirish va mutaxassis ko'rigi.

## Tekshiruv

```bash
node scripts/check-glossary.mjs            # faylning o'zi
node scripts/check-glossary.mjs --online   # har bir iqtibosni ikkala manbadan qayta o'qiydi
```
