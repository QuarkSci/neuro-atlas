# Ho'l to'qima shaderi (AG-23): qisqa tadqiqot va model tanlovi

> Sana: 2026-12-03 · Vazifa: **AG-23** (`docs/REALISM.md` 3-bo'lim, A-5 poydevori) · Branch: `ag/AG-23`

## 1. Maqsad va cheklovlar

Jarrohlik simulyatori (`sx/main`) da suyak teshilgach ko'rinadigan to'qimalar — **po'stloq** (`cortex`), **yumshoq parda** (`pia`), **tomirlar** (`vessel`), **qattiq parda** (`dura`) va **teri** (`skin`) — hozirgi standart PBR materiallarda quruq plastik yoki loyga o'xshab qoladi. Maqsad — tibbiy video darajasidagi ho'l, tirik to'qima ko'rinishini **bitta forward render pass** ichida berish.

Texnik cheklovlar (`AI.md` 2-bo'lim, `docs/REALISM.md`):
- **`clearcoat: 0` qat'iy:** Three.js da `MeshPhysicalMaterial.clearcoat` kesish tekisliklarini (`clippingPlanes`) hurmat qilmaydi va cutaway ko'rinishini buzadi (`src/scene/materials.ts`).
- **`clippingPlanes` massivi qayta tayinlanmaydi:** shader `#include <clipping_planes_fragment>` qismiga tegmaydi; barcha modifikatsiyalar undan keyin bajariladi.
- **Kadr byudjeti:** mustaqil demoda Mac Chrome ≥ 60 FPS, to'liq sahnada ≥ 30 FPS (qo'shimcha render pass, G-buffer yoki screen-space blur bo'lmaydi).
- **UV-siz moslik:** atlas meshlarining ko'pchiligida UV koordinatalari yo'q, shuning uchun mikro-relyef obyekt fazosidagi 3D protsedural funksiya bilan hisoblanadi.

---

## 2. Usullar solishtiruvi

| Usul | Afzalligi | Kamchiligi (bizning sahna uchun) | Qaror |
|---|---|---|---|
| Dipole / BSSRDF (Jensen et al., 2001) | Fizik etalon, ko'p qatlamli tarqalish | Oflayn/juda og'ir, real vaqtda WebGL uchun yaroqsiz | Faqat nazariy asos |
| Separable Screen-Space SSS (Jimenez et al., 2015) | Sifatli teri va yumshoq to'qima | Qo'shimcha render target + 2 post-process pass; shaffof meninges (`pia`, `arachnoid`, `csf`) va `clippingPlanes` bilan ziddiyatli | Rad etildi |
| **Wrap-diffuse + view-dependent translucency** (Barre-Brisebois & Bouchard, 2011) | Bitta fragment shader, ~15 ALU, `clippingPlanes` va shaffoflik bilan 100 % mos | Haqiqiy qalinlik xaritasi yo'q (taxminiy qalinlik/terminator yorug'ligi) | **Tanlandi (SSS)** |
| **Ikkilamchi ho'l spekulyar lobe + Schlick Fresnel** (Jensen et al., 1999; Schlick, 1994) | `clearcoat` o'rnini bosadi, `clippingPlanes` ni buzmaydi; suv/likvor pardasi (`n ≈ 1.34`) va albedo qorayishini modellashtiradi | Faqat to'g'ridan-to'g'ri yorug'lik + atrof Fresnel (IBL ikkinchi lobe taxminiy) | **Tanlandi (ho'l yuza)** |
| **UV-siz 3D gradient mikro-relyef** (Mikkelsen screen-space bump) | UV talab qilmaydi, tekstura xotirasi 0 MB, barcha atlas meshlarida ishlaydi | Juda yaqin zoomda 2×2 piksel derivativ chegarasi sezilishi mumkin (past amplituda bilan bartaraf etiladi) | **Tanlandi (mikro-relyef)** |

---

## 3. Biologik to'qimalar optik parametrlari va presetlar

Biologik to'qimalarda yorug'likning yutilishi ($\mu_a$) gemoglobin (qon) va melanin bilan, sochilishi ($\mu_s'$) esa kollagen, mielin va hujayra membranalari bilan belgilanadi (Jacques, 2013; Yaroslavsky et al., 2002; Bashkatov et al., 2005). Qizil to'lqin uzunliklari ($\sim 630\text{–}700\text{ nm}$) ko'k/yashilga nisbatan ancha chuqur kiradi — shu sababli tirik to'qimaning yorug'-soya chegarasida (terminator) iliq qizg'ish-pushti SSS jilvasi paydo bo'ladi.

Suv/likvor plyonkasi ($n \approx 1.33\text{–}1.34$) ustidan tushgan yorug'likning bir qismi keskin Fresnel spekulyar sifatida qaytadi ($F_0 = ((n-1)/(n+1))^2 \approx 0.021$), qolgan qismi esa parda ichida ko'p marta qaytib ostki to'qima albedosini biroz qoraytiradi va to'yintiradi (Jensen et al., 1999).

| Preset | Asosiy rang | Roughness | Ho'llik (`wetness`) | Ho'l lobe roughness | IOR | SSS rangi / kuchi | Mikro-relyef (masshtab / kuch) | Izoh |
|---|---|---|---|---|---|---|---|---|
| `cortex` (po'stloq) | `#a8746b` | 0.34 | 0.88 | 0.055 | 1.34 | `#d4402c` / 0.42 | 0.35 mm⁻¹ / 0.045 | Kulrang modda + pial likvor plyonkasi, iliq gemoglobin SSS |
| `pia` (yumshoq parda) | `#e2d2cc` | 0.08 | 0.98 | 0.035 | 1.34 | `#e88878` / 0.28 | 0.50 mm⁻¹ / 0.015 | Yarim shaffof (`opacity: 0.24`), o'tkir Fresnel yaltirash |
| `vessel` (tomir) | `#8c1615` | 0.22 | 0.95 | 0.045 | 1.36 | `#e82a1a` / 0.48 | 0.40 mm⁻¹ / 0.025 | Arterial (standart) va `vesselKind: 'vein'` (`#2f2e66`) varianti |
| `dura` (qattiq parda) | `#c2b6a4` | 0.44 | 0.48 | 0.11 | 1.38 | `#d9ad8c` / 0.24 | 0.30 mm⁻¹ / 0.065 | Zich kollagen tolalari, marvaridsimon yarim-ho'l yuza |
| `skin` (teri) | `#c99176` | 0.48 | 0.22 | 0.16 | 1.40 | `#d95035` / 0.50 | 0.55 mm⁻¹ / 0.032 | Kuchli teri SSS (Bashkatov 2005), past yuza ho'lligi (steril maydon) |

---

## 4. PhD / neyroxirurg darajasidagi imkoniyat

`wetTissue.ts` shaderida uchta jonli fiziologik uniform qoldiriladi (shader qayta kompilyatsiya qilinmaydi):
1. **`uWetness` (`setWetTissueHydration`)** — jarrohlik maydonida to'qimaning quruq havo ostida qurishi yoki fiziologik eritma (saline) bilan yuvilganda qayta yaltirashi.
2. **`uPerfusion` (`setWetTissuePerfusion`, `[-1, +1]`)** — gemodinamik optik siljish: `-1` ishemiya / rangparlik (qon ta'minoti pasayganda), `0` normal, `+1` giperemiya / qizarish.
3. **`uTime` (`updateWetTissueTime`)** — yurak urishi chastotasiga (~65–72/daq) mos nozik ho'l plyonka miltillashi (A-6 pulsatsiya bilan bog'lash uchun tayyor).

---

## 5. Tekshirilgan manbalar (Crossref API)

Barcha DOI'lar `https://api.crossref.org/works/<doi>` orqali 2026-12-03 da tekshirilgan:

1. **Jacques, S. L. (2013).** *Optical properties of biological tissues: a review.* Physics in Medicine and Biology, 58(11), R37–R61. DOI: [`10.1088/0031-9155/58/11/r37`](https://doi.org/10.1088/0031-9155/58/11/r37)
2. **Yaroslavsky, A. N., Schulze, P. C., Yaroslavsky, I. V., Schober, R., Ulrich, F., & Schwarzmaier, H.-J. (2002).** *Optical properties of selected native and coagulated human brain tissues in vitro in the visible and near infrared spectral range.* Physics in Medicine and Biology, 47(12), 2059–2073. DOI: [`10.1088/0031-9155/47/12/305`](https://doi.org/10.1088/0031-9155/47/12/305)
3. **Bashkatov, A. N., Genina, E. A., Kochubey, V. I., & Tuchin, V. V. (2005).** *Optical properties of human skin, subcutaneous and mucous tissues in the wavelength range from 400 to 2000 nm.* Journal of Physics D: Applied Physics, 38(15), 2543–2555. DOI: [`10.1088/0022-3727/38/15/004`](https://doi.org/10.1088/0022-3727/38/15/004)
4. **Jensen, H. W., Marschner, S. R., Levoy, M., & Hanrahan, P. (2001).** *A practical model for subsurface light transport.* Proceedings of the 28th Annual Conference on Computer Graphics and Interactive Techniques (SIGGRAPH '01), 511–518. DOI: [`10.1145/383259.383319`](https://doi.org/10.1145/383259.383319)
5. **Jimenez, J., Zsolnai, K., Jarabo, A., Freude, C., Auzinger, T., Wu, X.-C., von der Pahlen, J., Wimmer, M., & Gutierrez, D. (2015).** *Separable Subsurface Scattering.* Computer Graphics Forum, 34(6), 188–197. DOI: [`10.1111/cgf.12529`](https://doi.org/10.1111/cgf.12529)
6. **Jensen, H. W., Legakis, J., & Dorsey, J. (1999).** *Rendering of Wet Materials.* Rendering Techniques '99 (Eurographics), 273–281. DOI: [`10.1007/978-3-7091-6809-7_24`](https://doi.org/10.1007/978-3-7091-6809-7_24)
7. **Schlick, C. (1994).** *An Inexpensive BRDF Model for Physically-based Rendering.* Computer Graphics Forum, 13(3), 233–246. DOI: [`10.1111/1467-8659.1330233`](https://doi.org/10.1111/1467-8659.1330233)
8. **Barré-Brisebois, C., & Bouchard, M. (2011).** *Approximating Translucency for a Fast, Cheap and Convincing Subsurface Scattering Look.* GDC 2011 presentation (real-time wrap + view-dependent translucency formulation).
