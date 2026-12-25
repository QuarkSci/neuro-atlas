# UI-PRO — shisha, tugma animatsiyasi, ranglar (yangi chat uchun, 2026-12-24)

> **Tugagan ish (2026-12-24).** Davomi: `docs/handoff/CONTINUE.md`. Pastdagi holat va prompt eski.

Foydalanuvchining uch talabi, uning so'zlari bilan. 1-vazifa ✅ va 2-vazifa ✅ (`atlas/ui-pro`, hamma brauzerda); 3-vazifa (ranglar) ✅. Tafsilot: `docs/HISTORY.md` "UI-PRO 2", "UI-PRO 3". Qoldi: foydalanuvchi ko'rigi va birlashtirishga roziligi.
Hammasi professional darajada bo'lsin, "qancha ketishidan qat'iy nazar".

1. "liquid glass o'zgarib qolgan, transparency ni oshirish kerak, oldin unday emasdi, imkon qadar haqiqiy liquid glass ga yaqin qilish kerak"
2. "hamma tugmani bosilgandagi animationni apple dagidek biri ichidan boshqasi chiqadigandek qilish kerak, videoda berilgani kabi"
3. "atlasda ranglar bir biriga juda juda yaqin, shuni ham professional darajada togirlash kerak"

## Qayerda ishlanadi

- Worktree: `/Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro`, branch `atlas/pro-or` (= `int/rl` + `atlas/pro` + xona tugmasi).
  Yangi ish uchun shu worktree'da yangi branch: `atlas/ui-pro` (`atlas/pro-or` dan).
- `atlas/pro` va `atlas/pro-or` **birlashtirilmagan va push qilinmagan**, faqat shu kompyuterda. `int/rl` va `sx/main` eski holatda.
- Server: `node node_modules/.bin/vite --config scripts/vite-worktree.config.mjs --port 3025 --strictPort` (worktree ildizidan, fonda).
  `node_modules` `neuro-atlas-sx` ga symlink, shuning uchun oddiy `npm run dev` fayl ruxsatida to'xtaydi. Oldin 3025 bo'shligini tekshiring.
  Eski ko'rinish (solishtirish uchun): `neuro-atlas-sx` papkasida `node node_modules/.bin/vite --port 3021 --strictPort` (`int/rl`).
- Untracked, commit qilinmaydi: `data/raw`, `pipeline/.venv` (symlink), `scripts/_ap_vite.config.mjs` (vaqtinchalik; eski server to'xtagach o'chiriladi).
  `git add -A` ishlatilmaydi.
- Namuna rasmlar repoda emas (repo ochiq, ichida Apple TV kadri bor): `/Users/apple/Documents/Loyihalar/neuro-atlas-ref/`
  - `6-apple-control-center.jpg`: Apple boshqaruv markazi; `7-ranglar-kesim.jpg`: ranglar yaqinligi (ikkalasi shu talabga ilova)
  - `1.jpg`–`5.jpg`: avvalgi talabning rasmlari; `oldin-shisha-3021-vs-3025.png` (chap eski, o'ng yangi), `oldin-ranglar-real-vs-atlas.png`

**Video bor** (2026-12-24): `neuro-atlas-ref/ScreenRecording_12-24-2026 10-46-32_1.mp4` (2360×1640, 13.65 s). Undan o'lchangan: bosilgan guruh yorishadi →
tugmadan tomchi ajralib, dumaloq shaklga shishadi → burchagi yumaloq to'rtburchak, biroz oshib ketib ~0.3–0.4 s da tinchiydi; mazmun avval xira, keyin aniq.
Yopilishda mazmun so'nadi, panel tomchiga kichrayib ~0.25–0.3 s da tugmaga qo'shiladi, belgilar qaytadi. Menyu ochiq paytda tugma guruhi ko'rinmaydi.

*(Eski yozuv, video kelishidan oldin:)* Xabarda faqat ikkita rasm keldi. 15-noyabr yozuvi (`Screen Recording 2026-11-15 at 18.54.53.mov`) ham diskda topilmadi; LG-3 da ham
shu sabab kadrlar bilan solishtirilmagan. Foydalanuvchidan videoni `neuro-atlas-ref/` ga qo'yishni so'rang. Kelsa, kadrlarga bo'ling:
`ffmpeg -i video.mov -vf fps=30,scale=900:-1 kadr-%04d.png` va animatsiya bosqichlarini (vaqt, shakl, overshoot) undan o'lchang.

## 1. Shisha

**Foydalanuvchi Safari'da ishlaydi** (3025 ga ulangan jarayon bo'yicha aniqlandi). `backdrop-filter: url()` u yerda hech narsa chizmaydi, shuning uchun Chromium'dagi
sinish unga ko'rinmaydi. Har tekshiruv WebKit'da ham qilinsin. **Yechildi:** linza `src/scene/glassPass.ts` da, sahnaning o'zida chiziladi; `liquidGlass.ts` olib tashlandi. Quyidagi "Texnik cheklovlar" eski.

**Ochiq (shishaga aloqasiz):** `audit-pick` GPU bilan (`NA_GPU=1`) 55 ta farq beradi, dasturiy rejimda 0; `atlas/pro-or` da ham aynan shunday. Taxmin: GPU'da to'qima
hajmi 6 s ichida yuklanadi va kesimda nom hajmdan olinadi, audit esa meshlar bilan solishtiradi. Ayrimlari shubhali (yuqori peshona pushtasi → "chap chakka oq moddasi").
Skript farq bo'lsa ham 0 kod bilan chiqadi, ya'ni `or-verify.sh` buni sezmaydi.

**Nega o'zgargan (aniqlangan):**
- Pastki panel: `7f0ec31` commiti `.strip-wrap > .tool-strip.glass` ga 52 % zich fon qo'ygan (`src/index.css` ~1662). Avval tana 8 % (qora) / 26 % (yorug') edi.
  Bu yagona yangi regressiya; tab bar va yuqori o'ng guruh tokenlari 2026-11-15 dan beri o'zgarmagan.
- Zich panellar (eski qarorlar, fon foizi): `.menu` 74/64 (~1093-qator ~902-qatordagi 50/38 ni bosib ketadi), `.inspector` 76/68, `.sidebar` 44/32,
  `.lesson-panel` 84/80, `.ai-panel` 93/88. Ularda `.lens` yo'q, ya'ni chetda sinish ham yo'q.
- Qora rejimda `--lg-through: brightness(0.74)` orqadagini xiralashtiradi.

**Texnik cheklovlar:**
- Sinish faqat Chromium'da (`backdrop-filter: url()`); Safari/Firefox'da xira shisha. Foydalanuvchi qaysi brauzerda ko'rayotganini so'rang.
- `liquidGlass.ts` siljish xaritasi 1x o'lchamda, 8 bitli: retina ekranda chet zinapoyali bo'lishi mumkin (tekshirilmagan taxmin).
- Har yangi o'lchamga yangi xarita va filtr quriladi. O'lcham animatsiya qilinsa har kadrda qayta quriladi: 2-vazifa bilan birga hal qilinsin.
- Shisha ichida shisha qo'yilmaydi (tasvir ikkilanadi); menyu shisha guruhning qo'shnisi.
- Muqobil yo'l: sahna baribir WebGL, shuning uchun sinishni sahna teksturasidan shaderda chizish mumkin (hamma brauzerda ishlaydi, lekin ostidagi HTML
  ko'rinmaydi). Tanlashdan oldin kichik prototip va kadr vaqti o'lchovi.
- Operatsiya xonasidagi zich panellar (`html.or-on`) ataylab shunday; o'zgartirilsa OR testlari qayta o'tadi.

**Tayyor mezoni:** pastki panel, tab bar, yuqori guruh, menyu, yon panel va Inspector bitta material bo'lib ko'rinadi; orqadagi tomir va miya aniq
seziladi, chet bukadi; matn kontrasti ≥ 4.5:1 (eng yomon fon: qizil tomir ustida, ikkala rejim); kadr vaqti oldingisidan sezilarli oshmaydi.
"Oldin/keyin" rasm foydalanuvchiga ko'rsatiladi. U LG-1 ni ko'rib "o'ylaganimdek emas" degan, shuning uchun avval bitta panelda namuna ko'rsating.

## 2. Tugma animatsiyasi: biri ichidan boshqasi chiqadi

**Hozir:** menyu tugma yonida alohida paydo bo'ladi (`@keyframes menu-in`: scale 0.7 + blur), yon panellar chetdan siljiydi (`panel-in`). Tugma shakli bilan
ochilgan panel orasida bog'liqlik yo'q, yopilish animatsiyasi yo'q (element darhol olib tashlanadi).

**Kerak:** bosilgan tugmaning o'z shakli cho'zilib panelga aylanadi: joyi, o'lchami, radiusi uzluksiz o'zgaradi; ikonka eriydi, tarkib paydo bo'ladi;
yopilganda aynan o'sha tugmaga qaytib yig'iladi. Bitta umumiy mexanizm (hook/komponent) bo'lsin, har joyga alohida animatsiya emas.

| Manba tugma | Ochiladigan narsa | Fayl |
|---|---|---|
| ko'rinish (kub), boshqa (…) | `.menu` | `src/ui/Header.tsx` `ViewGroup` |
| kesim | `.planes-panel` | `Header.tsx` → `ViewControls.tsx` |
| AI | `.ai-panel` | `Header.tsx` → `AIPanel.tsx` (ilova menyusi ham) |
| yon panel, qidiruv | `.sidebar`, `.search-panel` | `Header.tsx` `TabBar` → `Sidebar.tsx`, `SearchPanel.tsx` |
| logo | `.about-panel` | `Header.tsx` `Identity` → `About.tsx` |
| qobiqlar ro'yxati | `.shell-menu` | `BottomBar.tsx` |
| operatsiya xonasi | `.or-panel` | `Header.tsx` `OrButton` → `src/or/ORPanel.tsx` |
| Tarqatish ↔ Chuqurlik, tablar | bitta tasma ichida almashish | `BottomBar.tsx`, `useLens.ts` |

Oddiy tugmalarda (ochiladigan narsasi yo'q) bosilish fizikasi: hozirgi `scale 0.86` + prujina, videoga qarab moslanadi. Prujina egri chiziqlari:
`scripts/gen-spring.mjs`. Animatsiya kutubxonasi yo'q; kerak bo'lsa avval WAAPI / View Transitions / FLIP ko'rib chiqilsin.

**Tayyor mezoni:** jadvaldagi hammasi; yarmida qayta bosilsa sakramay orqaga qaytadi; Escape, tashqariga bosish, fokus tugmaga qaytishi ishlaydi;
`prefers-reduced-motion`da oddiy eritish; telefonda ham; foydalanuvchining Chrome'ida 60 kadr/s. Kadrlar WAAPI `currentTime` bilan olinadi
(headless real vaqtda kadr tashlaydi).

## 3. Ranglar

**O'lchov** (`eski holat; hozir `pipeline/.venv/bin/python scripts/audit-palette.py``, CIEDE2000, 13 tizim = 78 juft; 10 dan kichik bo'lsa ko'z zo'rg'a ajratadi):

| Rejim | farqi < 10 | farqi < 20 | Eng yaqinlari |
|---|---|---|---|
| Real (standart) | 15 juft | 38 juft | miya ustuni–oq modda 2.3, bazal yadrolar–miyacha 3.0, oraliq miya–miyacha 3.6, oxirgi miya–miyacha 3.7 |
| Atlas | 1 juft | 17 juft | oq modda–bosh suyagi 2.5, oxirgi miya–oraliq miya 10.8, bazal yadrolar–pardalar 11.3 |

Bu asos ranglar; yorug'lik va ton ularni yana yaqinlashtiradi, shuning uchun ekrandagi piksel ham o'lchansin.

**Sabablar:**
- Bir tizim ichidagi qo'shni tuzilmalar deyarli bir xil: `createPartMaterial` da siljish Atlas'da rang ±8/300, yorqinlik ±3/60; Real'da ±8/900 va ±3/160.
- Kesim yuzasida Real rejim oq modda va po'stloqni doimiy rangda chizadi (`tissueCap.ts` fragment shader); Atlas'da ham rang 72 % gacha aralashadi.
- Ranglar ikki joyda va har xil: ro'yxat nuqtalari `src/data/index.ts` `SYSTEMS` (masalan oxirgi miya `#e0b7a8`), model `src/scene/materials.ts` `ATLAS` (`#cfa08f`).
  Bitta manbaga keltirilsin. `SHELL_COLOR` ham shu yerdan.
- `7-ranglar-kesim.jpg` dagi tekis, oqargan kesim 3025 dagi yangi kesimga o'xshamaydi. Ehtimol eski kod (3021) yoki hajm yuklanmagan holat;
  **tasdiqlanmagan**, foydalanuvchidan manzilni so'rang va `Tissue volume unavailable` xabarini tekshiring.

**Yo'nalish (tavsiya):** Atlas — darslikdagidek aniq farqli, uyg'un palitra: tizim rangi + qo'shni tuzilmalar graf bo'yicha turli tus olsin (tasodifiy `seed`
emas); Real — tabiiy to'qima, lekin kulrang/oq modda, yadrolar, miya ustuni va miyacha aniq ajralsin. Arteriya qizil, vena ko'k qoladi.
Palitra kodga kirishdan oldin foydalanuvchiga ikkala rejimda rasm qilib ko'rsatiladi.
PhD darajasi (loyiha qoidasi): rang asosi tanlovi, masalan tizim | bo'lak | qon ta'minoti havzasi, va rang ajratolmaydiganlar uchun xavfsiz palitra.

**Tayyor mezoni:** Atlas'da tizimlar jufti ≥ 20, bir-biriga tegib turgan tuzilmalar ≥ 10 (chegaralar taklif, foydalanuvchi ko'rib tasdiqlaydi);
deuteranopiya/protanopiya simulyatsiyasida ham tekshirilgan; yorug' va qora rejim, 3D yuza va uch kesim; ro'yxat rangi modelnikiga teng;
tanlash ko'ki va egatlar hamma rang ustida ko'rinadi. Parcellation qatlamlari, dars va o'choq ranglari buzilmaydi.

## Tekshiruv (har vazifadan keyin)
- `npx tsc -p tsconfig.app.json --noEmit`, `npm run build && rm -rf dist`; `audit-pick`, `audit-lesions`, `audit-sections --min 0.15`
  (oxirgisida 22 plastinkadan 7 tasi oldindan ustma-ustlik ko'rsatadi, `master` da ham plastinkalar shu).
- `src/scene/` yoki `.glass` o'zgarsa: `NA_URL=http://localhost:3025/ scripts/or-verify.sh <papka>` to'liq (oxirgi holat: 27 skript, 0 xato).
  Brauzer testlari navbat bilan, test paytida `src/` tahrirlanmaydi; tsc, build, python o'lchovlari parallel.
- Rasm: `node scripts/shot.mjs out.png --theme light|dark --lang uz --setup "..."`; `scripts/shot-glass.mjs`.
  `toggleSystem('skull')` va `('meninges')` ularni yoqadi: standartda o'chiq.

## Ochiq qarorlar (foydalanuvchiniki)
- `atlas/ui-pro` (ichida `atlas/pro-or`) `int/rl` ga birlashtirilgan (`88644d7`, lokal, push qilinmagan). `sx/main`, `master` va push: rozilik **berilmagan**.
- "Tarqatish" joyida qoladi (foydalanuvchi qarori); jarrohlik yo'lagi pastki panelda uchinchi bo'lim: `atlas/corridor`, `docs/HISTORY.md` "YO'LAK". Birlashtirish so'raladi.
- Qolgan kamchiliklar: 7 tuzilmaning chap/o'ng jufti mos emas (qattiq parda 29 %, sababi noma'lum); miyacha varaqlari sxematik;
  kalkarin egat sayoz (manba shunday); tezlik foydalanuvchining oddiy Chrome'ida sinalmagan.

## Qoidalar
`docs/handoff/NEW-CHAT.md` "Qoidalar va vositalar" va `CLAUDE.md` "Qat'iy qoidalar". Qo'shimcha: `sx/main` ga faqat rozilik bilan; `public/brand/` va
`scripts/_x_tmp.mjs` (`master` papkasi) ga tegilmaydi; `git push --force`, `rm -rf data/raw/*`, `rm -rf public/meshes/*` yo'q; umumiy `public/meshes` da mavjud
fayl ustidan yozilmaydi; javoblar oddiy o'zbekcha, kod izohlari inglizcha, commit xabari o'zbekcha (nima va NEGA).

## Boshlash prompti

```text
Neuro Atlas: shisha, tugma animatsiyasi va ranglar. Shu hujjatni to'liq o'qing:
/Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/UI-PRO.md
Undagi worktree'da ishlang, atlas/pro-or dan atlas/ui-pro branchini oching. Namunalar: /Users/apple/Documents/Loyihalar/neuro-atlas-ref/
(rasmlarni ko'ring; video bo'lsa kadrlarga bo'lib o'rganing, bo'lmasa mendan so'rang).
Tartib: (1) Liquid Glass: shaffofligini qaytaring va haqiqiy Apple shishasiga imkon qadar yaqinlashtiring. (2) Hamma tugma: ochiladigan narsa
tugmaning o'z ichidan chiqsin va yopilganda unga qaytsin, videodagidek. (3) Atlas ranglari: tuzilmalar bir-biridan aniq ajralsin, 3D da ham kesimda ham.
Har vazifada avval kichik namunani rasm bilan ko'rsating, ma'qullasam to'liq qiling, tekshiring va commit qiling. Hammasi professional darajada
bo'lsin, qancha vaqt ketishidan qat'iy nazar; hisob-kitobni aniq bo'lguncha qayta tekshiring. Javoblar oddiy o'zbekcha.
master, int/rl va sx/main ga birlashtirish va GitHub'ga yuborish faqat mening rozligim bilan.
```
