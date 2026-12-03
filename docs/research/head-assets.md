# Real odam boshi va yuz assetlari (AG-22): litsenziya, manba va moslash tadqiqoti

> Sana: 2026-12-03 · Vazifa: **AG-22** (`docs/REALISM.md` 3-bo'lim, B-2 poydevori) · Branch: `ag/AG-22`

## 1. Litsenziya qoidasi

`AI.md` 2-bo'lim va `docs/REALISM.md` 2–3-bo'lim talablari:
- Bosh/yuz 3D meshi, teri PBR teksturalari, ko'z va quloqlar uchun **faqat CC0 yoki CC BY** ruxsat etiladi.
- **CC BY-ND** (hosila/deformatsiyani taqiqlaydi — biz esa meshni atlas suyagiga non-rigid moslaymiz) hamda **editorial / faqat shaxsiy / tijoratsiz akademik** (FLAME, BFM, Universal Head 3DMM) litsenziyalar **rad etiladi**.

---

## 2. Manbalar solishtiruvi va litsenziya sahifalaridan iqtiboslar

| Manba | Nima beradi | Litsenziya | Format / Topologiya | Qaror |
|---|---|---|---|---|
| **MakeHuman / MPFB2** (`makehumancommunity/mpfb2`) | To'liq odam bazaviy meshi (`base.obj`: bosh, yuz, quloq, burun, lab, ko'z qovoqlari, bo'yin) + ko'z olmalari (`helper-l-eye`, `helper-r-eye`) + toza UV xarita | **CC0 1.0 Universal** (aktivlar; kod GPLv3, lekin eksport/aktivlar to'liq CC0) | Wavefront `.obj` (toza quad topologiya, 4 581 bosh+bo'yin uch, UV tayyor) | **Tanlandi (asosiy bosh + ko'z)** |
| **O'z protsedural PBR teksturalarimiz** (`head_fit.py`) | 1024×1024 teri albedo, normal (poralar), roughness + ko'z olmasining sklera/iris/qorachiq teksturasi | **CC0 1.0** (loyiha ichida deterministik generatsiya) | `.png` (`public/or/skin/*`) + GLB ichiga joylangan | **Tanlandi (teri + ko'z PBR)** |
| **Poly Haven** (`polyhaven.com`) | Yuqori aniqlikdagi PBR teksturalar va HDRI (kelajakda D — xona va qo'shimcha teri/mato uchun) | **CC0** | `.png`/`.exr`/`.gltf` | Zaxira / D bosqich uchun |
| **FLAME / Basel Face Model / Universal Head 3DMM** | Statistik 3D yuz modellari | Akademik / notijorat cheklovli, qayta tarqatish taqiqlangan | `.pkl`/`.obj` | **Rad etildi** (CC0/CC BY emas) |
| **Sketchfab (umumiy qidiruv)** | Turli mualliflar skanlari | Aralash (ko'p hollarda CC BY-NC / CC BY-ND / noto'g'ri teglangan) | `.glb` | **Rad etildi** (litsenziya xavfi) |

### Litsenziya sahifalaridan aniq iqtiboslar (tekshirilgan: 2026-12-03)

1. **MakeHuman / MPFB2** — [`https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md`](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md) (C va D bo'limlar) va [`LICENSE.ASSETS.md`](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.ASSETS.md):
   > *"The assets are defined as any data contributing to the output from MPFB. This includes: The base mesh and proxies, Targets and modifiers, Textures, Clothes (any MHCLO-based asset), Rigs, poses and expressions, JSON data with mesh information. These assets have been released under CC0 1.0 Universal. In summary this means that to the fullest extent possible, it is the intention of the MakeHuman team that anyone can do whatever they want with it."*
   > *"It is the opinion of the MakeHuman team that no output from MPFB contains any trace of program logic... As the assets have been released under CC0, there is no limitation on what you can do with this combined output."*

2. **Poly Haven** — [`https://polyhaven.com/license`](https://polyhaven.com/license):
   > *"Our assets are all licensed as CC0, which is effectively Public Domain even in jurisdictions that do not support the Public Domain."*

---

## 3. Koordinata tizimi va `headLayers.ts` (B-1) bilan moslik

- Atlas suyaklari (`SKULL_IDS`, 15 ta mesh `public/meshes/gross/*.glb`) MNI152 RAS (mm) koordinatalarida saqlanadi; sahnada `src/scene/loader.ts` dagi `MNI_TO_SCENE` matritsasi bilan `three = (-mni_x, mni_z, mni_y)` ga o'tkaziladi (Y yuqoriga, +Z oldinga/yuzga, +X bemorning chap tomoni).
- MakeHuman `base.obj` ham tabiiy ravishda **Y yuqoriga, +Z oldinga, +X chap** (desimetrda) berilgan — bu `MNI_TO_SCENE` bilan aynan mos!
- `public/or/head.glb` to'g'ridan-to'g'ri **sahna koordinatalarida (mm)** eksport qilinadi, shuning uchun `room.ts` / `HeadLayers` da qo'shimcha burish yoki masshtablash talab etilmaydi.
- `src/or/anatomy/headLayers.ts` dagi `HEAD_FRACTIONS` (`skin: [0, 0.4]`, `fat: [0.4, 0.68]`, `galea: [0.68, 0.9]`, `pericranium: [0.9, 0.97]`) bosh gumbazi ustidagi 5–7 mm yumshoq to'qima qatlamiga tayanadi. Shuning uchun `head_fit.py` bosh gumbazida **≥ 6.2 mm** (temporal chuqurchada mushak hisobiga **≥ 7.5 mm**, ensada **≥ 6.5 mm**) minimal qalinlikni ta'minlaydi — `head.glb` shu qatlamlar ustiga aniq tushadi va suyakka hech qayerda kirmaydi.

---

## 4. Hududiy yumshoq to'qima qalinligi (ilmiy manbalar — Crossref API ✓)

Barcha DOI'lar `https://api.crossref.org/works/<doi>` orqali 2026-12-03 da tekshirilgan:

1. **De Greef, S., Claes, P., Vandermeulen, D., Mollemans, W., Suetens, P., & Willems, G. (2006).** *Large-scale in-vivo Caucasian facial soft tissue thickness database for craniofacial reconstruction.* Forensic Science International, 159, S126–S146. DOI: [`10.1016/j.forsciint.2006.02.034`](https://doi.org/10.1016/j.forsciint.2006.02.034)
   - Glabella ≈ 5.1–5.6 mm, peshona (metopion) ≈ 4.5–5.0 mm, burun ko'prigi ≈ 3.0–3.5 mm, yonoq/zygoma ≈ 7–11 mm, iyak (menton) ≈ 7–11 mm.
2. **Stephan, C. N., & Simpson, E. K. (2008).** *Facial Soft Tissue Depths in Craniofacial Identification (Part I): An Analytical Review of the Published Adult Data.* Journal of Forensic Sciences, 53(6), 1257–1272. DOI: [`10.1111/j.1556-4029.2008.00852.x`](https://doi.org/10.1111/j.1556-4029.2008.00852.x)
   - Kattalar yuz va bosh yumshoq to'qima chuqurliklari bo'yicha meta-tahlil (glabella 5.5 mm, nasion 6.0 mm, supraorbital 6.5 mm).
3. **Hori, H., Moretti, G., Rebora, A., & Crovato, F. (1972).** *The Thickness of Human Scalp: Normal and Bald.* Journal of Investigative Dermatology, 58(6), 396–399. DOI: [`10.1111/1523-1747.ep12540633`](https://doi.org/10.1111/1523-1747.ep12540633)
   - Bosh gumbazi teri + teri osti qatlami umumiy qalinligi kattalarda ~5–7 mm (temporal va ensa sohasida qalinroq).

---

## 5. Soch, ko'z, quloq va keyingi qadam (B-2 / B-3)

- **Ko'zlar:** MakeHuman CC0 `helper-l-eye` va `helper-r-eye` alohida `EyeLeft` / `EyeRight` tugunlari sifatida `head.glb` ga kiritildi (sklera + iris + qorachiq teksturasi bilan).
- **Quloqlar, burun, lab, ko'z qovoqlari:** MakeHuman `body` bazaviy meshining ajralmas qismi, non-rigid moslashda tashqariga chiqib turgan tabiiy relyefi saqlanadi.
- **Soch:** neyroxirurgik kraniotomiya / EVD operatsiyasida bosh terisi qisman yoki to'liq qirilgan/steril qoplangan bo'ladi; qisqa soch kartalari (hair cards) ixtiyoriy ravishda B-2/B-3 integratsiyasida qo'shilishi mumkin.
- **PhD / neyroxirurg imkoniyati:** `public/or/skin/thickness_map.json` fayli har bir neyroxirurgik orientirda (vertex, Kocher chap/o'ng, pterion chap/o'ng, glabella, inion, temporal) suyak→teri masofasi va `HEAD_FRACTIONS` bo'yicha har qatlam (teri, yog', galea, perikranium) mm qalinligini eksport qiladi.
