# Atamalar lug'ati

`terms.json`: atlasdagi har bir atamaning lotincha, inglizcha, o'zbekcha, ruscha (`ru`, sinonimlari `ruAlt`) va keyin qoraqalpoqcha (`kaa`) nomi.
Tarjima shu lug'atdagi nomlar bilan yoziladi. Hozir **namuna**: 34 ta atama.

## Qoidalar

- **Ruscha nom faqat manbadan.** Ikkala manbada ham topilmasa `ru` bo'sh qoladi, lotinchasi ko'rsatiladi, `note` ga sababi yoziladi.
- **`checkedBy` bo'sh = mutaxassis ko'rmagan.** Ikki manbada borligi tekshirilgan degani emas. Mutaxassis ko'rmagan til saytga chiqmaydi.
- **Lotincha nom yetarli emas:** bir nom ikki tuzilmada uchraydi (nucleus arcuatus gipotalamusda ham, uzunchoq miyada ham bor). Shuning uchun har atama TA98 kodi bilan bog'lanadi.
- `la` va `uz` atlasdagi (`src/data/content/`) nomga aynan teng.

## Manbalar

1. `ifaa`: IFAA (Xalqaro anatomlar assotsiatsiyalari federatsiyasi) saytidagi TA98 lotincha-ruscha jadvallari, https://ifaa.unifr.ch/Public/TNAEntryPage/prop/ViewTA98LARU.html .
   Sayt tarjimalarni ochiq mulk (public domain) deb e'lon qilgan. Ruscha ustun **tugallanmagan**: ko'p qator bo'sh, xatolar bor ("гвердая", "эадная спайка", crus cerebri = "вентральная часть"), shuning uchun ko'chirilmaydi, solishtiriladi.
   Terminologia Neuroanatomica (CC BY-ND) dan matn olinmaydi.
2. `wiki`: rus Vikipediyasi maqolasining sarlavhasi va boshidagi nomlar (CC BY-SA 4.0). Ilmiy manba emas, ikkinchi ko'z sifatida.

Yetishmayotgani: chop etilgan rasmiy ruscha ro'yxat yoki darslik bilan solishtirish va mutaxassis ko'rigi.

## Tekshiruv

```bash
node scripts/check-glossary.mjs            # faylning o'zi
node scripts/check-glossary.mjs --online   # har bir iqtibosni ikkala manbadan qayta o'qiydi
```
