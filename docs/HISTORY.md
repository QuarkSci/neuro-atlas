# Quark Neuro (avvalgi Neuro Atlas) — to'liq tarix arxivi (2026-11-14 gacha CLAUDE.md)

> Bu fayl avtomatik yuklanmaydi. Qisqa qo'llanma — ildizdagi `CLAUDE.md`.
> Bu yerdagi "keyingi vazifa" bandlari eskirgan bo'lishi mumkin — CLAUDE.md ustun.

> Yangi chatda ishni davom ettirish uchun shu faylni va `PLAN.md`ni o'qing.
> Foydalanuvchi (MuhammadYusuf) o'zbek tilida yozadi, javoblar o'zbek tilida.
> Kod izohlari ingliz tilida.
>
> Oxirgi yangilanish: 2026-10-23 (yangi chatga topshirish; oxirgi ish 2026-10-09:
> kesimda pick tuzatishi, O'rganish tabi, Darslar, BG-1).

## 0. YANGI SESSIYADA BIRINCHI QADAMLAR (shu tartibda)

1. Shu faylni to'liq o'qing; `PLAN.md` 3-bo'lim (bosqichlar jadvali) va
   4-bo'lim (xavflar) — qisqa.
2. Holatni tekshiring: `git status` toza, `git log --oneline | head -3`
   oxirgi commit — "Hujjatlar: keyingi sessiyaga topshirish …" (2026-11-16) yoki
   undan keyingisi; **vazifa CLAUDE.md boshidagi "KEYINGI SESSIYA" bo'limida**; `git rev-parse HEAD origin/master` bir
   xil bo'lishi kerak.
3. Meshlar diskda bor — gitignore'da, QAYTA HOSIL QILISH SHART EMAS:
   `public/meshes/` 196 MB (9 papka: gross 42, glasser 34, julich 29,
   destrieux/brodmann/desikan/jhu, bstem 4.7, suit 4.4 MB),
   `data/raw/` 154 MB (bp3d, julich, neuroparc, brainstem, suit) + `data/raw/bigbrain/` 9.2 GB
   (Real kesimlar uchun; kesimlar allaqachon `public/sections/real/`da, hajm faqat qayta kesishga kerak).
   `pipeline/.venv` 2026-11-16 da qayta yaratilgan (numpy, nibabel, scipy, pillow).
   Yangi kompyuterda: `pipeline/README.md` — to'liq retsept, barcha
   yuklab olish URL'lari 2026-09-22 da sinovdan o'tkazilgan (neuroparc
   fayllari baytma-bayt mos chiqdi).
4. Dev server: `npm run dev` → http://localhost:3019 (**3019**, Falcon 3017
   band). Tekshirish: `curl -s -o /dev/null -w "%{http_code}" localhost:3019`
   — `000` bo'lsa server to'xtagan (foydalanuvchi yopgan bo'lishi mumkin):
   Bash `run_in_background` bilan `npm run dev` ni qayta ishga tushiring
   (`timeout: 7200000` — fon vazifasi maksimal 2 soat yashaydi, keyin
   avtomatik o'chadi; kerak bo'lsa yana ishga tushiring). `preview_start` vositasi ishlamasa (Falcon konfiguratsiyasini
   o'qib qolgan bo'lsa) — `npm run dev`ni fonda Bash bilan ishga tushirib
   `navigate` qiling.
5. Tekshiruv uchun ikki yo'l: brauzer pane (foydalanuvchi bir vaqtda
   pane'da ishlayotgan bo'lsa state o'zgarib turadi — bunda ishlatmang) yoki
   headless: `node scripts/shot.mjs out.png --lang uz --setup "JS" --wait
   3000` (`__atlas.getState()`, `__scene` global). Qatlam yuklanishi
   kerak bo'lsa `--wait 12000`+. Tayyor smoke-test (miya ustuni + miyacha
   qatlamlari yuklanadi, 449 mesh ko'rinadi):
   ```bash
   node scripts/shot.mjs /tmp/smoke.png --lang uz --wait 13000 --setup "const a=__atlas.getState(); a.showOnly(['brainstem','cerebellum','diencephalon']); a.setLayers(['gross','bstem','suit']); a.setView('lateral')"
   ```
   Kesim atlasi smoke-testi (O'rganish rejimi + bitta sxema; `openSection`
   id'lari `src/data/sections/*.ts` dagi `id:`):
   ```bash
   node scripts/shot.mjs /tmp/sec.png --lang uz --w 1400 --h 860 --setup "const a=__atlas.getState(); a.setMode('learn'); a.openSection('midbrain-superior-colliculus')" --wait 1500
   ```
   Sxema ichidagi tugmalarni bosish (React delegatsiyasi ishlaydi):
   `document.querySelector('.sv-item[data-id="ml"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`
   (`.sv-views button` [0]=Sxema [1]=Mielin [2]=Nissl [3]=Atlas (MNI);
   `.sv-tools button` [0]=Raqamlar [1]=Nomlar [2]=Viktorina — Atlas
   ko'rinishida faqat [0]=Nomlar; `.sv-tabs button` [1]=Daraja haqida).
   BARCHA 17 kesimni bitta brauzer sessiyasida suratga olish (~1 daqiqa;
   `--full` butun oyna, `--setup` har kesimdan keyin bajariladi; atlas uchun
   `--wait 7000`):
   ```bash
   node scripts/shot-sections.mjs /tmp/sec --only medulla-olive,pons-trigeminal --setup "[...document.querySelectorAll('.sv-views button')][3].click()" --wait 7000
   ```
   Darslar (O'rganish tabida): barcha qadamlarni bitta sessiyada suratga olish
   (21 qadam ≈ 3.5 daqiqa; headless'da fade sekin — `--wait 8000`):
   ```bash
   node scripts/shot-lessons.mjs /tmp/les --only ventricles:0,limbic:3 --wait 8000
   ```
   Store'dan: `a.setTopic('limbic'); __atlas.getState().setLesson('limbic'); __atlas.getState().setLessonStep(3)`
   (`setTopic`/`setLesson` o'zi `learn` rejimiga o'tkazadi);
   viktorina javobi: `__atlas.getState().setLessonPick('g-third-ventricle')`.
   Kesim (clip) yoqilganda hover/bosish to'g'ri tuzilmani nomlashi
   (`diff: 0` bo'lishi kerak): `node scripts/audit-pick.mjs`.
   Sxemalarda ustma-ust tushgan juftlar (kichigining necha foizi yopilgan):
   `node scripts/audit-sections.mjs --min 0.15`. 2026-10-03 da qolganlari
   ATAYLAB: konteyner (cg/pag ichidagi yadrolar), tutam ichidagi yadro
   (fg×ng, fc×nc), icp×vn 18%, crus×snr 13%.
   Kesim ma'lumotlari butunligi (har item / ground lug'atda bor, `part` haqiqiy konsept):
   ```bash
   python3 - <<'EOF'
   import re, json
   src=''.join(open(f'src/data/sections/structures-{n}.ts').read() for n in ['brainstem','forebrain','basal','ground'])
   keys=set(re.findall(r"^\s+'?([\w-]+)'?: S\(", src, re.M)); used=set()
   for f in ['medulla','pons','midbrain','diencephalon','basal','cerebellum']:
       t=open(f'src/data/sections/{f}.ts').read()
       ids=re.findall(r"\{ id: '([\w-]+)'", t)+re.findall(r"ground: '([\w-]+)'", t)+[x for g in re.findall(r"ground: \[([^\]]*)\]", t) for x in re.findall(r"'([\w-]+)'", g)]
       used|=set(ids)
       print(f, 'missing', [i for i in ids if i not in keys])
   print('unused', sorted(keys-used))
   c={p['concept'] for p in json.load(open('src/data/parts.json'))['parts']}
   print('bad part links', [x for x in re.findall(r",\s*'([a-z0-9-]+)'\)\s*,\s*\n", src) if x not in c])
   EOF
   ```
   Kontent ma'lumotlari butunligi (unmatched bo'sh, har yozuvda sources va uz matn):
   ```bash
   python3 -c "
   import json,glob
   c={p['concept'] for p in json.load(open('src/data/parts.json'))['parts']}
   k={}
   for f in glob.glob('src/data/content/*.json'):
       for a,b in json.load(open(f)).items():
           k[a]=f; assert b.get('sources'), (f,a); assert 'uz' in b['description'], (f,a)
   print('yozuv',len(k),'unmatched',[x for x in k if x not in c])"
   ```
6. Har commit oldidan: `npx tsc -p tsconfig.app.json --noEmit && npm run
   build && rm -rf dist`. Commit xabari o'zbekcha, batafsil (nima va NEGA),
   `Co-Authored-By:` qatori bilan (tizim eslatmasidagi joriy model nomi;
   2026-10-02 da `Claude Opus 5.5 <noreply@anthropic.com>`). Push
   `origin master`. Uzun xabarni `-F fayl` bilan bering (ichida `"`
   bo'lsa `-m` buziladi — bir marta shunday xato bo'lgan).
7. Har bosqich oxirida shu faylning 3-bo'limi va `PLAN.md` jadvalini
   yangilang.

**KEYINGI VAZIFA — FOYDALANUVCHI HALI TANLAMAGAN (2026-10-09 oxirgi savol).**
Avval so'rang, ikki variant taklif qilingan edi:
1. **Mavzu viktorinasi** — kesim viktorinasi (sxemada nomsiz tuzilmani
   bosish, `SectionViewer` quiz) va dars viktorinasi (3D'da bosish,
   `LessonPanel`) hozir ALOHIDA; ularni mavzu bo'yicha bitta aralash
   viktorinaga birlashtirish (O'rganish tabini taklif qilganda va'da
   qilingan, lekin hali qilinmagan — foydalanuvchiga ochiq aytilgan).
2. **BG-2** — bazal yadrolar yo'llari sxemasi (quyida), `basal-ganglia`
   mavzusining 3D darsi/paneli sifatida.
Foydalanuvchi o'zi boshqa narsa yozsa — o'shani boshlang.

**Yordamchi vositalar (repoda, 2026-10-23):** `pipeline/tools/slice_svg.py`
(meshlarni koronal/aksial tekislikda kesib mm to'rli SVG — yangi masshtabli
kesim sxemasi chizishdan oldin), `pipeline/tools/landmarks.py` (mesh
ekstremal nuqtalari va y-bo'laklar markazi — dars yorliqlari/oqim yo'li
uchun MNI nuqtalar). Ikkalasi `pipeline/.venv/bin/python` bilan, repo
ildizidan. Ilgari scratchpad'da edi va o'chib ketgan — endi repoda.

**O'rganish tabi (2026-10-09, foydalanuvchi bilan kelishilgan):** Kesimlar va
Darslar alohida tab EDI — bitta mavzu ikki joyga bo'linib ketardi. Endi
bitta `mode: 'learn'`, mazmun `src/data/topics.ts` MAVZULAR bo'yicha
(har mavzu = `lessons[]` + `sections[]`; bitta plastinka bir nechta
mavzuda bo'lishi mumkin). YANGI DARS YOKI KESIM QO'SHGANDA uni tegishli
mavzu(lar)ga ham yozing, aks holda O'rganish tabida ko'rinmaydi (kesim
oynasining "barcha kesimlar" qatorida baribir chiqadi). BG-2/BG-3 kabi
yangi funksiyalar YANGI TAB OCHMAYDI — o'z mavzusiga (masalan
`basal-ganglia`) kiradi.

**Darslar (2026-10-09, foydalanuvchi talabi):** "qorinchalar, qadoqsimon tana,
gippokamp, fornix — o'zim ham o'qib tushunmadim; talabalar uchun esdan
chiqmaydigan qilib ko'rsatib, tushuntiradigan qism". ✅ 3 dars tayyor
(3-bo'lim). Yangi dars qo'shish: `src/data/lessons/<id>.ts` (`Lesson` tipi)
→ `index.ts` `LESSONS`. Har qadam: `show` (konsept + `side` + o'quv rangi),
`context` (`@tizim` yoki konsept — xira fon), `labels` (MNI nuqta —
meshdan o'lchang: `pipeline/tools/landmarks.py <part-id> --slabs` — ekstremal
nuqtalar/y-bo'laklar markazi), `view` (MNI yo'nalish, kameradan nishonga
emas — nishondan kameraga), `flow` (MNI yo'l yoki `via` konsept
markazlari), `memo` (o'xshatish/mnemonika), `deep` (klinika/PhD), oxirida
`quiz`. Taklif etilgan keyingi darslar: bazal yadrolar halqasi (BG-2 bilan
birlashtirish mumkin), talamus yadrolari, Willis halqasi, bosh nervlari
chiqish joylari, miyacha oyoqchalari, ko'rish yo'li.

**Joriy vazifa (2026-10-09 dan): BAZAL YADROLAR MODULI, 4 bosqich.**
Foydalanuvchi talabi: bazal yadrolar "bakalavrdan PhD gacha oltin standart"
bo'lsin (Ninja Nerd 40 daqiqada tushuntirgan mavzu — undan chuqurroq).
Bosqichlar (har biri alohida commit, brauzerda tekshirib):
- ✅ **BG-1** kesimlar — `basal-ganglia` tizimi + B1–B5 (3-bo'limga qarang).
- ⬜ **BG-2** yo'llar sxemasi — direct / indirect / hyperdirect /
  nigrostriatal; har bog'lanish: mediator (GABA/Glu/DA), qo'zg'atuvchi/
  tormozlovchi, D1/D2, ko-transmitterlar (P modda/dinorfin vs enkefalin);
  signal oqimi animatsiyasi. Yangi ko'rinish — `basal-ganglia` mavzusi ichida (alohida tab EMAS;
  'map' turidagi sxema yoki panel) — tugunlar 3D konseptlarga bog'lansin.
- ⬜ **BG-3** kasallik simulyatori — Parkinson / Huntington / gemiballizm /
  distoniya (+ DBS yoqish): har yadro faollik ustuni (Gs), Albin–DeLong
  1989 tezlik modeli; PhD: beta tebranish, modelning cheklovlari (Cui
  2013 ko-aktivatsiya, Mallet arkipallidal).
- ⬜ **BG-4** Alexander 1986 5 halqa (motor, okulomotor, DLPFC, OFC,
  limbik) + DBS nishonlari (STN/GPi/Vim, AC–PC va MNI) + 3D'da zanjirni
  yoritish (tugun bosilsa 3D'da yadro va sheriklari).
Undan keyin A / C / D (quyida).
**Doimiy talab (2026-10-03):** har yangi funksiya bilan birga PhD /
neyroxirurg darajasidagi imkoniyat ham qo'shilsin (foydalanuvchi talaba,
ularni o'zi bilmaydi — taklif qilib, nima uchunligini qisqa tushuntiring).
Misollar: MNI koordinata, mm shkala, kesim yuzasi mm², manba atlas,
bo'yoq turlari, tekislik tenglamasi.

**D) Kesim atlasini kengaytirish (4b davomi, ixtiyoriy).** Qanday qo'shiladi:
yangi obyekt `src/data/sections/<soha>.ts` massiviga (`Section` tipi,
`types.ts`); tuzilma yo'q bo'lsa avval `structures-*.ts` ga `S(...)` yozuv
(kategoriya, en/uz/lotin nom, info en/uz, zararlanish en/uz, 3D konsept);
`plane` — miya ustuni uchun `brainstemPlane(z)`, diensefalon uchun koronal;
`contour` — gross mesh id regex (3D chiziq); `pin` — belgi joyi
(`side/off/dy`); `loc` — lokator chizig'i. Har yangi kesimni headless
screenshot bilan ko'ring, ustma-ust raqamlarni `at` bilan tuzating.
Taklif etilgan yangi darajalar: obex/area postrema, pontomezensefal
chegara, bazal yadrolar koronal (oldingi komissura, kaudat boshi, GPi),
gippokamp/amigdala koronal, ichki kapsula aksial; sxemani 3D kesim yuzasi
bilan "yonma-yon" ko'rsatish rejimi. Yangi kesimda `ground` (fon to'qima
id, `structures-ground.ts`) va `regions[].id` bering — sxemada nomsiz joy
qolmasin; `scripts/audit-sections.mjs` bilan ustma-ust tushishni tekshiring.

**A) 5-bosqich davomi — kontent (eng ko'p qolgan ish).**
Format: `src/data/content/<fayl>.json`, kalit = konsept id, qiymat =
`{la?, uz?, description{en,uz}, role?{en,uz}, clinical?{en,uz}, sources[]}`.
Yangi faylni `src/data/content/index.ts` `FILES` massiviga qo'shing.
`uz` — tuzilma NOMI (tomonsiz); ilova `Chap/O'ng` prefiksini o'zi qo'shadi
(`sidedName()`, `src/data/index.ts`; rim raqamlari/qisqartmalar katta
harfda qoladi). Ustuvorlik tartibi:
1. ✅ `uz` nomlar — barcha 487 yozuvda bor (2026-09-24).
2. ✅ Julich alohida hududlari — 206 konsept, `julich-areas.json`
   (2026-09-24). Manba generatori scratchpad'da edi; yangi fayllar uchun
   xuddi shu uslub: bir qatorda bitta yozuv, kalit tartibi
   `uz, description, role?, clinical?, sources`.
3. QOLGAN: Glasser 179 (`gl-<slug>`), Destrieux 74 (`ds-<slug>`),
   Desikan 35 (`dk-<slug>`), JHU 27 (`wm-<slug>`).
Manba URL'larini yozgach tekshiring: DOI — Crossref API
(`https://api.crossref.org/works/<doi>`, doi.org nashriyotga 403 beradi),
Wikipedia — HTTP 200 (2026-09-24 da ikki sahifa 404 chiqdi va almashtirildi).
Id ro'yxatini olish:
```bash
python3 -c "import json;d=json.load(open('src/data/parts.json'));print(sorted({p['concept'] for p in d['parts'] if p['layer']=='julich' and not p.get('group')}))"
```
Har yozuvda `sources` SHART. Tugatgach 0-bo'lim 5-bandidagi butunlik
skriptini ishlating (`unmatched` bo'sh bo'lishi kerak).

**B) ✅ 4-bosqich — kesim (3 tekislik) TUGADI (2026-09-25); 4b — ko'ndalang
kesim atlasi (17 sxema) TUGADI (2026-10-02).** Mumkin bo'lgan davomi:
ko'prik/uzunchoq miya uchun qo'shimcha darajalar (obex, pontomezensefal),
bazal yadrolar koronal kesimlari (oldingi komissura, kaudat boshi),
gippokamp/amigdala kesimlari; har sxemaga 3D kesim yuzasi bilan
"yonma-yon" taqqoslash.

**C) 6-bosqich — deploy.** Meshlar 196 MB, `public/meshes` gitignore'da.
GitHub Pages limiti 1 GB — sig'adi, lekin variantlar: Draco siqish
(`gltf-transform optimize --compress draco`) + GitHub Release asset, yoki
alohida `neuro-atlas-data` repo + `MESHES_URL` env. `deploy.yml` Falcon'dan
ko'chirilgan, `VITE_BASE` ishlaydi.

## 1. Loyiha nima

Neyroxirurg/neyroanatomlar uchun ochiq, bepul, ta'limiy 3D neyroanatomiya
atlasi — 1700+ qism (gross anatomiya + Brodmann + bir nechta po'stloq
parcellation qatlamlari + traktlar + tomirlar + bosh nervlar).
**Falcon Atlas** (`../falcon-atlas`, https://github.com/QuarkSci/falcon-atlas)
ning davomi: o'sha dizayn (Liquid Glass), o'sha arxitektura (Three.js
custom scene klassi + zustand + shadcn), lekin geometriya procedural emas —
haqiqiy atlas meshlari (`PLAN.md` 1-2 bo'limlar).

Tamoyil: **"perfektlik vaqtdan ustun"**. Hech narsa brauzerda screenshot
bilan tekshirilmasdan "tayyor" deyilmaydi.

- GitHub: https://github.com/QuarkSci/neuro-atlas (akkaunt **QuarkSci**,
  git sozlamasidagi `MuhammadYusuf-scientist` bilan adashtirmang)
- Sayt: https://quarksci.github.io/neuro-atlas/ (deploy 6-bosqichda)

## 2. Qat'iy qoidalar

- Litsenziya: faqat ochiq/bepul/ta'limiy manbalar. **CC BY-ND — TAQIQ**
  (mesh hosil qilish derivativ). NC — mumkin. Har bir qism `source`
  maydonida manba + litsenziyani olib yuradi.
- Falcon'dagi barcha texnik saboqlar shu yerda ham amal qiladi
  (`../falcon-atlas/CLAUDE.md` 5, 11, 12-bo'limlar): `clearcoat: 0`,
  DOM-asosli kamera insets, `warmUp()`, wheel listener ota elementda,
  `.bottom-dock` nomi, fluid `--u` shkala, faqat qora rejim.
- Dizayn farqlari Falcon'dan: Inspector `.glass` foni to'qroq (matn
  o'qilishi uchun), pastki burchakda `by MuhammadYusuf · with Claude`.
- Har commit'dan oldin: `npx tsc -p tsconfig.app.json --noEmit`,
  `npm run build`, `rm -rf dist`. Commit xabarlari o'zbek tilida, batafsil.
- `data/raw/` va `public/meshes/` hech qachon commit qilinmaydi.

## 3. Hozirgi holat

- ✅ 0-bosqich: manbalar auditi (`PLAN.md` 1-bo'lim).
- ✅ 1-bosqich: pipeline sinovi (2026-09-19) — brauzerda tasdiqlangan:
  - `pipeline/fetch_bp3d.py` — BodyParts3D 4.3 OBJ'larni GitHub LFS
    mirror'dan (olivercase/body_parts_3d_api) yuklaydi; fayl nomidagi FMA id
    ishonchli, MANIFEST.csv'dagi `fma_id` esa yo'q (ota-konsept).
  - `pipeline/bp3d_to_glb.py` — OBJ → GLB. BodyParts3D freymi: mm, +X chap,
    +Y orqa, +Z yuqori, z≈1500 (oyoqdan). `TO_RAS` flip + `align_bp3d.json`
    affine bilan MNI152'ga o'tkaziladi.
  - `pipeline/julich_to_glb.py` — siibra orqali Julich-Brain 3.1 MNI152
    labelled map (2 fragment: chap/o'ng yarim shar, 414 hudud) → marching
    cubes → Taubin silliqlash → GLB. Birinchi ishga tushishda siibra ~7 min
    konfiguratsiya yuklaydi (keyin kesh).
  - `pipeline/align_bp3d.py` — 20 landmark juftligi (po'stloq osti + Julich
    to'liq qoplaydigan gyruslar) bo'yicha 12-parametrli affine, RMS 5.3 mm.
    Julich faqat qisman qoplaydigan gyruslar (parahippocampal, lingual,
    fusiform, STG) landmark sifatida YARAMAYDI (10–24 mm xato) — chiqarilgan.
  - `pipeline/preview/index.html` — minimal Three.js viewer
    (`?layers=gross,julich&opacity=gross:0.22&view=lateral|front|top`),
    `python3 -m http.server 3018` bilan ochiladi.
  - Muhim: trimesh `export(file_type='glb')` normal yozmaydi → mesh qora
    ko'rinadi. `include_normals=True` shart.
- ✅ 2-bosqich: ilova skeleti (2026-09-19) — brauzerda tekshirilgan
  (desktop 800px va telefon 375×812): 585 qism (76 gross + 508 Julich, shu
  jumladan 14 ta Julich guruh-qismi) yuklanadi, tanlash/hover/Inspector/
  qidiruv (juftlik konseptlari)/tizim va qatlam toggle/isolate/kesim/
  explode+inventar/4 kamera ko'rinishi ishlaydi.
  - `src/data/parts.json` — `pipeline/build_catalogue.py` hosil qiladi
    (gross.json + julich.json). Tizim nom bo'yicha regex bilan, Julich
    guruhlari qavs ichidagi bosh so'zdan (`Thalamus`, `PostCG`…).
    Bir xil nomli BodyParts3D meshlar: ko'zguli bo'lsa chap/o'ng yarim,
    aks holda ko'p yuzlisi qoladi.
  - `src/scene/loader.ts` — GLTFLoader, 12 parallel; MNI (RAS) → sahna
    `(−x, z, y)` matritsasi geometriyaga "pishiriladi" (Y yuqoriga, old
    kamera +Z dan). Meshlar `public/meshes/<layer>/<id>.glb` — gitignore.
  - `src/scene/BrainScene.ts` — RocketScene'dan; flight/alanga/pad yo'q,
    three-mesh-bvh raycast, kesim tanlovni hisobga oladi, kamera sfera
    bo'yicha kadrlaydi (margin 0.68 — sfera uzunchoq miya uchun katta).
  - `L10n.uz/la` ixtiyoriy; `useL()` inglizchaga tushadi (kontent 5-bosqich).
  - Dizayn: `.inspector.glass` to'qroq (78% qora ramp, blur 18px),
    `.studio-credit` pastki o'ng burchak (telefonda yuqori panel ostida).
  - Dev server porti **3019** (Falcon 3017 bilan to'qnashmasin).
  - Preview vositasi (`preview_start`) sessiya Falcon papkasida boshlangan
    bo'lsa hamon 3017 ni o'qiydi — bunda `npm run dev` fonda ishga tushirib
    `navigate` bilan ochish kerak. Brauzer pane screenshot'i ba'zan bir
    qadam kechikadi — `wait` qo'shib qayta oling.
- ✅ Chuqurlik (peel) rejimi (2026-09-19): pastki tablar Tarqatish/Chuqurlik,
  `DEPTH_LEVELS` qobiqlari (`data/index.ts`), har qobiq bir qadamda
  shaffoflashib yo'qoladi, damp tugagach kamera qayta kadrlanadi.
- ✅ 3-bosqich: to'liq import (2026-09-20) — 1571 qism, 7 qatlam:
  - gross 355 (BodyParts3D: miya + tomirlar 178 + bosh nervlari 29 +
    bosh suyagi 22 + pardalar 4 + gipotalamus yadrolari, qizil yadro,
    substantia nigra, subtalamik yadro…). `pipeline/bp3d_phase3.txt` —
    tanlov manifest `fma_id` oilalari + nom regex bilan (`bp3d_to_glb.py`
    bir nomli segmentlarni birlashtiradi — tomirlar 5–20 fayl; ko'zguli
    juftlik bo'lsa chap/o'ng; MAX_FACES 24000 decimatsiya,
    fast-simplification).
  - julich 508, brodmann 82, desikan 70, destrieux 148, glasser 360,
    jhu 48 — `pipeline/volume_to_glb.py <atlas>` neuroparc (neurodata,
    MNI152NLin6 1 mm) NIfTI'laridan; "simmetrik" atlaslar (Brodmann,
    Glasser, Destrieux) yarim sharlarni bir label bilan beradi — x<0
    bo'yicha chap/o'ngga bo'linadi. Fayllar `data/raw/neuroparc/`.
  - Qatlamlar **talab bo'yicha yuklanadi** (`SceneView.tsx` `loadLayer`,
    `BrainScene.addGeometries`): boshida faqat gross (38 MB), qatlam
    yoqilganda yoki undagi qism tanlanganda qolgani. `last = null`
    qayta-visibility uchun; `framedOnce` bayrog'i kamerani qayta
    kadrlashdan saqlaydi.
  - Po'stloq parcellation'lari (`Layer.parcellation`) o'zaro istisno
    (`toggleLayer`), yoqilganda gross po'stloq (`GROSS_CORTEX_IDS`)
    yashiriladi — parcellation po'stloq o'rnini bosadi.
  - Parcellation maydonlari ranglari golden-ratio hue tarqalishi bilan
    (`materials.ts`), qatlam rangi atrofida; `LAYER_COLORS` UI swatch'lar.
  - Kamera `modelBox` faqat miya tizimlaridan (`BRAIN_SYSTEMS`) — jugular
    vena bo'yingacha tushadi, aks holda miya kichrayib qolardi. Bosh
    suyagi va pardalar sukut bo'yicha yashirin (`DEFAULT_VISIBLE`).
  - `scripts/shot.mjs` port 3019, `na:lang`. Brauzer pane'da foydalanuvchi
    ishlayotgan bo'lsa headless screenshot ishlating.
- ✅ 3b-bosqich: miya ustuni / miyacha chuqurlashtirish (2026-09-20) —
  foydalanuvchi talabi: po'stloqdagi kabi sopi/o'rta miya/miyacha ham
  sub-qismlarga bo'linsin. 1672 qism, 9 qatlam:
  - `bstem` (41: 3 guruh + 38 mesh) — Allen Human Reference Atlas 3D 2020
    (CC BY 4.0; 0.5 mm, hemisfera-ko'zguli → x<0 bo'yicha chap/o'ng):
    o'rta miya tegmentumi, pretektum, crus cerebri, bazilyar ko'prik, ko'prik
    tegmentumi, 3 miyacha oyoqchasi, piramida, medulla tegmentumi, pastki
    zaytun; + Harvard AAN v2.0 (CC0): LC, DR, MnR, PAG, VTA, PTg(PPN), LDTg,
    PBC, PnO, mRt. Guruhlar `bs-midbrain`/`bs-pons`/`bs-medulla`.
  - `suit` (36: 4 guruh + 32) — Diedrichsen 2009 (CC BY-NC 3.0): I–IV, V,
    VI, Crus I/II, VIIb, VIIIa/b, IX, X yarim shar + vermis, dentate,
    interposed (fastigial max-prob'da 3 voksel — o'tkazildi, Julich'da bor).
    Guruhlar `cb-anterior-lobe`/`cb-posterior-lobe`/`cb-flocculonodular-lobe`/
    `cb-deep-nuclei`.
  - gross +24 (`pipeline/bp3d_phase4.txt`): precuneus, cuneus, superior
    parietal lobule, septum, fornix komissurasi, chakka oq moddasi, cerebral
    crus, stria medullaris, tuber cinereum, lateral/medial preoptic, SCN,
    supraoptic, periventricular yadrolar.
  - `pipeline/subcortical_to_glb.py bstem|suit` (bbox-crop marching cubes);
    `build_catalogue.py` `SUB` bloki guruhlar + `meshSource` (Inspector'da
    aralash qatlam uchun mesh manbasi alohida ko'rsatiladi).
  - `Layer.covers` (RegExp) — qatlam yoqilganda yashiriladigan gross
    qismlar (`bstem` → pons/medulla/crus, `suit` → miyacha L/R);
    parcellation'lar `GROSS_CORTEX_IDS`. `coveredIds()` BrainScene'da.
  - Peel 8-qobiq "Miya ustuni va miyacha yadrolari" (`DEEP_HINDBRAIN`
    regex): tegmentum yechilganda LC/raphe/PAG/VTA/olive/SN/RN/dentate qoladi.
  - RAD ETILDI (litsenziya, tarqatish taqiq): Brainstem Navigator (MGH, 31
    yadro), USC brainstem pathways (Tang 2018). Bosh nerv yadrolari
    (III–XII motor/sezgi, ambiguus, solitarius, cuneate/gracile) uchun ochiq
    MNI atlas TOPILMADI — Inspector matnida tegmentum yozuvlarida sanab
    o'tilgan. Kelajak: Allen 3D'ning old miya qismi (amigdala 9 yadro,
    gippokamp bosh/tana/dum, kaudat 3, BNST, septal, bazal old miya) alohida
    qatlam sifatida.
- ✅ 4-bosqich: kesim — 3 mustaqil tekislik + klassik "daraja" xaritkalari
  (2026-09-25):
  - `useAtlas.clip: Record<'sagittal'|'coronal'|'axial', {enabled,mm,flip}>`
    eski `cutaway`/`cutawayAngle`ni almashtirdi; `cutaway: boolean` panel
    ochiq/yopiqligi va bosh o'chirgich bo'lib qoladi (o'chirilganda barcha
    tekisliklar `BrainScene`da e'tiborga olinmaydi, lekin `clip` holati
    saqlanadi — panel qayta ochilganda tiklanadi). `setClipAxis(axis,
    patch)`, `jumpToLevel(mm)` (aksial=mm, sagittal/koronal o'chadi,
    `view:'lateral'` — yuqoridan qaralganda gorizontal kesim ko'rinmaydi).
  - `BrainScene.clipPlanes: [T.Plane,T.Plane,T.Plane]` — doim 3 uzunlikdagi
    massiv (`material.clippingPlanes` hech qachon qayta tayinlanmaydi,
    faqat `constant` o'zgaradi: o'chirilgan tekislik 1e5ga suriladi).
    MNI(RAS)→sahna `(−x,z,y)` pishirilgan matritsaga mos: sagittal sahna
    X'ga, koronal sahna Z'ga, aksial sahna Y'ga bog'liq; barcha uch o'qda
    `constant = flip ? mm : -mm` formulasi ishlaydi (normal belgisi flip
    bilan teskarilanadi). `pick()` va interior-cap material barcha uchta
    tekislikni hisobga oladi. 3 ta indikator (`clipIndicators`, rang bilan
    ajratilgan: sagittal ko'k, koronal yashil, aksial to'q sariq) — bir
    vaqtda bir nechta tekislik yoqilsa burchak kesim (intersection) hosil
    bo'ladi.
  - `src/data/levels.ts` — `LEVELS`: 8 ta klassik o'quv darajasi (uzunchoq
    miya 3, ko'prik 2, o'rta miya 2, talamus 1), MNI z mm qiymatlari
    ATLASNING O'Z geometriyasidan (Allen/neuroparc bbox) olingan, daraja
    soni konvensiyasi Haines/Blumenfeld darsliklaridan. `partsAtAxialLevel
    (mm, visible, layers)` — berilgan z darajasida haqiqatda ko'rinadigan
    qismlarni HAR SAFAR HAQIQIY `bbox`dan hisoblaydi (qo'lda yozilgan matn
    emas) — shuning uchun har qanday mm uchun to'g'ri, sinovdan o'tgan
    (masalan z=-54: pastki zaytun + piramida + tegmentum + miyacha —
    darslikdagi "o'rta-olivar daraja"ga mos). `CLIP_RANGE` — slayder
    chegaralari, PARTS bbox'idan.
  - Muhim: `levels.ts` → `index.ts`ni import qiladi (LEAF_PARTS,
    coveredIds); `index.ts` `levels.ts`ni qayta eksport QILMASIN — aylanma
    import ESM'da "Cannot access before initialization" beradi (import
    hoisting: barcha import'lar joriy modul tanasidan OLDIN bajariladi).
    UI komponentlari `levels.ts`dan to'g'ridan-to'g'ri import qiladi.
  - `src/ui/ViewControls.tsx` `PlanesPanel` (eski `CutawayPanel` o'rnida):
    3 slayder+flip tugmasi, darajalar tugmalari (tuzilma bo'yicha
    guruhlangan), aksial yoqilganda "shu darajadagi tuzilmalar" ro'yxati
    (bosilsa tanlanadi/Inspector ochiladi).
- ✅ 4b-bosqich: ko'ndalang kesim atlasi (2026-10-02) — foydalanuvchi
  talabi (doskadagi sxemalar rasmi bilan): miya ustuni, o'rta miya,
  talamus, gipotalamus, miyachada darslikdagi kabi ko'ndalang kesim yuzalari;
  modelda kesim chizig'i, bosilsa yuza ochiladi; bakalavr va PhD darajasi.
  - (2026-10-09 dan O'rganish tabining bir qismi.) Pastki dock'da 3-tab **Kesimlar** (`mode: 'sections'`, endi `'learn'`): tizimlar
    brainstem/diencephalon/cerebellum'ga o'tadi (oldingisi
    `sectionsPrevVisible`da saqlanib, chiqishda tiklanadi), yon ko'rinish,
    kamera ko'rinadigan qismga moslanadi; pastda daraja kodlari qatori.
  - `src/data/sections/` — 17 kesim: U1–U4 (uzunchoq miya: piramida
    kesishmasi, sezgi kesishmasi, o'rta zaytun, rostral/VIII), K1–K3
    (ko'prik: yuz do'ngligi, trigeminal, isthmus/LC), O1–O3 (o'rta miya: IC,
    SC/RN, pretektum/orqa komissura), T1 (talamus koronal), T2 (talamus
    yadrolari "tuxum" xaritasi), G1–G3 (gipotalamus koronal: xiazmatik,
    tuberal, mamillyar), G4 (gipotalamus zonalari sagittal xaritasi), Mc
    (miyacha chuqur yadrolari). Har kesimda: sxema (SVG, `shapes.ts`:
    Catmull-Rom blob/ellips/chiziq, `mirror` juft tuzilmalar uchun),
    `landmarks`, `blood`, `syndromes`, `sources`.
  - Tuzilmalar lug'ati `structures-brainstem.ts` + `structures-forebrain.ts`
    (~150 ta, `S(cat, en, uz, la, info, infoUz, lesion, lesionUz, part)`):
    bitta yozuv barcha kesimlarda qayta ishlatiladi; `part` — 3D konsept
    ("3D da ko'rsatish" tugmasi). Kategoriya ranglari `ui/sectionStyle.ts`
    (harakat qizil, sezgi ko'k, BN harakat to'q sariq…); tolalar shtrixli.
  - Brainstem kesimlari MNI aksial emas — **neyraksisga perpendikulyar**:
    atlas geometriyasidan o'q (medulla y−38,z−55 → midbrain y−24,z−12),
    normal (0, 0.31, 0.95), `plane.ts` `brainstemPlane(z)`. Diensefalon —
    koronal (normal +y), miyacha — tishsimon yadro markazi orqali.
  - Ko'ruvchi `ui/SectionViewer.tsx`: raqamlar, "Nomlar" (atlas uslubida
    ikki ustun + yetakchi chiziqlar, `labelLayout`), viktorina (nomlar
    yashirin, tasodifiy, ball), kategoriya filtri, lokator (o'rta sagittal
    mini-sxema, daraja chiziqlari bosiladi), ← → klavishlar, "Daraja haqida"
    tabi. Yo'nalish: rostraldan qaralgan, dorsal yuqorida → bemorning chap
    tomoni ekranning o'ngida (3D kesim kamerasi bilan bir xil).
  - 3D: `BrainScene` 4-kesim tekisligi (`clipPlanes[3]`, qiyshiq);
    `buildMarkers()` — har kesim tekisligining gross meshlar bilan haqiqiy
    kesishuv konturi (`contour()`, LineSegments2 qalin chiziq, depthTest
    o'chiq) + DOM nishon (`.section-marker`, `pin.side/off/dy` bilan
    siljitiladi). "3D da kesish" → `cutSection(id, layers)`: rostral/oldingi
    yarim olib tashlanadi, kamera kesim yuzasiga qaraydi; kesim yuzalari
    endi har tuzilma rangida (`MeshBasicMaterial` BackSide cap) — bstem/suit
    /julich qatlamlari bilan rangli atlas kesimi bo'ladi.
- ✅ 4c-bosqich: kesim ko'rinishlari va sifat (2026-10-03) — foydalanuvchi
  talabi (rasmlar bilan): 3D chiziqlar "gologramma" kabi (orqa tomondagi
  chiziqlar ham ko'rinardi, chap/o'ng yarim meshlar va ichki yadrolar
  halqalari chalkashardi), sxemalarda chegaralar aralashgan, hech qaysi
  guruhga kirmagan joylar bor; real kesim ko'rinishi va PhD funksiyalari.
  - `src/scene/slice.ts` — umumiy geometriya: `sliceSegments` (tekislik ∩
    uchburchaklar), `chainLoops` (segment → yopiq halqa), `unionOutline`
    (rasterlash 0.25 mm + morfologik yopish + marching squares → faqat TASHQI
    kontur), `smoothLoop` (Chaikin), `offsetLoop`, `decimate`, `planeBasis`.
  - 3D markerlar (`BrainScene.outline/buildMarkers/updateMarkers`): har
    daraja = bitta tashqi kontur, 0.6 mm tashqariga surilgan, `depthTest:
    true` — model orqasidagi qismi yashirinadi. Yorliqlar: yon ko'rinishda
    har halqaning old (anterior) chetidan 26px narida, to'qnashsa pastga
    suriladi (zinapoya); old/yuqori ko'rinishda bitta ustun; SVG yetakchi
    chiziq (`.section-leaders`), insets (`markerInsets` kesh) ichida.
  - Sxema renderi (`SectionViewer` `Figure` + `ui/sectionLayout.ts`):
    rassom tartibi — fon to'qima (`ground`) → hududlar → tola chiziqlari →
    to'ldirilgan tuzilmalar KATTADAN KICHIKKA; ranglar shaffof emas (`mix`
    karta foniga); tola chiziqlari ingichka (`strokeW`); raqamlar
    to'qnashsa avtomatik itariladi (`badgePositions`, siljigan raqamda
    nuqta+chiziq). `Section.ground` (string | outline shakli bo'yicha
    massiv) va `regions[].id` — ular ham raqamlangan, bosiladigan tuzilma
    (ro'yxat oxirida). 8 yangi tuzilma `structures-ground.ts`: tegm-med/
    pons/mid, basis-pontis, cb-wm, hemi-wm, thal, hypo-grey. Gipotalamus
    kesimi lateral chegarasi ichki kapsulagacha qisqartirildi. Audit bilan
    tuzatilgan ustma-ustlar: U3 ap/tst/mlf/ml, K2 ctt/tl, T1 ic3/gpe/gpi
    (lateral→medial: putamen, GPe, GPi, kapsula), Mc fastigial.
  - Ko'rinishlar (`.sv-views`): **Sxema · Mielin · Nissl · Atlas (MNI)**.
    Mielin (Weigert/LFB) — tolalar to'q ko'k-qora, kulrang modda och;
    Nissl (krezil-binafsha) — yadrolar to'q binafsha nuqtali, harakat
    yadrolari eng to'q, tolalar och. `sectionStyle.tissueOf()` (fibre/grey/
    mixed/csf) + `STAIN`, naqshlar `StainDefs` (deterministik nuqtalar).
  - Atlas (MNI): `scene/atlasSlice.ts` — kesim qatlamlari (`CUT_LAYERS`)
    meshlarini aynan shu tekislikda kesadi (bbox bilan tanlab, faqat
    keraklilarini yuklab, keshlab), mm koordinatada, sxema yo'nalishida
    (rostral/old tomondan, dorsal yuqorida, bemorning chapi o'ngda);
    oyna = daraja konturi meshlari + 5 mm. Har soha 0.5 mm morfologik
    yopiladi (Allen yorliqlaridagi ingichka yoriqlar), yuza/markaz xom
    kesimdan. `ui/AtlasSliceView.tsx`: hover → nom, qatlam, tizim, mm²;
    kursor ostidagi MNI koordinata; 5/10 mm shkala; "Nomlar" — to'qnashmas
    yorliqlar (eng keng ichki nuqtada); yon ro'yxat: soha, mm², markaz
    MNI, manba atlas, "Sxemada ko'rsatish"/"3D da ko'rsatish"; ogohlantirish
    (BodyParts3D ≈5 mm). Sxema ↔ atlas tanlovi `part` konsept orqali
    bog'langan. Dev: `window.__atlasSlice(section, layers)`.
  - "Daraja haqida": `PlaneFacts` — tekislik nuqtasi, birlik normal,
    aksial/koronaldan og'ish (miya ustuni 18.0°), MRTda oblique reslice
    eslatmasi.
- 🟡 5-bosqich: kontent — boshlandi (2026-09-20), 487 yozuv (2026-10-02):
  - Mexanizm: `src/data/content/*.json` — konsept id bo'yicha (chap/o'ng
    juftlik bitta yozuv): `la`, `description`, `role`, `clinical` (en/uz),
    `sources`. `content/index.ts` `contentFor()` — o'z yozuvi yo'q bo'lsa
    Julich sub-hududi ota guruhidan, tomir shoxi `FAMILIES` regex bo'yicha
    oila yozuvidan meros oladi (`inheritedContent` → Inspector'da eslatma).
    `data/index.ts` kontentni PARTS'ga bir marta yopishtiradi.
  - Yozilgan: gross-brain.json 112 (gyruslar, chuqur yadrolar, gipotalamus
    yadrolari, miya ustuni, miyacha, qorinchalar, oq modda, 12 bosh nervi,
    pardalar, bosh suyagi; barchasida `uz` nom), gross-vessels.json 33
    (Willis halqasi, asosiy arteriyalar, sinuslar, venalar), julich-groups.json
    47 (barcha Julich guruhlari), brodmann.json 41, brainstem.json 24,
    cerebellum.json 24 (neyroxirurgik daraja: DBS nishonlari, sindromlar).
  - 2026-09-24: +206 `julich-areas.json` (talamusning 29 yadrosi — VIM/STN
    DBS koordinatalari bilan, amigdala, gippokamp CA1–3/DG, bazal old miya,
    po'stloqning barcha Julich maydonlari, GapMap'lar); `uz` nomlar
    gross-vessels/julich-groups/brodmann'da ham. Jami 487 yozuv; o'z yozuvi
    bor leaf qism: 795/1571.
  - `sidedName()` (`data/index.ts`): Julich guruhlari ham Chap/O'ng oladi
    (ular yon tomonli); atlas kodlari (`Fo1`, `PGa`, `Te 1.0`, `GapMap`),
    rim raqamli nomlar (`Crus I`) va `EPONYM` ro'yxatidagi xos otlar
    (Brodmann, Geshl, Meynert, Kalleja…) kichik harfga tushirilmaydi.
  - QOLGAN: Glasser 179, Destrieux 74, Desikan 35, JHU 27.
  - Manbalar: Wikipedia (CC BY-SA), NCBI Bookshelf (Purves Neuroscience,
    StatPearls), Julich-Brain asl maqolalari (DOI). Har yozuvda `sources`.
- ✅ BG-1: bazal yadrolar — tizim va kesim plastinkalari (2026-10-09):
  - Yangi tizim `basal-ganglia` ("Bazal yadrolar", rang `#c98fb4`):
    `build_catalogue.py` gross regex `caudate|putamen|globus pallidus|
    accumbens|lentiform|claustrum` + Julich `Ventral Striatum`/`Ventral
    Pallidum` guruhlari → 20 qism (oldin `telencephalon`da edi; parts.json
    boshqa farqsiz qayta hosil qilingan). STN/SN o'z tizimlarida qoladi
    (diensefalon/miya ustuni). Ulangan joylar: `SystemId`, `SYSTEMS`,
    `shellRank` (4), `materials.ts`, `SideRail` DEEP, `BRAIN_SYSTEMS`,
    `LEVEL_SYSTEMS`, `SECTION_SYSTEMS` (Kesimlar rejimida ko'rinadi).
  - `src/data/sections/basal.ts` — 5 plastinka, **MASSHTABDA**: nuqtalar
    MNI mm'da (`kit({k, top, y0})`: x = o'rta chiziqdan masofa, z/y), atlas
    meshlari shu tekislikda kesib o'lchangan (`pipeline/tools/slice_svg.py`,
    trimesh section → SVG). B1 y+14 (kaudat boshi, oldingi oyoq, ko'prikchalar,
    accumbens o'zak/qobiq), B2 y+1 (AC, GPe, VP, Meynert Ch4, BNST, preoptik),
    B3 y−6 (GPe/GPi, medial/lateral medullyar plastinkalar, ansa, H2,
    oldingi talamus), B4 y−13 (DBS darajasi: H1→ZI→H2→STN→SNc/SNr, H
    maydoni, VLa/VLp, mamillyar), B5 aksial z+4 (ichki kapsula '>' shakli,
    somatotopiya: CST qo'l→oyoq, talamokortikal, retrolentikulyar).
    `lateralWall()` — tashqi kapsula/klaustrum/eng tashqi kapsula/orolcha.
  - `structures-basal.ts` — 30 yangi tuzilma (en/uz/lotin, PhD tafsilot:
    MSN/striosoma-matriks, TAN, prototipik/arkipallidal GPe, GPi 60–100 Gs,
    STN uch qismli, DBS AC–PC koordinatalari, mikroelektrod belgilar);
    put/gpe/gpi/stn yozuvlari boyitildi. Mielin ko'rinishida GPe/GPi/VP
    `MIXED` (Weigert'da pallidum putamendan to'q — nomi "rangpar" bo'lsa ham).
  - Lokator: striatum silueti (`.loc-shape.bg`), B1–B4 vertikal, B5
    gorizontal chiziq. Pastki dock darajalar qatori desktopda ikki qatorga
    o'raladi (7 guruh sig'masdi), telefonda gorizontal scroll.
- ✅ Darslar — 3D qadamma-qadam darslar (2026-10-09):
  - (2026-10-09 dan O'rganish tabining bir qismi, `mode: 'learn'`.) 4-tab **Darslar** (`mode: 'lessons'`, `GraduationCap`): ro'yxat
    (`LessonStrip`, dock'da kartochkalar) → dars ochilganda o'ngda
    `LessonPanel` (`.lesson-panel`, telefonda pastki karta, yig'ish tugmasi):
    matn, **Eslab qoling** (o'xshatish/mnemonika, sariq quti), **Chuqurroq:
    klinika va tadqiqot** (ochiladigan), oxirgi qadamda manbalar; dock'da
    qadam nuqtalari (`LessonProgress`); ← → / Esc. Viktorina: savol →
    talaba 3D'da bosadi → `lessonPick` → konsept tekshiriladi, ball.
    Dars rejimida bosish Inspector'ni OCHMAYDI (`SceneView` onSelect).
  - Store: `lesson {id, step}`, `lessonPick {id, tick}`, `setLesson/
    setLessonStep/setLessonPick`; `setMode` ularni tozalaydi; `reset`
    dars rejimida qoladi.
  - Ma'lumot: `src/data/lessons/` — `ventricles.ts` (8 qadam: 4 qorincha,
    yon qorincha 5 qismi, devorlari, Monro/III, suv yo'li/IV + Magendie/
    Luschka, tomirli chigal, likvor oqimi animatsiyasi, viktorina),
    `callosum.ts` (7: ko'prik, rostrum-genu-tana-splenium, topografiya
    medial yuzada rangli giruslar bilan, septum, AC/gippokamp komissurasi,
    split-brain, viktorina), `limbic.ts` (6: gippokamp bosh/tana/dum,
    fornix fimbriya→oyoq→tana→ustun, "beshta C", Papez 7 bekat + aylanuvchi
    zarrachalar, Julich CA1/CA2/CA3/DG/subikulum/EC trisinaptik zanjiri,
    viktorina). `lessonStage()` konseptlarni mesh id'ga, `@tizim`ni gross
    qismlarga aylantiradi; viktorinada o'quv ranglari va yorliqlar o'chadi.
  - `BrainScene` dars rejimi (`stageLesson/endLesson/frameLesson/
    buildLessonLabels/updateLessonLabels/buildFlow`): fokus qismlar o'quv
    rangida asta paydo bo'ladi (`lessonAmount` damp), kontekst — xira
    `GHOST_COLOR` 0.07, faqat FrontSide (DoubleSide bo'lsa har giros 2
    qatlam beradi va sahna oq tumanga cho'kadi), qolgani yo'qoladi; cap
    (kesim yuzasi) shaffof qismda yashiriladi; xira qismlar bosilmaydi
    (`pick` faqat fokus). Yorliqlar — atlas uslubidagi ikki ustun, yetakchi
    chiziq + nuqta, ekran/panel ichida qisiladi. Oqim — CatmullRom yo'l,
    LineSegments2 + 22 mm/s zarrachalar, `depthTest: false`. Chiqishda
    ranglar `atlasBase`dan, opacity `peelAmount = -1` bilan tiklanadi.
  - Manbalar eutils/Crossref bilan tekshirilgan: StatPearls Ventricular
    System NBK532932, CSF NBK519007, Corpus Callosum NBK448209, Hippocampus
    NBK482171; Papez 1937, Scoville & Milner 1957, Hofer & Frahm 2006.
- ✅ O'rganish tabi — Kesimlar + Darslar birlashtirildi (2026-10-09):
  - Sabab (foydalanuvchi savoli): ikkalasi o'xshash vazifali, alohida tab
    mavzuni ikki joyga bo'lardi, bir-biriga bog'lanmagan edi, telefonda 4
    tab tor. Mazmun turi saqlandi (kesim = ma'lumotnoma, dars = qo'llanma),
    navigatsiya mavzu bo'yicha birlashtirildi.
  - `Mode = 'explode' | 'peel' | 'learn'`; store `topic` + `setTopic`;
    `enterLearn()` istalgan rejimdan kirishda tizimlarni saqlaydi/yoqadi;
    `setLesson` mavzusiz chaqirilsa darsning mavzusini o'zi tanlaydi;
    `cutSection` darsni yopadi.
  - Dock (`LearnDock`, BottomBar): mavzu kartochkalari (7: qorinchalar,
    qadoqsimon tana, limbik, bazal yadrolar, talamus/gipotalamus, miya
    ustuni, miyacha; "3D dars" va "N ta kesim" belgilari) → mavzu: "3D
    dars" tugmasi + kesim kodlari → dars: qadam nuqtalari; kesim bo'yicha
    kesilganda eski kesim paneli.
  - 3D: mavzu ochiq bo'lsa faqat shu mavzuning daraja markerlari
    (`SceneSnapshot.topicSections`); dars ochiq bo'lsa markerlar yo'q.
  - O'zaro havolalar: `LessonStep.section` → kartada "Kesimda ko'rish"
    (9 qadamda: masalan "beshta C" → B3, fornix → G3); oxirgi qadamda
    mavzuning barcha plastinkalari; kesim oynasida "3D darsda o'rganish"
    (yoki dars ochiq bo'lsa "Darsga qaytish"); mavzu ichida kesim oynasi
    ← → va kodlar qatori faqat mavzu plastinkalari bo'yicha.
  - Skriptlar (`shot-sections`, `audit-sections`, `shot-lessons`) `learn`
    rejimiga o'tkazildi.
- ✅ Kesimda pick tuzatishi + kartochkalar (2026-10-09): clip faol bo'lsa
  `raycaster.firstHitOnly = false` (medial yuzada 33 % noto'g'ri nom edi →
  0 %, `scripts/audit-pick.mjs`); mavzu kartochkalari: "3D" qisqa belgi,
  wrap, aniq kenglikdagi auto-fill to'r (4-bo'lim 23–24).
- ⬜ 6–7.

### R1 — Realizm: yorug'lik va material (2026-11-14)

Muammo: sahna oqarib ketgan va yassi edi (ACES + hemi 0.8 + key 2.0 + rim 1.4 + muhit 0.7
och ranglar ustida) — po'stloq pushti-oq "plastik", suyak butunlay kuygan.

- `src/scene/materials.ts`: `ColorMode = 'real' | 'atlas'`. Har material ikkala ko'rinishni
  `userData.looks`da saqlaydi; `applyColorMode(m, mode)` roughness/sheen/envMapIntensity ni
  qo'yadi va rejim rangini QAYTARADI (`userData.base`ni chaqiruvchi yozadi, chunki dars uni
  o'quv rangiga bo'yagan bo'lishi mumkin — unda rang `atlasBase`ga yoziladi).
- `REAL` presetlari: po'stloq `#ad8a80`, chuqur yadrolar jigarrang-kulrang, miya ustuni/oq modda
  krem, arteriya `#a8231d`, vena `#43437c`, nerv sadafrang, dura, suyak fil suyagi.
  `REAL_BY_ID`: qora modda (neyromelanin), qizil yadro, globus pallidus, xoroid chigal, gipofiz,
  epifiz, kulrang tizimga yozilgan tolalar (fornix, crus cerebri, ...), dural sinuslar.
- Nam yaltirash clearcoat'siz (kesimni buzadi): roughness 0.3–0.46 + muhit aksi + yengil `sheen`
  (yumshoq to'qima cheti; sheen yoqilishi/o'chishi shader kalitida → `needsUpdate`).
- `BrainScene.RIGS`: atlas = eski qiymatlar (o'zgarmagan); real = `NeutralToneMapping`,
  exposure 0.8, hemi 0.1, key 2.1, rim 0.85, fill 0.1. Rang bloki kadr siklida dars blokidan OLDIN.
- Saboq: muhit xaritasi (`envMapIntensity`) diffuz yoritishni ham oshiradi — uni ko'tarish
  "nam" emas, "yassi" qiladi; shakl uchun yo'nalgan chiroq ko'tariladi, muhit pasaytiriladi.
  Pushti sheen + to'yingan asos = "saqich" ko'rinishi; asos kulrangroq olinadi.
- Sozlash (2026-11-15): yaqindan po'stloq loydek xira edi → roughness 0.38 → 0.27 (nam yaltirash
  faqat ~0.3 dan pastda ko'rinadi); oq modda/miya ustuni/suyak sarg'ish va kuygan edi → asos
  rang neytralroq va to'qroq (`#a9a195`), key 2.3 → 2.1. Saboq: och to'qimalarda albedo ~0.4
  dan oshsa Neutral tone mapping ham shaklni yuvib yuboradi; yaqin plan (`camera.fov = 15`)
  bilan ham suratga oling — uzoqdan yaltirash ko'rinmaydi.
- Parcellation qatlamlari (Julich, Glasser, ...) ikkala rejimda xarita rangida qoladi.
- Tekshiruv: `audit-pick.mjs` diff 0; screenshotlar ¾, lateral (ichki tizimlar), kesim, telefon
  390 px, atlas↔real ish vaqtida almashtirish, darsga kirib-chiqish.
- Yangi mashinada `node_modules` to'liq bo'lmasa (`vite: command not found`) — `npm install`.

### LG-1 — Liquid Glass: boshqaruv elementlari (2026-11-15)

Namuna: foydalanuvchining ekran yozuvi (iOS 26 tab bar). Kadrlardan uchta belgi ajratildi: (1) shisha chetida
orqa fon egiladi; (2) tanlov — bitta kapsula, tablar orasida sirg'aladi, bosilganda bardan chiqib ketadigan
shaffof linzaga aylanadi va ostidagi belgini kattalashtirib ko'k rangga bo'yaydi; (3) qo'yib yuborilganda
prujinadek joyiga qaytadi.

- `src/ui/liquidGlass.ts` — `installLiquidGlass()` (`main.tsx`dan chaqiriladi). Har `.lens` element uchun
  kanvasda displacement xaritasi (yumaloq to'rtburchak SDF, chetdan 5–15 px "bezel", ichkariga yo'nalgan siljish),
  uch kanal uchun 1 / 0.9 / 0.8 kuch (xromatik hoshiya), `<filter id="lg-WxHrR">`. ResizeObserver + MutationObserver,
  ishlatilmagan filtrlar o'chiriladi. Faqat Blink (`Chrome/` UA); boshqalarda `lg-on` sinfi qo'yilmaydi.
- `.lens` olganlar: yuqori panel, belgi tugmasi, yon rels, rejim tablari, gauge, slayder kartasi, kesim tasmasi,
  dars progressi. Katta panellar hozircha oddiy `.glass` (unumdorlik va o'qilish uchun) — LG-2.
- `src/ui/useLens.ts` — holat React'da emas, to'g'ridan-to'g'ri style'da (`--bx/--by/--bw/--bh`). Pointer capture
  ISHLATILMAYDI (aks holda tugmaning o'z `click`i yo'qoladi); boshqa tab ustida qo'yib yuborilsa `target.click()`.
- Xato va saboq: bosilgan linzaga ham kattalashtiruvchi filtr qo'yilgan edi — ichma-ich `backdrop-filter`da bola
  faqat ota elementning (deyarli shaffof) tarkibini ko'radi va egilgan nusxani asl ustiga chizadi → yozuv ikkilandi.
  Yechim: linza ostidagi element `scale: 1.16` (`.lens-over`), filtr faqat yuqori darajadagi shishada.
- Tekshirildi: DPR 1 va 2 da sinish bir xil (`--stripes` bilan), 900×560 va 390×700, `audit-pick` diff 0,
  tsc + build. Tekshirilmadi: haqiqiy telefonda FPS, Safari'da ko'rinish (faqat kod bo'yicha zaxira).

### UI-1 — iPad uslubidagi tuzilish (2026-11-15)

Sabab: foydalanuvchi LG-1 dan qoniqmadi va interfeysni "chiroyli, foydali" qilib qayta qurishni so'radi. Savol-javob
bilan kelishildi: tuzilish — iPad uslubi; fon — yorug' rejim ham qo'shiladi; birinchi ekranda Atlas va O'rganish
teng. Kesimlar alohida tab emas, O'rganish mavzulari ichida qoladi.

- Tepa panelda 13 ta tugma tiqilib turgan edi → `TabBar` (4 element) + `ViewGroup` (3 tugma, ikki menyu).
- `Sidebar` bitta komponent: Atlas'da `AtlasList` (tez tanlov segmenti linza bilan, qatlam chiplari, tizimlar),
  O'rganish'da `TopicList` (akkordeon). Avval mavzu kartalari pastki dockda edi — matn sig'mas edi.
- Store: `sidebar` alohida maydon (`panel` endi faqat `'search' | null`), `reset`da saqlanadi, telefonda qism
  tanlansa / dars yoki kesim ochilsa o'zi yopiladi (`isPhone()`), standart ≥1100px da ochiq.
- Kamera: `BrainScene.insets()` selektorlari yangilandi (`.tab-bar` — tepada yoki telefonda pastda, `.view-group`,
  `.sidebar.open`). Yon panel almashtirilganda kamera QAYTA moslanmaydi (foydalanuvchi burgan ko'rinish saqlansin),
  keyingi `fit`da hisobga olinadi.
- CSS: eski xrom qoidalari (`.top-actions`, `.side-rail`, `.mode-tab*`, `.gauge*`, `.sheet`, `.topic-card*` ...)
  skript bilan o'chirildi, yangisi fayl oxirida "Layout II". O'lchamlar Figma kitidan: bar 44, tab 36, 15px/500.
- Tekshirildi: 1280×760 (Atlas, O'rganish), 1100×680 (dars, menyu), 390×760 (telefon, varaq), linza bosilgan/
  sudralgan, `audit-pick` diff 0, tsc + build. Tekshirilmadi: kesim tasmasi (`sectionCut`) va qidiruv paneli
  yangi joyda suratga olinmadi; haqiqiy telefonda sinalmadi.

### UI-2 — yorug' rejim va shisha sozlash (2026-11-15)

- Falcon'dan meros `:root { --background: qora }` shadcn'ning yorug' tokenlarini bosib turardi; endi qora qiymatlar
  `.dark` ichida, yorug'i `:root`da. `--fa-*` tokenlar bloki `:root, .dark` selektoriga ko'chdi — aks holda `.dark`
  orol ichida `var(--ink)` qayta hisoblanmaydi (custom property e'lon qilingan elementda yechiladi).
- 21 ta `color-mix(#fff N%)` → `var(--ink)`. Oqligicha qolganlar: shisha `--lg-rim`/`--lg-dome` (yorug'lik chiziqlari),
  tugma matni, slayder tutqichi.
- Sahna: fon `#e9edf3`, zamin `#f6f8fb`, hemi oq/kulrang, ambient ×1.12. To'qima ranglari o'zgarmadi.
- Shisha: qorada `--lg-through: brightness(0.74)` — miya panel ostiga kelganda yozuv o'qilmay qolayotgan edi.
- Yon panel + Inspector birga ochiq va oyna <1340px bo'lsa pastki tasma yozuvlarini tashlaydi (yon panelga kirib ketardi).
- Tekshirildi: yorug'da 1280×760 (Atlas), 1100×680 (Inspector+menyu, dars), 900×440 DPR2 yaqin surat ikkala rejimda,
  tsc + build, `audit-pick`. Tekshirilmadi: yorug'da telefon ko'rinishi, kesim paneli (PlanesPanel), qidiruv, About.

### 5.2 — Real kesim ko'rinishi (2026-11-16)

- Litsenziya: BigBrain — `ftp.bigbrainproject.org/bigbrain-ftp/License.txt`: CC BY-NC-SA 4.0 (moslashtirilgan
  material ruxsat, o'sha litsenziyada ulashiladi). Sayt rasmlaridagi "CC BY-SA" yozuvi ma'lumotga TEGISHLI EMAS.
  MNI ICBM152 2009b — erkin ruxsatnoma (hozircha ishlatilmadi).
- Ro'yxatga olish muammosi yo'q: tasvir ilovaning o'z kesim ramkasida (origin, u, v, oyna) namunalanadi, shuning
  uchun atlas konturlari bilan bir koordinatada. Farq faqat biologik: populyatsiya atlasi ↔ bitta miya (1–2 mm).
- Hajm 1970×2330×1890 @ 0.1 mm, uint16; `.nii.gz` bir marta ochiladi (8.7 GB) va memmap bilan faqat kerakli blok o'qiladi.
- Kontrast: butun oyna bo'yicha cho'zilganda miya ustuni oqarib ketdi (atrofdagi miyacha po'stlog'i qora) →
  foizlar oynaning markazidagi to'qimadan olinadi, gamma 1.25.
- Yuklash saboqi: bitta ulanish ~430 KB/s; `curl -r` bilan 8 parallel bo'lak ~6 MB/s. Sessiya uzilganda eski curl
  jarayoni tirik qolib, yangi jarayon bilan BIR faylga yozdi → bo'lak buzildi. Qayta boshlashdan oldin `pkill`,
  oxirida hajm + `gzip -t` tekshiruvi.
- Tekshirildi: B3, K2, T1 suratda (tasvir va kontur mos), tsc + build. Tekshirilmadi: qolgan 14 daraja suratda
  ko'rilmadi; chap/o'ng yo'nalishi simmetrik hajmda ko'z bilan tasdiqlanmaydi (ramka kodi bo'yicha to'g'ri);
  yorug' rejim va telefon.

### 5.1 — T2 tutash bo'linma (2026-11-16)

- `tiling()`: tugunlar (3+ chegara uchrashadigan nuqtalar), qirralar (tugun, erkin nuqtalar, tugun — ochiq
  Catmull-Rom, har oraliq 8 namunа), sohalar (qirralar tartibi, `-nom` teskari). Qirra bir marta namunalanadi,
  ikki soha AYNAN shu nuqtalarni ishlatadi → tirqish ham, ustma-ustlik ham geometrik jihatdan mumkin emas.
  Chiqish — zich ko'pburchakli xom yo'l (`t: 'p'`), Bezier emas: `shapePolygon` yo'ldagi sonlarni o'qiydi,
  boshqaruv nuqtalari maydon/markaz hisobini buzardi.
- T2 anatomiyasi: Y-plastinka o'z maydoniga ega tasma (ayrida oldingi yadro, ustida MD, ostida lateral guruh);
  CM — tasmaning orqa kengaygan uchi (intralaminar yadrolar plastinka ichida yotadi); dorsal qavat LD→LP,
  ventral qavat VA→VL→VPL→VPM, orqada pulvinar. `ground: 'thal'` olib tashlandi — nomsiz to'qima qolmadi
  (aks holda "16-raqamli" bo'sh element kontur ustida paydo bo'ldi).
- `th-mid` (o'rta chiziq yadrolari) endi dorsal chet tashqarisida chiziladi — avval MD ustida ko'rinmay qolgan edi;
  `th-ret` yorlig'i plastinka limbi ustidan o'z shtrix chizig'i yoniga ko'chdi.
- Tekshirildi: coverage auditi, `--min 0.15` (T2 "ok"), Sxema (raqam va nomlar) hamda Nissl suratda, tsc + build.
  Tekshirilmadi: Mielin ko'rinishi va viktorina rejimi suratda ko'rilmadi (shakl turi o'zgarmagan, kod o'sha).

### 5.2b — Real kesimda sxema raqamlari (2026-11-16)

- `SectionViewer` `marks`: sxema tuzilmasi (`StructureInfo.part`) → `conceptLeafIds` → atlas qismi id → `SliceMark
  { ns, items, color }`. `AtlasSliceView` `placeMarks()`: nishon sohaning ichki nuqtasida (mm birligida), joy band
  bo'lsa qisqa chiziq bilan chetga suriladi; masshtab chizig'i burchagi bo'sh qoldiriladi; <0.5 mm² parchalar o'tkaziladi.
- Atlas sxemadan qo'polroq bo'lsa (bitta rangpar shar meshi = GPe + GPi + plastinkalar) nishon barcha raqamlarni
  ko'rsatadi ("4·22"; uchtadan ko'p bo'lsa "12·13 +4"), yon panel hammasini sanaydi. Yagona mos kelganda yon panelda
  sxema matni (vazifa + shikastlanish) chiqadi.
- "Raqamlar" tugmasi Real ko'rinishda ham bor; "Konturlar"dan mustaqil (konturlarsiz raqam = gistologiyada o'z-o'zini sinash).
- O'lchov (nishonlar / sxema yozuvlari): B3 29 nishon (25 bog'langan yozuvdan 17 tasi kesilgan), B4 30, B5 25, B2 24,
  T1 21, G2 11, G1 10, B1 11; miya ustuni U2 4, U3–K2 7, O1 9, O2 4, O3 2.
- TOPILMA 1: miya ustunida kam nishon — bog'lanish xatosi emas, `bstem` qatlamida atigi 24 konsept bor (traktlar va
  bosh nerv yadrolari yo'q). Bog'lanmagan mos konseptlar: `rf` ↔ PnO / mRt (bitta `part` yetmaydi), LDTg (sxemada yo'q).
- TOPILMA 2: O2 va O3 tekisligi sxemaga mos emas — O2 da `sc`, `rn`, `mgb` umuman kesilmaydi, O3 da 14 bog'langan
  yozuvdan 1 tasi kesiladi (kesim gipotalamus/talamus orqali o'tadi). Tekislikni tekshirish kerak (K3/Mc oynasi bilan birga).
- TOPILMA 3: `snc`/`snr` Julich'ga (`j-snc`, `j-snr`) bog'langan, lekin `CUT_LAYERS.midbrain` da Julich yo'q → qora modda raqamsiz.
- `scripts/shot-sections.mjs` ro'yxatiga `basal` qo'shildi (B1–B5 avval o'tkazib yuborilardi).
- Tekshirildi: 15 ta real kesimda nishonlar soni (DOM), T1 / B3 / O2 suratda, B3 to'liq ko'ruvchi (tanlov + yon panel),
  tsc + build. Tekshirilmadi: yorug' rejim, telefon kengligi, "Nomlar" yoqilganda nishonning ko'tarilishi suratda ko'rilmadi.

### 5.2c — O'rta miya tekisliklari tuzatildi (2026-11-16)

- Sabab: `brainstemPlane(z)` uchun z darslikdan olingan edi, bu atlas (BodyParts3D) geometriyasida esa tektum pastroq:
  yuqori do'nglik markazi z −11, qizil yadro −16. O2 (z −9) ularning ustidan o'tib, gipotalamus/talamusni kesardi.
- O'lchov (z bo'yicha sinov, bog'langan tuzilmalar kesim yuzasi mm²): O1 −17 → `ic` 3; −19 → `ic` 40 (tegmentum 71).
  O2 −9 → `sc`/`rn`/`mgb` 0; −13 → `sc` 37, `rn` 29, `mgb` 31, `snc` 65. O3 −2 → faqat `pretect` 2; −8 → `pc` 59, `pin` 41, `hab` 1.
- Tuzatish: O1 −19, O2 −13, O3 −8; lokator chiziqlari (`loc`) 2 birlik/mm bo'yicha surildi; `CUT_LAYERS.midbrain` ga
  `julich` qo'shildi (SNc/SNr endi kesiladi va raqam oladi). Uch real kesim qayta kesildi.
- Natija (nishonlar): O1 9 → 11, O2 4 → 15, O3 2 → 12.
- Tekshirildi: O2 va O3 Real ko'rinishda suratda, O2 3D kesimi Julich bilan/siz taqqoslandi (farq — qo'shimcha konturlar),
  tsc + build. Tekshirilmadi: O1 surati ko'rilmadi (faqat son), Atlas (MNI) ko'rinishi va 3D marker o'rni suratda ko'rilmadi.
- O3 da sxemadagi qizil yadro kesilmaydi (bu geometriyada u z −11 dan pastda tugaydi) — sxema va atlas shu yerda farq qiladi.

### 5.3 (1+2) — Uzun yo'llar va shikastlanish simulyatori (2026-11-16/17)

- `src/data/pathways.ts`: CST, DCML, ALS — tartibli bekatlar (neyron 1/2/3, `level`, `zones`, `also`, `side`, `cross`,
  `midline`, sxema `items`, `plate`, 3D `show`, `label`, `at`). Hammasi O'NG tana / CHAP yarim shar uchun chizilgan.
- `src/data/lessons/pathways.ts`: shu ma'lumotdan 3 ta 3D dars (umumiy → bekatlar → kesishma + viktorina);
  mavzu `pathways` ("Uzun yo'llar va shikastlanish").
- Kesim ko'ruvchisi: "Yo'l" tasmasi (`store.pathway`, dars boshlansa avtomatik), plastinka ustida parda + yo'l
  rangidagi bekat (`src/ui/pathTrace.ts`: tomon x bo'yicha; chiziq qayerdan BOSHLANSA o'sha tomonniki), ←/→ yo'lning
  o'z plastinkalari bo'ylab. `LessonPanel` plastinka ochiq bo'lsa strelkalarni olmaydi.
- `src/data/lesions.ts` + `src/ui/LesionPanel.tsx` ("Shikastlanish" tabi): daraja × tomon × hudud → har yo'l uchun
  qaysi tana tomoni (o'sha / qarama-qarshi), hudud sindromi (StatPearls, eutils bilan tekshirilgan). Teskari rejim:
  belgilar → barcha mos o'choqlar (`localise`). Tekshirilgan: o'ng yarim kesilish = Brown-Séquard; chap paramedian
  uzunchoq = Dejerine; chap lateral = Wallenberg; faqat CST o'ngda → po'stloq / kapsula / Weber / ko'prik asosi.
- 3D nuqtalar meshlardan o'lchandi (JHU CST/ML/CP/PLIC, bstem piramida, Julich VPL/4p/3b — plastinka tekisligidagi
  kesim markazi). Sxema → MNI chiziqli o'tkazish rad etildi (K3 oynasi xatosi tufayli 20+ mm).
- ✅ o'choqni plastinkada chizish va 3D da o'choq — "5.3-3a" bo'limiga qarang. QOLDI: kalla nervlari yadrolarini simulyatorga qo'shish
  (hozir `extra` matnida); yuz (trigeminal) yo'li; kortikobulbar.

### 5.5 — Zoom, real kesim qamrovi, tomirlar simmetriyasi (2026-11-17)

- **C (`9345a50`)** `src/ui/ZoomPane.tsx`: barcha 5 ko'rinishda g'ildirak/pinch zoom (1–8x), sudrab surish, ikki marta
  bosish, tugmalar (o'ng pastda); F — to'liq ekran, Esc avval undan chiqadi. CSS transform (SVG o'tkir qoladi);
  nishonlar faqat √zoom bilan o'sadi (`--zs`). 4 px dan ortiq siljish — surish, click tuzilmani tanlamaydi.
- **B (`a650ccc`)** 22 dan 21 tasida real tasvir. K3: tekislik ko'prik meshi tepasidan (z −22.7) o'tardi → oyna barcha
  sohalarga qaytib 145 mm bo'lardi; contour = pons + cerebral-crus + inferior-colliculus (45×40). Mc: `MAX_SPAN_MM` 130
  (butun miyacha, 124 mm haqiqiy). T2 → B5, G4 → G2 (`REAL_STAND_IN`, sariq yozuv bilan). U1 — manba yo'q, halol qoldi.
- **A** `pipeline/mirror_vessels.py`: 68 ta juftsiz tomirga ko'zgu juft (mirror + o'ng→chap affin, 97 juft markaz bo'yicha,
  RMS 2.82 → 1.36 mm; botish tekshiruvi: hech biri yomonlashmadi). Toq: Galen venasi, qo'shilish, ensa sinusi, dorsal
  medullyar vena — ko'zgulanmaydi. `build_catalogue.py` → `mirrorOf` + `meshSource` ("mirrored"). Arteriyalar 83 chap /
  81 o'ng (avval 46/76), venalar 27/31 (avval 1/31). `content/index.ts`: konsept nomidagi left↔right almashtirilgan
  yozuvga qaytadi (twin'lar kontent va "Chap ..." uz nomini oladi). audit-pick diff 0.
- QOLDI: U1 real tasviri (boshqa ochiq histologik manba); Villiz doirasi variantlari (PhD); BigBrain 20 mkm plitkalar.

### 5.3-3a — O'choq plastinkada va 3D da (2026-11-17)

- `src/ui/lesionTerritory.ts`: o'choq hududi. Miya ustuni/orqa miya — yarim kesimning o'z koordinatasidagi ko'pburchak
  (u: o'rta chiziq 0 → lateral chet 1; v: dorsal 0 → ventral 1, kontur bbox'idan), shuning uchun bitta qon tomir havzasi
  o'sha darajaning barcha plastinkalariga mos keladi. Kontur bilan qirqiladi (`clipPath`). Oldingi miya — tuzilmaning
  o'zi (kapsula: `ic-pl`/`cst-ic`, talamus: `th-vpl`/`th-vpm`). Havzalar Tatu 1996 (Neurology, doi:10.1212/WNL.47.5.1125)
  bo'yicha: paramedian / qisqa / uzun aylanma. Tuzilma hududga tushadi = o'choq tomonidagi namuna nuqtalarining ≥34%
  ichida (ikkinchi nusxa hisobga olinmaydi — aks holda ulush ikki baravar kamayadi); likvor bo'shliqlari chiqarilgan.
  Sagittal plastinkalarda chizilmaydi. `plateShows()`: `plateLevel(plate) === level` yoki darajaning o'z plastinkasi.
- Natija: U3 lateral = vestibulyar yadrolar, ICP, spinal V trakt+yadro, ikki ma'noli yadro, X ildizi, ALS (Wallenberg
  to'liq); U3 medial = XII yadrosi+ildizi, MLF, ML, piramida (Dejerine); K1 lateral = VII yadrosi va ildizi, spinal V,
  vestibulyar, MCP, ALS (AICA); K1 medial = VI, VII tizzasi, PPRF, ML, CST (Foville/Millard-Gubler); O2 ventral = oyoqcha
  + III ildizi (Weber); O2 dorsal = qizil yadro, ML, ALS, III yadrosi (Claude/Benedikt).
- `scripts/audit-lesions.mjs` (dev server kerak): 86 hudud × yo'l bekatlari — simulyator "kesiladi" degan bekatning
  kamida bitta itemi ichida, "saqlanadi" deganlari tashqarida. `--hits` hamma ro'yxatni chiqaradi. Hozir 0 nomuvofiqlik.
  Hudud o'zgarsa — shu audit. `also` o'tishlari faqat plastinkasi yo'q bekat uchun tekshiriladi (`als-vpl` kapsulada
  `th-vpl` itemi bilan chizilmaydi).
- Kesim ko'ruvchisi: o'choq holati `SectionViewer`ga ko'chirildi (`LesionPanel` props: `lesion`, `setLesion`,
  `territory`, `onPick`); "Shikastlanish" tabi ochiq bo'lsa `Figure` qizil shtrixli hududni chizadi (`.sv-lesion-zone`).
  Panelda "O'choqqa tushgan tuzilmalar" (bosilsa tuzilma tanlanadi) va "3D da ko'rish".
- 3D: `src/data/lessons/lesion.ts` — o'choqdan dars yasaladi (id `lesion:<level>:<side>:<zone>`, `LESSON_BY_ID`
  `LessonRegistry` uni birinchi so'ralganda quradi). Qadamlar: umumiy → har kesilgan yo'l (ipsi/kontra sababi bilan) →
  hudud sindromi. `lesionSphere()`: kesilgan bekatlar `at` nuqtalarining o'rtasi (o'choq tomoniga ko'zgulangan), radius
  = tarqoqlik + 2.5 (4.5–10 mm); faqat `also` o'tish bo'lsa — o'sha darajadagi bekatlar balandligi. Chap tana nusxasi =
  yo'l `path`ining ko'zgusi. `LessonStep.flows[]` (bir nechta oqim, `cut`) va `lesion` (shar); `LessonStage.flow` →
  `flows[]`. `BrainScene.buildFlow`: oqim o'choqqa eng yaqin nuqtada to'xtaydi (30 mm dan uzoq bo'lsa kesilmaydi),
  undan keyingi qism kulrang shtrix (Waller degeneratsiyasi); shar + pulsatsiyalanuvchi halo, `depthTest: false`.
  Kontekst — o'choq tomonidagi yarim shar. PhD: Waller degeneratsiyasining DTI dagi ko'rinishi (Thomalla 2004, Puig 2010).
- QOLDI: plastinkani bosib o'choq qo'yish; trigeminal yo'l; po'stloq o'chog'i plastinkasiz (faqat 3D).

### 5.3-3b — Kalla nervlari simulyatorda (2026-11-17)

- `src/data/lesions.ts` `CRANIAL_SIGNS` (14 belgi): III, INO (MLF, faqat ko'prik/o'rta miya), gorizontal qarash (VI
  yadrosi/PPRF — yadro o'chog'i qarash falajini beradi), VI fastikula, VII periferik, yuzning markaziy falaji
  (kortikobulbar, qarama-qarshi; po'stloq/kapsula/oyoqcha — hudud qoidasi), spinal V (faqat miya ustuni darajalari),
  V asosiy/harakat yadrosi, vestibulyar, eshitish (koxlear yadro/ildiz), ikki ma'noli yadro, XII, ataksiya (ICP/MCP/SCP
  o'sha tomonda, qizil yadro — qarama-qarshi), Horner (lateral miya ustuni + bo'yin yarim kesilishi — hudud qoidasi).
- `src/ui/lesionSigns.ts`: `cranialSigns(lesion)` — o'choq hududi DARAJANING O'Z plastinkasida (`LEVEL.plate`) yuritiladi,
  hududga tushgan itemlar → belgi (keshlanadi). Ma'lumot qatlami UI geometriyasiga bog'lanmasin deb UI'da.
  `localiseWithSigns()`: uzun yo'llar aniq mos, kiritilgan kalla belgilari majburiy, kiritilmaganlari hisobga olinmaydi.
- Panel: oldinga rejimda "Kalla nervlari va daraja belgilari" ro'yxati + "kesishgan belgilar" eslatmasi; teskari rejimda
  belgi × tomon tanlovi (faqat biror o'choq bera oladigan belgilar — eshitish hozircha yo'q, koxlear yadrolar U4 da) va
  har nomzodda "yana kutiladi" (ajratuvchi belgi). Misol: ALS o'ngda + yuz og'rig'i chapda → ko'prik lateral (VII,
  vestibulyar, ataksiya, Horner) yoki Wallenberg (vestibulyar, disfagiya, ataksiya, Horner).
- Tekshirilgan: Weber (CST o'ng + III chap → faqat O'rta miya chap ventral), Dejerine (XII chap + CST/DCML o'ng → faqat
  medial uzunchoq), Benedikt/Claude (qizil yadro → qarama-qarshi ataksiya), Raymond (ko'prik ventral: VI + CST).
- `medulla-caudal` dorsal hududi medialda sayozlashtirildi (v 0.32) — XII yadrosi orqa ustun o'chog'iga tushmasin.
- QOLDI: eshitish belgisi uchun U4 darajasi.

### 5.3-3c — Trigeminotalamik yo'l (2026-11-17)

- `src/data/pathways.ts` `V5` (`path-v`, rang `#2ecfb4`, `body: 'face'`): o'ng yuz → chap yarim shar. Bekatlar: `v-root`
  (tugun + ildiz, ko'prik lateral, `n5-root`, K2) → `v-tract` (spinal V trakt, PASTGA, rostral uzunchoq lateral +
  ko'prik lateral, `sp5t`, U3) → `v-caudalis` (2-neyron, kesishma, kaudal uzunchoq dorsal, `sp5t`/`sp5n`, U2) →
  `v-ascending` (ventral trigeminotalamik, ko'prik medial, `ml` itemi bilan; rostral uzunchoqda faqat `all` —
  Dejerine ham, Wallenberg ham qarama-qarshi yuzga tegmaydi; o'rta miya dorsal) → `v-vpm` (VPM → S1 yuz, `th-vpm`).
  Manba: StatPearls NBK482283 (eutils bilan tekshirilgan). 3D: uchlik nerv tanasi (gross), j-vpm, j-area-3b.
- Simulyatorda yuz og'rig'i endi UZUN YO'L (kesishma qoidasi bilan): `CRANIAL_SIGNS`dan `face-pain` olib tashlandi.
  `Pathway.body = 'face'` → panel va darsda "chap/o'ng yuz", teskari rejimda ham. Natija: Wallenberg/AICA — yuz o'sha
  tomonda, tana qarama-qarshi; o'rta miya dorsal, talamus, po'stloq — yuz ham, tana ham qarama-qarshi; ko'prik va
  rostral uzunchoq butun yarmi — yuz ikki tomonda (kesishmagan trakt + kesishgan trakt). Kesishgan sezgi + disfagiya
  → faqat Wallenberg.
- `topics.ts` pathways mavzusiga `path-v` darsi (7 qadam, viktorina — VPM). audit-lesions 0.

### 5.3-3d — Plastinkani bosib erkin o'choq (2026-11-19)

- Shikastlanish tabi → "O'choq → belgilar" ichida "Hudud | Nuqta" (faqat ko'ndalang/koronar/aksial plastinkada —
  `focalPlate()` = `plateLevel` + `plateShows`). Nuqta rejimida `Figure` `onPlace` oladi: SVG `getScreenCTM()` orqali
  plastinka birligi, `stopPropagation` (ZoomPane bo'sh joy → to'liq ekranga o'tmaydi), tuzilmalarni bosish tanlamaydi.
  Sudrash — surish, o'choq qo'ymaydi (ZoomPane `clickCapture`). Disk + oq nishon (`pin`), radius slayderi 0.5–12 mm.
- `src/ui/lesionFocal.ts` `focalOn(section, {plate,x,y,rMm})`:
  - masshtab: `pipeline/section_frames.json` oynasi (darajaning o'z meshlari + 5 mm chegara) − 10 mm, plastinka
    silueti kengligiga bo'linadi. U1 0.058 … B5 0.160 mm/birlik. Taxminiy, UI'da "≈".
  - tuzilma tushadi: har yarmida alohida, kontur namunalarining ≥20% diskda, yoki markaz shu tuzilmada (ENG ICHKI
    kontur yoki chiziqqa ≤ eni masofa — aks holda CST lakunasi `ic-pl`ni ham olib sezgi yo'lini kesardi), chiziq
    tuzilmalar uchun istalgan namuna.
  - yo'l kesiladi: shu darajadagi bekat itemi S tomonda tushsa → S === bekat tomoni ? o'ng tana : chap tana; o'rta chiziq
    bekati + disk o'rta chiziqni kesib o'tsa → ikki tomon. `also` orqali o'tuvchi bekatlarga `TRANSIT` itemlari qo'shiladi
    (kapsula: `ic-pl`, `tcr` — DCML/ALS/V talamokortikal tolalari).
  - klassik hududlar: diskdagi 9×9 to'r nuqtalarining hudud ko'pburchagiga tushgan ulushi (`zoneOn()` —
    `lesionTerritory.ts` dan eksport); uv `all` (butun yarim) tashlanadi, kapsula/talamus `all` (tuzilma) qoladi.
    Hududga bog'liq kalla belgilari (Horner, markaziy yuz falaji) — ustma-ustlik ≥50% bo'lsa.
- Natija (headless): U3 ALS r2 → ALS qarama-qarshi + disfagiya + Horner, PICA 100%; U3 piramida → CST + XII (Dejerine);
  U3 o'rta chiziq r3 → DCML ikki tomonda; K1 VI yadrosi → INO + qarash falaji + VI + VII (Foville), paramedian 99%;
  O2 qizil yadro → III + qarama-qarshi ataksiya (Claude); B5 `cst-ic` r1–2 → faqat CST (sof harakat lakunasi),
  `tcr` → DCML+ALS+V (sof sezgi), `ic-pl` r4 → sensomotor; U1 `lcst` → CST o'sha tomonda + Horner.
- Panel: daraja · tomon (o'rta chiziq → "ikki tomonda"), diametr <15 mm → lakuna eslatmasi, yo'llar va kalla belgilari
  jadvali (hudud rejimi bilan umumiy `tractTable`/`signTable`), "kesishgan belgilar", klassik hududlar %, tuzilmalar ulush
  % bilan, "Butun hudud bilan solishtirish" (eng ko'p ustma-ust hududga o'tadi) va "3D da ko'rish" (o'sha hudud darsi).
- audit-lesions 0 (hudud rejimi o'zgarmagan; `uvPolygon` faqat ajratib olindi).
- **Bir nechta o'choq (2026-11-19):** `foci: FocalLesion[]`, faol o'choq (radius slayderi unga), "Yana o'choq" (keyingi
  bosish qo'shadi), chiplar (raqam · plastinka · mm, × o'chirish, bosilsa o'sha plastinka ochiladi), "Hammasini
  tozalash". Faol o'choq boshqa plastinkada bo'lsa, bosish yangi o'choq qo'shadi — turli darajalardagi o'choqlar
  (SM: "makonda tarqalish"). `focalSet()`: har o'choq o'z plastinkasida (`SECTION_BY_ID`), yo'l va kalla belgilari
  tomonlari qo'shiladi (L+R = B); `focalTerritory()`: ochiq plastinkadagi disklar, nishonlar klip tashqarisida raqam
  bilan. Panel: "Barcha o'choqlar birgalikda" jadvali + eslatma (bir daraja: ikki tomonlama → o'rta chiziq jarayoni;
  turli daraja: SM, emboliya, metastaz, vaskulit), so'ng faol o'choq tafsiloti. Bir necha o'choq turli tomonda
  bo'lsa "o'sha tomonda/qarama-qarshi" yozilmaydi. Tekshiruv: ikki tomonlama PICA → ALS, disfagiya, Horner B;
  K1 MLF chap + O2 oyoqcha o'ng → 2 daraja, CST chap tana, INO chap; ikki tomonlama ko'prik asosi → CST B.
- QOLDI / PhD: vaqt o'qi (SM "vaqtda tarqalish"); real kesim / atlas ko'rinishida bosish
  (MNI nuqta → atlas sohalari); 3D darsda aynan shu disk (hozir eng yaqin hudud darsi); tomir havzasi chegara zonasi
  ehtimolligi (Tatu 1996 xaritalari ehtimollik emas).

### 5.3-3e — Vaqt o'qi va McDonald mezonlari (2026-11-21)

Foydalanuvchi: "nima ustida bo'lsak shuni oxirgi max darajaga olib chiq" → erkin o'choqning PhD davomi (SM: vaqtda tarqalish).
- `FocalLesion` ga `t` (birinchi o'choqdan oylar) va `gd` (Gd+). `focalSet(foci, now)` — `now` dan keyin paydo bo'lgan
  o'choqlar `each[i] = null` (plastinkada chizilmaydi, jadvallarga kirmaydi). `SectionViewer`: `now` holati (null = hammasi);
  yangi o'choq `now` (yoki eng oxirgi `t`) vaqtida qo'yiladi.
- `src/ui/mcdonald.ts`: `mcArea()` — miya ustuni darajasi → infratentorial; oldingi miya plastinkasida disk `lv` ga
  (≤ radius + 1 mm) tegsa → periventrikulyar, `ins` ga → po'stloq yoni, aks holda "chuqur" (soha emas). Diametr <3 mm
  hisoblanmaydi. Xuruj = belgili yangi o'choq paydo bo'lgan har bir vaqt (+ optik nevrit). DIT: bitta MRTda Gd+ va Gd−
  (eskiroq o'choq Gd− hisoblanadi), kuzatuvda yangi o'choq, likvor OCB, 2-xuruj. 2017 jadvali (xurujlar × belgili o'choqlar);
  2024 (soddalashtirilgan): 5 soha (+ ko'ruv nervi), ≥4 → TS; 2–3 → DIT / likvor / CVS·PRL; RIS ham bo'lishi mumkin.
  Ogohlantirishlar: >2 sm (tumefaktiv), bir vaqtda ≥8 mm va arterial hududni ≥80% to'ldirgan o'choqlar (insult).
  `msCase()` — o'quv keysi: K3 MLF Gd+ r 1.5 (sof chap INO, 0 oy; K1 da xuddi shu disk VI yadro va VII tizzasini ham
  oladi — "bir yarim" sindromi) + B2 yon qorincha (0 oy) + B3 orolcha (6 oy).
- Manbalar (Crossref bilan tekshirilgan): Thompson 2018 Lancet Neurol 17:162, doi:10.1016/S1474-4422(17)30470-2;
  Montalban 2025 Lancet Neurol 24:850, doi:10.1016/S1474-4422(25)00270-4.
- UI: `src/ui/McDonaldPanel.tsx` — faol o'choq uchun "Paydo bo'lgan vaqti" (0/1/3/6/12/24 oy) + Gd+; vaqt o'qi SVG
  (√t masshtab, soha rangi, belgili = to'liq, Gd+ = sariq shtrix halqa, tikni bosish = shu vaqt) + slayder (oxiri = hammasi);
  soha kartalari, plastinkadan tashqari topilmalar (orqa miya, po'stloq, ko'ruv nervi, optik nevrit xuruji, likvor, CVS/PRL),
  xurujlar/DIS/DIT qatorlari, 2017 va 2024 xulosasi ("hali emas: …" nima yetishmasligi bilan).
- Tekshiruv: 10 stsenariy headless (CIS → DIS+DIT kerak; Gd+ MLF + Gd− PV → TS; 3 oyda DIT yo'q, 6 oyda yangi o'choq → TS;
  OCB → TS; RIS; 2024 4 soha → TS; tumefaktiv bayroq), audit-lesions 0, tsc, build, 4 screenshot.
- QOLDI / PhD: 3D da aynan shu disklar (plastinka → MNI), real kesim/atlasda bosish → MNI nuqta; PPMS yo'li (1 yil
  progressiya); o'choq shakli (Douson barmoqlari — kallozal-septal oval), MRT T2/FLAIR ko'rinishi.

### 5.3-3f — Erkin o'choqlar 3D da (2026-11-21)

- Plastinka → MNI: `focalMni(f)` (`src/ui/lesionFocal.ts`). Asos — kesim ramkasi (`section_frames.json`: MNI = origin +
  a·u + b·v). Plastinka (x, y) → (a, b) uchun `pipeline/plate_affine.json` — `scripts/export-plate-affine.mjs` har
  plastinkada 3D jufti bor tuzilmalarni (`StructureInfo.part`) ilovaning o'z atlas kesimidagi shu tuzilma bilan
  (tomon bo'yicha, eng katta kesim) juftlaydi: kontur maydon markazi ↔ soha markazi; eng kichik kvadratlar affin,
  2.5×mediandan katta qoldiqlar tashlanib qayta moslanadi. Qoldiq median: O1 1.2, U4 2.0, T1 2.2, O2 2.5, B2 3.0,
  K1–K3 3.5–3.9, B1 3.9, B3/B4 4.4–4.5, B5 6.0 mm (cho'zinchoq tuzilmalar — dum, qorincha — markaz solishtirishning
  o'zi noaniq). U1–U3 (juft <4) — quti usuli (siluet qutisi → o'z meshlar qutisi, y teskari). B5 aksialda quti usuli
  teskari ag'darilgan edi (det > 0) — affin buni o'zi tuzatdi. Plastinka chizmasi yoki tekislik o'zgarsa:
  `export-section-frames.mjs` → `export-plate-affine.mjs`.
- Sahna: `LessonStep.lesions[]` (`color`, `dim`), `LessonStage.lesions` (eski `lesion` ham shu ro'yxatga qo'shiladi);
  `BrainScene.lesionMarks[]` — har biri o'z halosi bilan. `frameLesson` xira bo'lmagan o'choqlarni ≥7 mm atrofi bilan
  kadrga oladi (belgisiz o'choq ekranni to'ldirmaydi, boshqa darajadagi xira o'choqlar kamerani uzoqlashtirmaydi).
- `src/ui/focalLesson.ts` `focalLesson(foci, set)`: `focal:<vaqt>` darsi `LESSON_BY_ID`ga yoziladi (oldingisi
  o'chiriladi). Umumiy qadam (barcha sharlar raqam bilan, Gd+ sariq; kesilgan yo'l vaqt bo'yicha birinchi kesgan
  o'choqqacha oqadi) + har o'choq uchun qadam (vaqt tartibida; boshqalari xira; daraja, tomon, diametr, Gd, kesilgan
  yo'llar, daraja belgilari yorliq bilan; "Kesimda ko'rish" o'sha plastinka). Bitta o'choqda umumiy qadam yo'q.
  Kontekst: oldingi miya faqat o'rta chiziqdan >4 mm uzoq o'choqlar tomonida.
- Panel: "Barcha o'choqlar 3D da" (bir nechta), "Shu o'choq 3D da" (bitta); eski tugma "Eng yaqin hudud 3D da".
- Tekshiruv: B5 `cst-ic` lakunasi → CST po'stloqdan aynan sharga qadar oqadi, pastda qorong'i (screenshot); TS keysi
  3D (4 qadam); eski `lesion:pons:L:medial` darsi o'zgarishsiz; McDonald xulosasi; audit-lesions 0; tsc; build.

### AI-fix 2 — Band provayder: avtomatik qayta urinish, "Boshqa model" (2026-11-21)

- Foydalanuvchi: `gemini-3.8-flash` → 503 "This model is currently experiencing high demand" (Google tomonidagi vaqtinchalik
  yuklama). `useAI.send`: raundda hali matn kelmagan bo'lsa `server`/`rate` xatoda 2 marta qayta urinadi (2 s, 5 s; `wait`
  bekor qilinadi), xabarda "Provayder band — qayta urinilyapti (n/2)…" (`retrying`).
- `retry(model?)`: oxirgi savol-javob transkriptdan va `turns` dan olinadi (takrorlanmaydi), rasmlar biriktirmalarga
  qaytadi, ixtiyoriy boshqa model tanlanadi va savol qayta yuboriladi. `RetryBar` (faqat oxirgi xabarda; auth/credit/abort
  bundan mustasno): "Qayta urinish" va "Boshqa model: …" (`pickModel` joriy modelsiz).
- Mock: `busy` — birinchi chaqiruv 503, keyingisi javob. Tekshiruv: `busy` avtomatik tiklandi; `error:server` → tugmalar;
  `retry('mock-lite')` → bitta user + bitta assistant qoldi, `turns` 1, model almashdi. tsc, build.

### AI-fix — Gemini: chatga yaramaydigan modellar (2026-11-21)

- Foydalanuvchi xatosi: avtomatik tanlangan `gemini-3.8-flash-lite-tts` → "Developer instruction is not enabled for this
  model". Sabab: `generateContent` ni TTS/rasm/audio/embedding modellari ham e'lon qiladi; afzallik regexlari mos kelmasa
  ro'yxatning birinchisi olinardi.
- `gemini.ts`: `NOT_CHAT` (tts, image, imagen, veo, lyria, embedding, aqa, audio, live, native, transcri, computer-use,
  robotics, learnlm) ro'yxatdan chiqariladi; tizim ko'rsatmasi rad etilsa (400 "instruction/system") so'rov bir marta
  `systemInstruction`siz, ko'rsatma birinchi user qismiga qo'yilib qayta yuboriladi. OpenRouter ro'yxatidan ham tts/image/
  audio/embedding/realtime/live olib tashlandi. `pickModel` google: `-pro` → `-flash` (aniq, keyin `-latest`, keyin har qanday).
- Saqlangan eski model keyingi `loadModels`da ro'yxatda bo'lmagani uchun avtomatik almashadi (sahifani yangilash yetarli).
- Tekshiruv: soxta ro'yxat (11 model) → 4 chat modeli qoldi, `gemini-3.8-pro` tanlandi; 400 dan keyin ko'rsatmasiz qayta
  urinish matn qaytardi.

### AI-5 — PhD qatlami: rejimlar, yashirin simulyator, adabiyot, Anki (2026-11-21)

- Rejimlar (`useAI.mode`, `na:ai`da saqlanadi; panelda model ostida 4 tugma): **Repetitor** (tushuntirish + ko'rsatish),
  **Sokratik** (bittadan savol, 3 urinishdan keyin yoki so'ralganda javob), **Keys** (simulyatordan bemor keysi: belgilar
  FAQAT `simulate_*` natijasidan; talaba topadi; `localise` bilan baholanadi va differensial; `place_lesion`/
  `set_lesion_territory` bilan ochiladi; keyin Anki), **Tadqiqot** (PhD/neyroxirurg; avval `search_pubmed`/`verify_doi`,
  faqat shular qaytargan ishlarni PMID/DOI havolasi bilan keltiradi, dalil turi). Har rejimga o'z tez savollari.
- Yangi tool'lar (`src/ai/tools.ts`, jami 15; `runTool` endi async): `simulate_lesion`, `simulate_territory` (ekranni
  o'zgartirmaydi — keys uchun), `localise` (teskari rejim `localiseWithSigns`; parametrlar massiv — Gemini sxemasiga mos),
  `search_pubmed` (NCBI E-utilities esearch `sort=relevance` + esummary: PMID, sarlavha, mualliflar, jurnal, yil, nashr
  turlari, DOI; `tool=neuro-atlas`, email yuborilmaydi), `verify_doi` (Crossref), `make_flashcards` (≤ 60 karta).
  `resolveLesion`/`focalReadout` — place/simulate uchun umumiy. NCBI va Crossref brauzerdan CORS bilan ishlaydi (tekshirildi).
- Uydirma havolaga qarshi: `VERIFIED` (shu suhbatda tool'lar qaytargan PMID/DOI) + kontekst brief'idagi atlas manbalari;
  javob oxirida matndagi DOI va PMID'lar tekshiriladi → tekshirilmaganlari xabar ostida to'q sariq ogohlantirish.
- Anki: `make_flashcards` natijasi xabarda karta ko'rinishi (4 tasi) + "Anki uchun yuklab olish (.txt)" — `#separator:tab`,
  `#html:false`, `#deck:` sarlavhalari bilan tab bilan ajratilgan fayl (foydalanuvchi bosganda yuklanadi).
- Mock: keys rejimida `simulate_territory`, tadqiqotda `search_pubmed` (haqiqiy tarmoq), "anki/karta" → kartalar;
  "uydirma" so'zi bo'lsa javobga soxta DOI qo'shadi — ogohlantirishni sinash uchun.
- Tekshiruv: tadqiqot (haqiqiy PubMed → Montalban 2024, PMID tekshirilgan, 10.9999/fake… ogohlantirildi), keys + Anki
  screenshotlari; `runTool`: simulate (Wallenberg o'ng), localise (ALS chap + V o'ng + Horner o'ng → lateral ko'prik va
  Wallenberg — differensial), simulate_lesion K1 MLF, verify_doi haqiqiy ✓ / soxta 404; ekran o'zgarmadi. tsc, build,
  audit-lesions 0.
- QOLDI: `look_at_screen` tool; AI-6 (ChatGPT/Google hisob bilan kirish); suhbatni saqlash/eksport.

### AI-4 — Ko'rish: AI'ga sahna, plastinka yoki o'z rasmingizni yuborish (2026-11-21)

- 3D: `BrainScene.snapshot(maxSide)` — kadr shu vazifada render qilinib nusxalanadi (`preserveDrawingBuffer` kerak emas),
  JPEG ≤ 1280 px; `src/scene/capture.ts` (`registerSnapshot` — SceneView sahna tirikligida ro'yxatdan o'tkazadi,
  `sceneSnapshot()`). HTML ustqatlamlar (yorliqlar, markerlar) suratga kirmaydi.
- Plastinka: `src/ui/plateCapture.ts` `capturePlate()` — ko'rinib turgan `.sv-svg` (sxema, mielin/Nissl, atlas, real)
  klonlanadi, har elementga hisoblangan uslublar (fill/stroke/opacity/shrift…) yoziladi, `<image>` (BigBrain webp)
  data URL ga aylantiriladi, ko'ruvchi foni ustida JPEG. `captureFile()` — foydalanuvchi rasmi (MRT, darslik rasmi),
  ≤ 1568 px JPEG. Hajm ~85–90 KB.
- Turlar: `ImagePart` (`mediaType`, base64), user turn `images`. Provayderlar: Anthropic `image` bloki (base64) matndan
  oldin, OpenAI-mos `image_url` (data URL) matndan keyin, Gemini `inlineData` matndan oldin; mock — kelgan rasmlar soni
  va hajmini aytadi.
- `useAI`: `attachments` (≤ 4, `attach`/`detach`), yuborishda modelga "[Attached: …]" bilan nima ekanini aytadi; rasm
  faqat O'Z xabari bilan (va shu xabarning tool raundlarida) yuboriladi — keyin tarixda matn ("sent earlier") qoladi
  (narx). Bo'sh matn + rasm → standart savol ("Bu rasmda nima ko'rinyapti? …").
- UI: yozish maydonida rasm tugmasi → menyu (3D ko'rinish, ochiq kesim plastinkasi — faqat plastinka ochiq bo'lsa,
  fayldan); rasmni maydonga joylashtirish (paste); kichik rasmlar × bilan; yuborilgan xabar ustida rasmlar.
  QOIDA: forma ichidagi tugmalarga `type="button"` (aks holda bosish xabarni yuboradi — shu xato topilib tuzatildi).
- Tekshiruv: 3D, K3 sxema, K3 real kesim suratlari diskka saqlanib ko'rildi (to'liq, shtrix va raqamlar bilan); panel
  orqali 3D + plastinka biriktirildi va yuborildi (mock: 2 rasm, 88 + 86 KB); 3 provayder yuklamasi (image/image_url/
  inlineData) soxta fetch bilan; tsc, build, audit-lesions 0.
- QOLDI / PhD: `look_at_screen` tool (AI o'zi surat so'raydi — Anthropic tool_result rasm oladi, OpenAI uchun alohida
  user xabari kerak); 3D suratga yorliqlarni chizish; MRT ustida o'choqni aniqlab plastinkaga qo'yish (AI-5).

### AI-3 — AI ilovani boshqaradi (tools + amal chiplari) (2026-11-21)

- Turlar (`src/ai/types.ts`): `ToolSpec` (JSON Schema), `ToolCall`, `ToolResult`; `ChatTurn` = user | assistant (`calls`,
  `raw` — provayderning o'z kontenti) | tool (`results`); `StreamEvent` `turn` — model navbati oxirida chaqiruvlar + raw.
- Provayderlar: Anthropic — `tools` (`input_schema`, `eager_input_streaming: true`), `finalMessage()` dan `tool_use`
  (faqat `stop_reason === 'tool_use'`; `max_tokens`/refusal — hech nima bajarilmaydi), Claude'ning o'z navbatlari
  (thinking bloklari imzosi bilan) keyingi so'rovga O'ZGARISHSIZ qaytadi, boshqa provayderniki — text + tool_use;
  natija — `tool_result` (+ `is_error`). OpenAI-mos — `tools[].function`, oqimda `delta.tool_calls` indeks bo'yicha
  yig'iladi (id/nom, argument JSON bo'laklari), `finish_reason: length` → chaqiruv yo'q, yaroqsiz JSON → `__invalid_json`
  (tool xato qaytaradi), natija — `role: tool`. Gemini — `functionDeclarations` (`additionalProperties` olib tashlanadi),
  `functionCall` qismlari, model qismlari (`thoughtSignature` bilan) o'zgarishsiz qaytadi, natija — `functionResponse`
  (`id` faqat model bergan bo'lsa).
- `src/ai/tools.ts` — 9 tool: `find_structure` (umumiy `src/data/search.ts` — qidiruv paneldan ajratildi),
  `select_structure` (concept/part/nom → `selectParts`, ochiq plastinkani yopadi), `open_plate` (kod yoki id; javobda
  plastinkadagi tuzilmalar id: nom), `place_lesion` (plastinka + tuzilma + tomon, radius/vaqt/Gd/almashtirish; javobda
  `focalOn` natijasi), `set_lesion_territory` (daraja/tomon/hudud → sindrom, yo'llar, belgilar, 3D dars id),
  `clear_lesions`, `trace_pathway`, `open_lesson` (+ "placed-lesions" → `focalLesson`), `set_view` (ko'rinish, qatlamlar).
  Tavsiflarda plastinkalar, darslar, daraja/hududlar ro'yxati. Har kirish tekshiriladi (enum, son chegaralari, nom → id).
  `runTool()` → `{ result, note }`; noma'lum tool / xato → `isError`.
- Kesim ko'ruvchisi buyruqlari: `useScreen.command` (`focal` | `territory` | `clear` | `tab`, `plate: '*'` — ochiq
  plastinka); `SectionViewer` o'z plastinkasi ochilganda bajaradi va o'chiradi. `structureCentre(plate, id, side)` —
  `lesionFocal.ts` ga ko'chirildi (`msCase` ham shuni ishlatadi).
- `useAI`: `turns` (modellar ko'radigan to'liq tarix), agent sikli ≤ 6 raund (stream → chaqiruvlar → `runTool` →
  natijalar → yana), matnlar bitta javobga qo'shiladi, token yig'iladi; tool qo'llamaydigan model/server
  (400 "tool/function") — birinchi raundda tool'siz qayta urinadi; yakunda natijasiz chaqiruv tarixdan olib tashlanadi.
  `redo(call)` — chip bosilsa amal qayta bajariladi. Tizim promptida: kerak bo'lganda 1–2 amal, id'ni o'ylab topmaslik,
  amaldan keyin ekranda nima borligini tushuntirish.
- UI: javob ichida amal chiplari (✓ yashil / ⚠ to'q sariq, bosilsa qayta bajariladi); tez savol "Wallenberg o'chog'ini
  ko'rsat va belgilarini tushuntir". Markdown: `_kursiv_` faqat so'z chegarasida (snake_case buzilmaydi).
- Mock: "wallenberg" → `set_lesion_territory`, "MLF/INO" → `place_lesion` K3, "talamus … ko'rsat" → `select_structure`;
  tool natijasidan keyin xulosa.
- Tekshiruv: headless — Wallenberg (U3 ochildi, chap lateral hudud, kontekst "U3 · Lateral medullyar (Wallenberg)"),
  MLF (K3 da o'choq, "K3 · 1 o'choq"), talamus tanlandi; soxta fetch bilan 3 format to'liq aylanish (OpenAI bo'lakli
  argumentlar → 2-raundda `tool_calls` + `tool`; Gemini `thoughtSignature` saqlandi, sxemada `additionalProperties` yo'q;
  Anthropic thinking `THINKSIG` + text + tool_use → `tool_result`); `runTool` xato yo'li. tsc, build, audit-lesions 0.
- QOLDI: inspektor kartasi AI panel ostida qoladi (ikkalasi o'ngda) — joylashuvni keyin hal qilish; AI-4 vision.

### AI-2 — Kontekst: AI ekranda nima borligini biladi (2026-11-21)

- `src/ai/screen.ts` (`useScreen`): kesim ko'ruvchisi o'z ichki holatini ko'zgulaydi — plastinka, tab, ko'rinish, sxemada
  va atlasda tanlangan tuzilma, o'choq rejimi, hudud o'chog'i, erkin o'choqlar, faol o'choq, vaqt o'qi; `McDonaldPanel`
  plastinkadan tashqari topilmalarni (`mcExtra`). Ko'ruvchi yopilganda tozalanadi. Ko'ruvchi AI haqida hech narsa bilmaydi.
- `src/ai/context.ts` `brief()` → `{ text, label }`: ilova tabi va 3D ko'rinish, qatlamlar, mavzu; 3D da tanlangan qism
  (nomi + uz nomi, qatlam, tizim, tomon, MNI markaz, atlas matni / funksiya / klinika qisqartirilgan, manbalar Markdown
  havola sifatida); kuzatilayotgan yo'l; dars va qadam matni; ochiq plastinka (kod, nom, yo'nalish, ko'rinish), unda
  tanlangan tuzilma (`info`, `lesion`); hudud rejimi — daraja/tomon/hudud = sindrom, kesilgan yo'llar (bemor tomoni),
  kalla belgilari; erkin o'choqlar — har biri: plastinka, daraja, tomon, diametr, vaqt, Gd, tuzilmalar %, yo'llar, belgilar,
  klassik hududlar; birgalikdagi natija; McDonald 2017/2024 (ilova hisobi). Matn modelga inglizcha, nomlar uz bilan.
  `briefSection()` — tizim promptiga "Live state" bo'limi + qanday ishlatish ("bu/shu" deganda; atlas manbalarini havola
  qilish; tashqi bilim bo'lsa aytish; simulyator sxematik ekanini eslatish).
- `useAI`: `withContext` (standart yoqiq, `na:ai`da saqlanadi); har yuborishda o'sha paytdagi `brief()` tizim promptiga
  qo'shiladi va foydalanuvchi xabarida `context` (yorliq + to'liq matn) saqlanadi.
- UI: yozish maydoni ustida "Kontekst" chipi (yoqish/o'chirish) + jonli yorliq ("Chap talamus", "K3 · 3 o'choq"), ko'z
  tugmasi — AI'ga aynan nima yuborilishi; yuborilgan xabar ostida 📍 yorliq — bosilsa o'sha suratni ko'rsatadi.
  `ContextBar` faqat tegishli store maydonlariga obuna (`useShallow`), hover/kamera harakatida qayta hisoblanmaydi.
- Mock: tizim promptidagi "Live state" dan bir necha qatorni javob oxiriga qaytaradi — kontekst yetib borganini headless
  ko'rish uchun.
- Tekshiruv: 3D da chap talamus tanlangan → chip "Chap talamus", oldindan ko'rishda atlas matni va MNI markaz; B2 → TS keysi
  → panel kesim ko'ruvchisi ustida, javobda K3, 3 o'choq, #1 MLF 100% Gd+, McDonald qatorlari. tsc, build, audit-lesions 0.
- QOLDI: AI-3 (tools — ilovani boshqarish), kontekstga vision (AI-4).

### AI-1 — AI panel: provayderlar, Hisoblar, oqimli chat (2026-11-21)

Reja va faktlar: `PLAN.md` 5.6. Qarorlar: OpenRouter bilan kirish + o'z API kaliti + lokal model; panel o'ngdan varaq.
- `src/ai/types.ts` (`Provider`: `listModels`, `stream` → `text | usage | refusal`; `AIError.kind`: auth/credit/rate/model/
  network/server/bad/abort; `call()` — fetch xatosi → `network`, abort → `abort`), `src/ai/sse.ts` (SSE: CRLF, ko'p qatorli
  `data`, izohlar, oxirgi bo'sh qatorsiz hodisa).
- Provayderlar `src/ai/providers/`: `anthropic.ts` — rasmiy `@anthropic-ai/sdk` 1.12 (foydalanuvchi ruxsati bilan qo'shildi;
  dinamik import → alohida `sdk-*.js` bo'lak 378 KB / 82 KB gzip, asosiy bundle'ga kirmaydi), `dangerouslyAllowBrowser`,
  `fetch: globalThis.fetch` (testda almashtirish uchun), `beta.messages.stream`, `max_tokens` 64000, Fable 5.2/5.1, Opus
  5.5/5, Sonnet 5.5 uchun `fallbacks: "default"` (`server-side-fallback-2026-07-01`), `refusal` → eslatma; `compat.ts` —
  OpenAI Chat Completions (OpenAI, OpenRouter — `HTTP-Referer`/`X-Title`, ochiq model ro'yxati faqat anthropic/openai/google;
  lokal — standart `http://localhost:11434/v1`); `gemini.ts` — `streamGenerateContent?alt=sse`, `x-goog-api-key`, `thought`
  qismlari tashlanadi; `mock.ts` — faqat dev (headless sinov). `pickModel()` — model ro'yxatidan afzallik tartibi (qattiq id yo'q;
  Anthropic'da `claude-opus-5-5` birinchi).
- `src/ai/openrouterAuth.ts`: PKCE (S256, verifier sessionStorage'da), `openrouter.ai/auth?callback_url=<sahifa>` →
  qaytishda `?code=` → `POST /api/v1/auth/keys` → foydalanuvchining kaliti; kod URL'dan darhol olib tashlanadi.
- `src/ai/useAI.ts` (zustand, dev'da `__ai`): `creds` (eslab qolish yoqilsa localStorage `na:ai:creds`, aks holda
  sessionStorage), `provider`/`model` (`na:ai`), `models` keshi, `messages` (xotirada), `send`/`stop`/`clear`;
  AI-1 tizim prompti (ta'limiy repetitor, ilova tilida, ishonchsiz bo'lsa "bilmayman", bemor ma'lumoti yo'q).
- UI: `src/ui/AIPanel.tsx` (+ `aiMarkdown.tsx` — React tugunlari, HTML yo'q: paragraf, sarlavha, ro'yxat, iqtibos, kod,
  qalin/kursiv, faqat http(s) havola). Ulanmagan bo'lsa — "AI hisobini ulang" (OpenRouter bilan kirish / API kalit);
  model tanlagich (ulangan provayderlar bo'yicha guruh), tez savollar, Enter yuborish / Shift+Enter qator, to'xtatish,
  token soni, xatolar odam tilida. Hisoblar: har provayder qatori (kirish/kalit/chiqish/tekshirish → "N model"), lokal URL,
  "Bu qurilmada eslab qolish", maxfiylik eslatmasi. `ViewGroup`da ✨ tugma, `⌘/` (Ctrl+/). Telefonda pastki varaq.
  Uslublar `index.css` oxirida "AI panel" — tokenlar bilan (yorug' rejimda "qora orol" emas), z 24 (kesim ko'ruvchisidan yuqori).
- Tekshiruv: mock bilan headless (ulanish ekrani, Hisoblar, oqimli javob + markdown, `error:auth`, yorug' rejim, telefon);
  5 provayder oqim tahlilchisi soxta fetch bilan (OpenAI, OpenRouter izoh qatori bilan, lokal, Gemini `thought`, Anthropic SDK
  hodisalari) — matn va token to'g'ri; 401 → auth, server o'chiq → network. tsc, build, audit-lesions 0.
- SINALMAGAN: haqiqiy kalitlar va OpenRouter redirect (foydalanuvchi hisobi kerak) — foydalanuvchi o'zi sinaydi.
- QOLDI: CSP (`<meta http-equiv>` — `connect-src` faqat provayderlar + o'z domen); suhbatni saqlash; AI-2 kontekst.

### 5.3-3g — Real kesim va atlasda o'choq qo'yish (2026-11-21)

- `lesionFocal.ts`: `cutMatrix(plate)` (affin yoki quti — ikkalasi ham 2×3), `plateToCut()` va teskarisi `cutToPlate()`;
  `focalMni` endi `plateToCut` + ramka.
- `AtlasSliceView` `focal` prop (`FocalOnCut`): disklar kesim tekisligida HAQIQIY mm radiusda (raqamli nishon, Gd+ sariq,
  faol bo'lmagani xira); Nuqta rejimida bosish → (a, b) → `cutToPlate` → `placeFocus` (sxemadagi bilan bir xil o'choq:
  surish, "Yana o'choq", vaqt, McDonald, 3D). Soha bosish o'choq rejimida tanlamaydi; `stopPropagation` — ZoomPane to'liq
  ekranga o'tmaydi. Faqat `cutSec === section` (T2/G4 o'rinbosar kesimida emas).
- "O'choq ostida (atlas)": faol disk ustidagi 15×15 to'r nuqtalarining har bir atlas sohasi (`inLoops`, even-odd)
  ichidagi ulushi ≥5% — sxema hisobiga (`focalOn`) qarshi mustaqil tekshiruv. Qatlamlar ustma-ust, yig'indi 1 emas.
  Memo raqamlar bo'yicha (hover qayta chizishda qayta hisoblanmaydi).
- Tekshiruv: B5 real kesim (BigBrain) bosish → ichki kapsula 81%, talamus 17%; sxemada o'sha o'choq kapsula tizzasi
  yonida (B5 qoldig'i ~6 mm). K1 atlas: chap ko'prik asosi → "ko'prikning bazilyar qismi 100%", CST o'ng tanada.
  audit-lesions 0, tsc, build.
- QOLDI / PhD: sxema va atlas ostidagi tuzilmalar farq qilsa ogohlantirish; atlas sohalaridan bevosita yo'l belgilari
  (JHU tolalari → yo'llar); PPMS; T2/FLAIR.

### PERF-1 — Real kesimda qotish (2026-11-19)

- Foydalanuvchi: "real suratda harakat juda kech, interfeys qotib ishlavotti". `scripts/perf-real.mjs` (CDP
  `Performance.getMetrics`, har hodisaga script/style/layout/task): B5 real kesim — sichqoncha harakati 369 ms script
  (sxemada 10 ms).
- Sabab: `AtlasSliceView` `onPointerMove` → `setCursor` (MNI o'qi) → butun komponent qayta render: har soha uchun
  `regionPath` (minglab nuqta → satr), `placeLabels` (`interior()` qidiruvi), `placeMarks` — har harakatda.
- Tuzatish: `regionPath` natijasi `WeakMap<SliceRegion,string>`da; `named`/`badges` `useMemo` (til — `useAtlas(s=>s.lang)`,
  chunki `useL()` har renderda yangi funksiya); kursor `MniCursor` komponentida (ref orqali bog'langan setter), SVG
  qayta render bo'lmaydi. `ZoomPane`: g'ildirak, pinch va surish paytida `.sv-zoom-inner.moving` (`will-change:
  transform`, 180 ms sukunatdan keyin olinadi) — qatlam GPU'da suriladi, keyin aniq rasterlanadi.
- Natija (task ms/hodisa): real hover 377 → 12–15, surish 16 → 3–6, g'ildirak 5–6 (o'zgarmagan); atlas va U3 ham
  shunday. MNI kursori ishlaydi (tekshirilgan), zoomdan keyin rasm o'tkir (screenshot).

### 5.5 D — Bosib to'liq ekranga (2026-11-17)

- `ZoomPane`: rasmning BO'SH joyiga (tuzilma, nishon, yorliq, atlas sohasi, tugma emas — `closest()` bilan) bitta bosish
  → `onFull(true)`. 260 ms kutadi va `e.detail > 1` ni o'tkazib yuboradi — ikki marta bosish faqat zoom qiladi.
  Kursor `zoom-in` (`.sv-zoom.can-full:not(.zoomed)`, atlas/real `.as-svg` ham). Esc / F / tugma — chiqish.
  Sxemada zamin to'qimasi ham tuzilma, shuning uchun bo'sh joy = kesim siluetidan tashqari; real kesimda — sohalar orasi.
  Headless tekshiruv: tuzilma → tanlandi, to'liq ekran yo'q; ikki marta → zoom, to'liq ekran yo'q; bo'sh → to'liq; Esc → chiqdi.
- ✅ 3D darsda (2026-11-17): `lessons/lesion.ts` `setLesionSignProvider()` — `ui/lesionSigns.ts` yuklanganda o'zini
  ro'yxatdan o'tkazadi (darslar so'ralganda quriladi, shuning uchun tartib xavfsiz; ma'lumot qatlami UI'ni import
  qilmaydi). Umumiy qadam matniga "Daraja belgilari: ..." qo'shildi; yangi 2-qadam "Darajani aniqlaydigan belgilar":
  har belgi alohida qatorda (`.lesson-text` `white-space: pre-line`), kesishgan belgilar bo'lsa `memo`; o'choq atrofida
  to'q sariq yorliqlar (`CranialSign.short`); 3D meshi bor tuzilmalar (miyacha oyoqchalari, qizil yadro) to'q sariq
  yoritiladi — kalla nervi yadrolarining atlasda meshi yo'q.

## 4. Ma'lum xatolar tarixi (takrorlamaslik uchun)

1. trimesh GLB eksporti normal yozmaydi → meshlar qora (`include_normals`).
2. Julich qisman qoplaydigan gyruslar landmark sifatida 10–24 mm xato.
3. Peel qayta-kadrlash sharti `last.peel !== s.peel` faqat birinchi kadrda
   rost — damp tugamasdan o'tib ketardi; `lastFitPeel` bilan tuzatildi.
4. Sfera bo'yicha kadrlash uzunchoq miya uchun katta bo'sh joy qoldiradi —
   margin 0.68.
5. Tomirlar/jugular bo'yingacha tushadi — `modelBox` faqat `BRAIN_SYSTEMS`.
6. Brauzer pane screenshot'i bir qadam kechikishi va foydalanuvchi bir
   vaqtda pane'da ishlashi mumkin — muhim tekshiruvlarni headless qiling.
7. `git commit -m` ichida `"` — pathspec xatosi; `-F` ishlating.
8. `--setup`da noto'g'ri id (`j-vim-thalamus-...`) → bo'sh tanlov + isolate
   → qora ekran; id'larni `parts.json`dan tekshiring (`j-vim-left`).
9. Brauzer pane yashirin (fonda) bo'lsa `requestAnimationFrame` ishlamaydi —
   `setState` qo'llanmaydi, `mesh.visible` eski qoladi. JS bilan tekshirishdan
   oldin `screenshot` oling (tab oldinga chiqadi) yoki headless ishlating.
10. NITRC'dagi "ochiq" atlaslar (Brainstem Navigator, USC brainstem
    pathways) litsenziyasi "may not distribute ... derived" — yuklashdan
    OLDIN agreement sahifasini o'qing (`curl` zip o'rniga HTML qaytaradi).
11. SUIT: README CC BY, LICENSE fayli CC BY-NC 3.0 — fayl ustun.
12. `shot.mjs --setup`da `selectParts(ids, null)` Inspector'ni OCHMAYDI —
    `focus` shart: `{kind:'part', id}` yoki `{kind:'concept', id}`; qatlam
    yuklanishini kutish uchun `setTimeout(..., 9000)` + `--wait 16000`.
13. Tomonga xos konsept (`white-matter-of-left-temporal-lobe`) `uz` nomiga
    "Chap" yozilmaydi — `sidedName()` o'zi qo'shadi ("Chap chap …" xatosi).
14. `src/data/levels.ts` `index.ts`dan import qiladi; `index.ts` uni QAYTA
    EKSPORT qilsa aylanma import hosil bo'ladi va brauzerda "Cannot access
    'LEAF_PARTS' before initialization" beradi (tsc buni USHLAMAYDI — faqat
    runtime'da chiqadi). Sabab: ESM import hoisting — bir modulning barcha
    `import`/`export...from` satrlari, hatto fayl OXIRIDA yozilgan bo'lsa
    ham, o'sha modul tanasidagi HECH BIR kod bajarilishidan OLDIN
    bajariladi. Qoida: bitta yo'nalishli bog'liqlik saqlang (levels.ts →
    index.ts, hech qachon aksincha); UI komponentlari kerak bo'lsa
    levels.ts'dan to'g'ridan-to'g'ri import qilsin.
15. Python `open(p,'w').write(open(p).read())` — 'w' faylni OLDIN bo'shatadi,
    keyin bo'sh o'qiladi → fayl yo'qoladi (BrainScene.ts shunday o'chdi, git
    bilan tiklandi). Patchlarni `/tmp/p.py` faylga yozing, matnli o'zgartirishda
    uch qo'shtirnoq (`"""`) ishlating — ichida `'` va `"` aralash bo'ladi.
16. NCBI Bookshelf (StatPearls) curl/WebFetch'ga reCAPTCHA qaytaradi — HTTP 200
    havola to'g'riligini isbotlamaydi. NBK raqamini WebSearch bilan sarlavhaga
    solishtiring. 2026-10-02 da topildi: Medulla = NBK551589, Midbrain =
    NBK551509, Pons = NBK560589, Brainstem = NBK544297 (oldingi
    `brainstem.json`dagi 551684/551599/535392 NOTO'G'RI edi — tuzatildi).
    DOI'larni Crossref sarlavhasi bilan tekshiring (HTTP 200 emas).
    ENG ISHONCHLI YO'L (2026-10-09): NCBI eutils captchasiz ishlaydi —
    `esearch.fcgi?db=books&retmode=json&term="<sarlavha>"[Title]` →
    `esummary.fcgi?db=books&id=…` → `accessionid` (NBK…). Shunday topildi:
    Purves "Modulation of Movement by the Basal Ganglia" = NBK10868 (taxmin
    qilingan 10865 noto'g'ri edi), StatPearls Basal Ganglia = NBK537141,
    Internal Capsule = NBK542181.
17. Sxema raqamlari ustma-ust tushsa (yadro tutam ichida) — `at: [x, y]`
    bilan siljiting (2026-10-03 dan `badgePositions` qolganini o'zi
    itaradi). Chizish tartibi endi `items` tartibi EMAS: to'ldirilgan
    shakllar maydoni bo'yicha kattadan kichikka (`itemArea`), chiziqlar
    ulardan oldin.
18. `npx prettier --write` loyihada konfiguratsiyasiz ishlasa standart
    uslub (nuqtali vergul, 80 ustun) butun faylni qayta formatlaydi. Loyiha
    uslubi: `npx prettier --no-semi --single-quote --print-width 180`.
19. Atlas kesimi (`atlasSlice`) qiyshiq tekislik bo'lgani uchun o'rta miya
    darajasida pulvinar va gipotalamus ham kesimga tushadi — bu xato emas
    (haqiqiy oblique kesim), oyna faqat daraja konturi meshlari + 5 mm.
20. Bash'da `cat > fayl` (heredoc'siz) stdin kutib osilib qoladi — 2 daqiqa
    timeout. Patch skriptlarini Write vositasi bilan yozing.
21. Yangi sxema chizishdan OLDIN atlas meshlarini shu tekislikda kesib
    o'lchang (trimesh `mesh.section`, `pipeline/.venv`), keyin mm'da
    chizing — ko'z bilan chizilgan proporsiyalar Atlas (MNI) ko'rinishi
    bilan mos kelmaydi.
22. three.js: `material.side` shader dasturi kalitining qismi — uni
    o'zgartirgach `material.needsUpdate = true` SHART, aks holda eski dastur
    ishlatiladi (darslarda xira qismlar butunlay noshaffof chiqdi).
23. `raycaster.firstHitOnly = true` + clip tekislik: kesilgan meshning
    birinchi kesishuvi olib tashlangan yarmida bo'ladi → rad etiladi, uning
    ko'rinib turgan kesim yuzasi tekshirilmaydi → hover ORTDAGI tuzilmani
    nomlaydi (2026-10-09: medial yuzada 33 % xato — qadoqsimon tana/septum
    "o'ng yon qorincha", III qorincha "talamus"). Kesim faol bo'lsa
    `firstHitOnly = false`. Tekshiruv: `scripts/audit-pick.mjs`.
24. Dock ichidagi `grid auto-fill` — dock paneli kengligini mazmunga qarab
    qisqartiradi, auto-fill esa doim minimal ustun oladi (2 ustun, baland
    panel). To'rga aniq `width: min(...)` bering. Belgilar/yorliqlarni
    `nowrap` qilsangiz inglizcha (uzunroq) matnda kartadan chiqib qo'shni
    kartaga minadi — har doim EN va UZ da suratga oling.

## AG-1 — parcellation ta'riflari (2026-11-22)
Antigravity: `src/data/content/{desikan,jhu,destrieux,glasser}.json` (35+27+74+179 konsept, 626 qism), `content/index.ts` ga ulandi. Claude tekshirdi (id'lar parts.json bilan to'liq mos, Crossref DOI'lar, audit-lesions 0, audit-pick 0) va birlashtirdi (`616d941`). Buzuq Wikipedia havolasi tuzatildi.

## CL-2 (2026-11-22): AI panel joylashuvi, look_at_screen, AI-6 tadqiqoti
- `src/index.css` "CL-2": `--ai-w`; ≥1560 px (yoki ≥1100 px va yon panel yopiq) kartalar AI panelning chapiga suriladi va markaz `--free-r` bilan
  ergashadi; torroqda AI ochiq paytda kartalar yashirinadi; telefonda pastki varaq.
- `look_at_screen` (`src/ai/tools.ts`): `capturePlate()` yoki `sceneSnapshot(1024)`; tool natijasi matn, surat `useAI` sikli
  orqali keyingi user xabari (`images`) bo'lib ketadi; `gemini.ts`/`anthropic.ts` uni tool natijalari bilan bitta user xabariga birlashtiradi.
  Mock: "ekranga qara" / "look at screen". Surat keyingi xabarlarda qayta yuborilmaydi (mavjud mexanizm).
- AI-6 (SIWC): ochiq manbali yo'l `dynamic_agent_client` + PKCE + faqat `http://127.0.0.1:<port>/auth/callback`, tokenlar mahalliy faylda;
  scope `offline_access resource.invoke chatgpt.tokens.use.direct`; inference `POST /v1/responses` (`store:false`, `stream:true`).
  Statik GitHub Pages klienti hujjatlashtirilmagan (https redirect, CORS, brauzer saqlash) — OpenAI'dan so'rash kerak.

## CL-6 — plastinka ko'ruvchisida rasm kattaroq, kursor javobi tez (2026-11-22)

Gipotezalar o'lchandi (headless, 1280×720, Mc "Real kesim", CDP tracing): (1) `backdrop-filter` — o'chirilganda farq shovqin ichida
(RunTask 72→66–73); karta baribir ~93% shaffofmas, ya'ni blur hech narsa ko'rsatmas edi; (2) sahna sikli — `BrainScene` faqat `dirty` bo'lsa
render qiladi: viewer ochiqligida WebGL render 0/50 (rAF qaytarilishi arzon); (3) `stroke-dasharray` — o'chirilganda farq yo'q;
(4) hover SVG qayta chizilishi PERF-1 da tuzatilgan (4.5 ms). Asosiy sabab — joy: rasm 410×299 px (karta balandligining 44%).
Tuzatish: `.sv-bar` (tablar + chiplar bir qatorda), izohlar ⓘ qalqib chiquvchida (`sv-hint-pop`), "≈ B5" belgisi (stand-in), afsona faqat
sxemada, `AtlasSliceView` vertikal hoshiya 0.034 (yon 0.07 — o'q so'zlari uchun), manba satri rasm ustida; blur olib tashlandi,
`.as-region`/`.sv-item` opacity `transition` olib tashlandi (hover darhol), `BrainScene.animate` `sectionId` bo'lsa kadrni o'tkazib yuboradi.
`scripts/perf-real.mjs --trace` — GPUTask/RunTask/Paint/WebGL render soni. Natija: rasm Mc 427, B4 416, K3 433 px (62/61/63%);
hover RunTask 72→45 ms. QOLDI: foydalanuvchi real GPU'li brauzerida Performance yozuvi bilan tasdiqlashi; zoom g'ildiragida
qayta rasterlash (headless GPUTask 20 ms) — real GPU'da o'lchash kerak.

## AG-3 (2026-11-22): Draco meshlar va deploy (Antigravity, Claude tekshirdi)
- `pipeline/tools/draco_meshes.py` (DracoPy, qb 14, nqb 10, cl 7): 196.21 MB → 21.04 MB; `--tar` Release arxivi.
- `src/scene/loader.ts`: `DRACOLoader` (`public/draco/` — three.js gltf dekoderi), `VITE_MESH_BASE`; siqilgan va siqilmagan GLB birdek.
- `deploy.yml`: `vars.VITE_MESH_BASE` bo'lmasa `meshes-v1` Release'dan `meshes-draco.tar.gz` → `public/meshes` → Pages (bir origin).
- Sinash: Draco meshlarni vaqtincha `public/_draco_tmp/` ga qo'yib `VITE_MESH_BASE=/_draco_tmp/ npx vite --port 3021`, keyin
  `NA_URL=http://localhost:3021/ node scripts/audit-pick.mjs` (production preview'da `__atlas` yo'q).
- Ochiq: `meshes-v1` Release; kod litsenziyasi (`LICENSE` fayli yo'q).

## CL-3 — 5.1 yopildi (2026-11-22)

`audit-sections.mjs --coverage`: hamma 22 plastinkada egasiz 0.0% (T2 ✅ 2026-11-16 dan keyin boshqa plastinkalarda ham, zamin/hudud
hisobga olinganda); zamin ulushi 25–75% — haqiqiy to'qima (tegmentum, yarim shar oq moddasi, hypo-grey, miyacha oq moddasi), uni "bo'linma"ga
aylantirish anatomik xato bo'lardi. `--min 0.15` da haqiqiy tirqish-ustma-ustliklar: U3 vn×icp (vn ichki nuqtalari o'ngga), O3 inc
(PAG'dan tashqariga), B4 gpi (GPe medial chegarasidan chap), B5 ic-g (ic-al ostidan). Ataylab qolganlar: ichma-ich yadrolar va B1 striatal
ko'priklari. Tekshirildi: audit (`--min 0.15`, `--coverage`), audit-lesions 0, audit-pick 0, tsc, B4 sxema surati.


## AG-5 birlashtirildi (2026-11-22)

`ag/AG-5` (200 ikki tilli viktorina savoli, `src/data/quiz/*.json`) tekshirildi va birlashtirildi. Tasdiqlandi: sxema/ref/plate 0 xato, 47 manba
Crossref + eutils bilan mos. Tuzatildi: ikki noto'g'ri Purves NBK ID (savollarda va eski `gross-brain.json` da). Qoldi (AG-5b): to'g'ri javob 83%
savolda eng uzun, ishonarsiz distraktorlar, 57 savolda kod identifikatorlari. Ma'lumot CL-4 UI ulanmaguncha faol emas.

## CL-4 — mavzu viktorinasi + Anki (2026-11-22)

- `src/quiz/engine.ts`: `loadBank` (`import.meta.glob`, mavzu bo'yicha bo'lak), `rng` (mulberry32, urug'li), `toCard` (variantlar aralashadi, to'g'ri indeks
  qayta hisoblanadi), Leitner qutilari 0–3 (dam olish 0/1/3/7 kun; xato → 0, to'g'ri → +1), `pickDeck` (`mixed`: yangi → muddati kelgan → qolgani;
  `weak`: xato qilingan va qutisi <2, eng ko'p xato birinchi), `summarise` (daraja bo'yicha, kalibratsiya: ishonchli/ishonchsiz aniqlik, zaif `refs`),
  holat `localStorage` `na:quiz`.
- `src/ui/QuizPanel.tsx`: sozlash (daraja, soni, rejim) → savol (1–4 tugma, Enter, Esc; "Ishonchim komil"; izoh + manbalar; "3D da ko'rsat" — oyna yashirinadi,
  "Viktorinaga qaytish" tugmasi; "Plastinkada ko'rsat" — ustida ochiladi, Esc avval plastinkani yopadi) → natija (ball, daraja, kalibratsiya, zaif tuzilmalar,
  "Xatolarni qayta", Anki: xatolar/hammasi). Kirish: O'rganish tabi, har mavzu ostida "Viktorina" kartasi (`topic-quiz`).
- `src/quiz/anki.ts`: `ankiText`/`downloadAnki` (`#tags column:3`); AIPanel kartalari ham shuni ishlatadi.
- PhD/neyroxirurg qatlami: ekspert daraja klinik lokalizatsiya keyslari, kalibratsiya (xavfli "ishonchli xato"), takrorlash oraliqlari.
- Tekshirildi: engine skripti (bir urug' = bir deck, weak/Leitner, variant o'rni taqsimoti, Anki matni), UI (qora va yorug' rejim, 3D/plastinka), tsc, build,
  audit-lesions 0, audit-pick 0. Tekshirilmadi: telefon kengligi, foydalanuvchi o'z brauzerida. Savollar sifati — AG-5b.

## R2 — burmalardagi soyalar (2026-11-22)

SSAO (three GTAOPass, alohida chunk). Frame odatdagidek (`renderer.render`) chiziladi, so'ng `gtaoMap` (depth+normal dan, 24 namuna, denoise)
`CustomBlending` (Zero, SrcColor) bilan ustiga ko'paytiriladi — EffectComposer/OutputPass ishlatilmadi: u fonni ham ton egri chizig'idan o'tkazib
yoritib yuborardi (sinab ko'rildi). Radius 4 mm (burma kengligi 2–6 mm). `aoWanted`: model yig'ilgan, kamera 220 ms tinch, kesim/tarqatish/peel/ajratish/dars/
plastinka ko'ruvchisi yo'q (AO o'tishi har meshni qattiq va kesilmagan deb ko'radi). Kalit (kamera+ko'rinish) o'zgarmasa AO qayta hisoblanmaydi.
Store `ao` (`na:ao`), menyu «Burmalardagi soyalar». Rad etilgan yo'l — vertexga pishirish (BVH, 1.0M vertex; qo'shni qismlar tutashgani uchun tarqatishda xato).
QOLDI: haqiqiy GPU'da kadr vaqti; telefonda sinov; LG-3.

## LG-3 — harakat: prujina fizikasi (2026-11-22)

Namuna video Desktop'da topilmadi, shuning uchun kadrma-kadr solishtirish o'rniga iOS prujina modeli (`spring(response, dampingFraction)`) bo'yicha:
`scripts/gen-spring.mjs` → CSS `linear()` (36 nuqta) + o'rnashish vaqti. Tokenlar `--lg-glide` (0.34/0.78, overshoot 2 %, 0.43 s) va `--lg-spring`
(0.30/0.62, 8.4 %, 0.48 s), `--lg-*-t` davomiylik. `useLens.ts`: sayohatda squash & stretch (WAAPI, ≤1.34× yo'l bo'ylab, 0.58× ko'ndalang),
sudralganda tezlikka qarab cho'zilish. Menyu, dars kartasi, AI panel, plastinka/viktorina kartasi — prujina + xiralikdan paydo bo'lish
(katta kartalarda blur yo'q: SVG qimmat). Tekshiruv: WAAPI `currentTime` bilan deterministik namuna (headless'da real vaqtli rAF kadr tashlaydi):
71 px siljish, overshoot 2.0 %, cho'zilish 1.24× @100 ms, 430 ms da tinadi. QOLDI: haqiqiy qurilmada his qilish, video bilan solishtirish.
## HT-1 — qo'l bilan boshqarish, Mac kamerasi (2026-11-22)

Foydalanuvchi: operatsiyalarni vizual ko'rish g'oyasi → "qo'lga nimadir kiyib, interaktiv, inson omili" → uskuna faqat Mac
kamerasi → "VR'dek, lekin ekranda, qo'l ekranda chiroyli ko'rinib tursin". Reja PLAN 5.8 (HT-1…OP-5). Ish boshqa sessiya
(R2, `BrainScene.ts`) bilan to'qnashmasligi uchun alohida worktree'da (`../neuro-atlas-hands`, branch `hands/HT-1`, port 3021).

- `@mediapipe/tasks-vision@1.2.3` (Apache-2.0) — `HandLandmarker`, VIDEO rejimi, 2 qo'l, GPU (xato bo'lsa CPU). WASM
  `?url` importi bilan bundle'dan, model `public/models/hand_landmarker.task` (7.8 MB, float16, Apache-2.0) — hech narsa
  uchinchi tomondan yuklanmaydi, kadrlar brauzerdan chiqmaydi. Kamera so'rovi modeldan OLDIN (rad etilsa hech narsa yuklanmaydi).
- `src/hands/`: `tracker.ts` (kamera), `oneEuro.ts` (One Euro filtri, Casiez 2012: tasvir 1.4/0.04, world 1.0/0.6),
  `mapping.ts` (ko'zgu + "cover" + `REACH_GAIN` 1.3 — kadr chetiga qo'l yetmaydi), `rig.ts` (alohida shaffof canvas va kamera:
  world landmark → shakl, tasvir → joy, kaft o'lchami → chuqurlik; kapsula+shar+kaft yelpig'i; shisha shaderi: fresnel chet,
  chimdishda tillarang, bilakka qarab so'nish; avval faqat depth, keyin rang — ustma-ust tushgan naychalar chok bermaydi;
  `HAND_SCALE` 0.85), `engine.ts` (imo-ishoralar), `useHands.ts` (store, dev'da `__hands`), `HandsLayer.tsx` (canvas, kursor
  halqasi + nom, to'lqin, HUD), `strings.ts` (uz/en, umumiy jadvalga tegmaslik uchun alohida), `synth.ts` (sintetik qo'l).
- Imo-ishoralar: chimdish = bosh va ko'rsatkich uchlari masofasi / kaft uzunligi (world, masshtabsiz), gisterezis 0.30/0.46;
  ochiq qo'l → ko'rsatkich uchi ostidagi tuzilma hover; chimdish+surish → `orbitBy` (sichqoncha bilan bir xil sezgirlik,
  16 px dan keyin boshlanadi, qo'yib yuborilgach inersiya); tez chimdish (< 380 ms, < 16 px) → `externalTap` (dars rejimida
  ham to'g'ri ishlaydi — `onSelect` orqali); ikki qo'l chimdishi → `dollyBy` (kadrga 0.88–1.14 bilan cheklangan).
- `BrainScene`: yangi ochiq API (`externalHover`, `externalTap`, `orbitBy`, `dollyBy`, `hostElement`), `src/scene/sceneRef.ts`
  (SceneView o'rnatadi). Menyu: "boshqa" → "Qo'l bilan boshqarish (kamera)". Kamera tab yashirilganda to'xtaydi.
- Tekshiruv: `node scripts/shot-hands.mjs <papka>` (sintetik: 8 tekshiruv — ko'rsatish/hover, burash, tanlash, zoom,
  chiqib ketish) va `--camera` (Chrome soxta kamerasi: WASM + model + GPU delegati ishga tushadi). Headless WebGL ≈ 1.5 kadr/s —
  skript vaqtni emas, `engine.ticks` ni kutadi; tez chimdish oynasi testda `engine.tapMs` bilan kengaytiriladi.
  Qora va yorug' rejim, uz/en screenshot. Tekshirilmadi: haqiqiy qo'l bilan (foydalanuvchi kamerasi), telefon kengligi.

## HP-1 — bosh bilan qarash, "3D oyna" (2026-11-22)

Foydalanuvchi Wraith-VR (Ghost Medical, tizza protezi VR simulyatori) videosini ko'rsatib "shu darajaga chiqa olamizmi, VR
uskunasi yo'q, aylanma yo'l bilan" deb so'radi. Aylanma yo'llar PLAN 5.8 da; birinchisi — head-coupled perspective (Johnny Lee
Wii, 2007; off-axis proyeksiya — Kooima "Generalized Perspective Projection").

- Yuz: MediaPipe `FaceDetector` (BlazeFace short range, 230 KB, Apache-2.0, `public/models/`) — ko'zlar o'rtasi + ko'zlar
  orasidagi masofa (yaqinlik). Landmarker emas: 6 nuqta yetarli va ancha yengil. `CameraTracker` endi `wantHands`/`wantFace`
  bilan har modelni birinchi kerak bo'lganda yuklaydi; bitta kamera ikkala funksiyaga xizmat qiladi.
- `BrainScene.setEye({x,y,z} | null)` + `withEye(fn)`: joriy frustumni matritsadan o'qiydi (yon panel view offset va zoom
  bilan), nishon orqali tekislik = "oyna"; ko'z kamera fazosida siljiydi, frustum qiyshayadi, oyna chetlari ekranda joyida qoladi.
  Orbit kamera HECH QACHON siljimaydi — ko'z faqat chizish (yorliqlar, markerlar bilan birga) va `pick` atrofida qo'llanadi,
  shuning uchun OrbitControls, fly-to, ramkalash buzilmaydi. Bosh harakatlanayotganda SSAO kutadi (`eyeMovingUntil`).
- Engine: One Euro (x,y 0.9/0.8; iod 0.6/0.3), birinchi 15 kadr — "to'g'ri qarash" markazi ("Markazlash" tugmasi qayta oladi),
  `HEAD_GAIN_X` 3 (fizik ≈ 4.5 — kamroq bo'lsa sahna "suzmaydi"), vertikal kamera va ekran aspekti bilan tenglashtirilgan,
  yaqinlik `HEAD_GAIN_Z` 0.7; yuz yo'qolsa ko'rinish markazga silliq qaytadi. HUD'da kuch slayderi (`na:head-gain`).
- Store: `hands` va `head` mustaqil (`setFeature`), kamera ikkalasi o'chsa to'xtaydi; `session` — hammasi o'chib qayta yoqilsa
  dvigatel qayta quriladi (avval holat "ishga tushmoqda" da qotib qolardi). Menyu: "Bosh bilan qarash (3D oyna)".
- Tekshiruv (`scripts/shot-hands.mjs`): oyna tekisligi 0.00 px siljiydi, 60 mm oldingi nuqta ±21.6 px (boshga qarshi —
  to'g'ri yo'nalish), markazga qaytish 0.00 px, orbit kamera siljimaydi, yaqinlashganda chuqurlik o'sadi; `--camera` da
  ikkala model ishlaydi. Tekshirilmadi: haqiqiy yuz bilan (foydalanuvchi), effekt kuchining qulayligi.

## HT-1 + HP-1 — kamera bilan boshqarish, saqlangan (2026-11-22/23)

Neyroxirurgik simulyator g'oyasi (PLAN 5.8) bo'yicha birinchi ikki qatlam `hands/HT-1` branchida tayyorlandi: qo'l bilan
boshqarish (MediaPipe, 3D shisha qo'llar, imo-ishoralar) va bosh bilan qarash (BlazeFace → off-axis "3D oyna"). Headless'da
13/13 tekshiruv o'tdi, `audit-pick` 0; haqiqiy kamerada sinalmagan. Foydalanuvchi qarori (2026-11-23): master'ga
qo'shilmaydi — avval veb / faqat Mac / faqat iPad taqsimoti (AG-8). To'liq tafsilot branchdagi HISTORY "HT-1", "HP-1" va `docs/HANDS.md`.

## AG-5b + AG-6 birlashtirildi (2026-11-23)

- AG-5b (viktorina sayqali): eng uzun to'g'ri javob 83% → 23% (EN) / 25.5% (UZ), o'rtacha nisbat 0.98; kod nomlari olib tashlandi;
  javob/refs/plate/manbalar o'zgarmagan (mustaqil skript bilan tasdiqlandi). 6 tasodifiy savol anatomik tekshirildi.
- AG-6 (`docs/research/app-store.md`): ilova 100% bepul bo'lishi shart (NC qatlamlar); App Store'dan oldin kerak — AI uchun aniq
  rozilik oynasi (Guideline 5.1.2(i) "including with third-party AI", so'zma-so'z tasdiqlandi), tibbiy ogohlantirish (1.4.1),
  JHU uchun `susumu@mri.jhu.edu` dan yozma ruxsat (FSL notijorat sharti), HCP majburiy minnatdorchilik matni, FreeSurfer Part B
  prefiksi, CC-SA + FairPlay DRM uchun DRM'siz parallel tarqatish. iPad WebContent/GPU Jetsam raqamlari — taxmin, A1 da o'lchanadi.

## SX-1 — virtual operatsiya xonasi (2026-11-23, `sx/main`)

"Boshqa" menyusida **Operatsiya xonasi** (`src/or/`): protsedurali xona haqiqiy millimetrlarda (stol 620 × 1950 mm, pol plitkasi 600,
devor 300, stol yon chizig'ida har 100 mm da belgi), operatsiya stoli, steril qoplama, Mayo stoli, anesteziya aravachasi (DEMO
monitor), Mayfield turidagi bosh ushlagich (3 ta pin: 1 + 2, yarim halqa, ustun), shipdagi chiroq (SpotLight + ko'rinadigan konus).
- **Atlas koordinatalari o'zgarmaydi:** xona `T.Group` (rotation.x = +90°): xonaning "yuqori" o'qi = bemorning old o'qi (supin).
  Miya meshlari, tanlash, BVH, keyingi SX lar (asbob, burg'u) atlas (MNI→sahna) koordinatasida ishlaydi. Kamera `up = (0,0,1)`
  (`BrainScene.setUp`: OrbitControls `_quat` ni qayta hisoblaydi; `orbitBy` ham unga bo'ysunadi).
- **Bosh terisi suyakdan** (`scalp.ts`): bosh markazidan har yo'nalishda suyakning eng tashqi radiusi (144 × 84 to'r), dilatatsiya +
  4 marta silliqlash, + 6 mm yumshoq to'qima, so'ng bo'yinga loft. Tekshiruv: 3177 suyak uchi terining ichida (eng kichik zaxira
  5.3 mm, tashqarida 0), normallar tashqariga (1180/1181). Yuz soddalashtirilgan (burun silliq bo'rtma, ko'z kosalari yo'q).
- **Qatlamlar:** Teri | Shaffof (teri 20% + suyak) | Suyak | Miya (`visible` tizimlariga `skull` qo'shiladi/olinadi).
- **Kamera presetlari:** Jarroh (FOV 40°, ≈ 650 mm), Mikroskop (FOV 9°, o'ng frontal qavariq, Kocher hududi, aylana maydon
  vinyetkasi), Erkin. HP-1 "3D oyna" xonada ishlaydi (frustum og'adi, orbit kamera siljimaydi).
- **Yorug'lik:** qora rejim — qorong'i xona, chiroq bilan yoritilgan; yorug' rejim — yorug' xona (`room.setTheme`).
  Atlasning o'z yorug'liklari, zamini va SSAO i vaqtincha o'chadi (`BrainScene.setOrMode`).
- **Chizg'ich (PhD):** ikki marta bosish → to'g'ri masofa mm da (3D da sprite yorlig'i), uchlari MNI koordinatasida,
  "CSV nusxa". Sichqoncha va qo'l (`externalTap`) bilan ham ishlaydi (`BrainScene.tapOverride`).
- **Atlasga qaytganda holat aynan tiklanadi:** kamera (pos/target/up/fov/near/far, masofa va qutb chegaralari), `explode/peel/
  isolate/cutaway/autoRotate/sidebar/visible`, muhit yorug'ligi. Xatolik topilgan edi: xonaga kirganda `explode → 0` atlasning
  o'z qayta kadrlashini ishga tushirib, xona kamerasini surib yuborardi (va chiqishda ham): endi OR yoqiqligida kadrlash o'chiq,
  `explode/peel` ikki yo'nalishda ham bir zumda qo'yiladi (`setOrMode(on, settle)`).
- **Ta'lim ogohlantirishi** pastda doim turadi; "draws/s" ko'rsatkichi panelda (Mac'da qo'l + bosh yoqilgan holda o'qiladi).
- Tekshiruv: `NA_URL=http://localhost:3021/ node scripts/shot-or.mjs /tmp/sx-or` — 20 sonli tekshiruv ✓ (kirish, kamera up,
  teri o'lchami va suyakni o'rashi, stol relslari 644 mm, chizg'ich, mikroskop FOV, bosh oynasi, to'liq tiklanish) + 12 screenshot
  (jarroh / shaffof / suyak / miya / mikroskop, qora va yorug'). `audit-pick` diff 0, `audit-lesions` 0, `shot-hands` 13/13.
- **Tekshirilmadi:** haqiqiy kamera bilan; Mac'dagi FPS (headless dasturiy WebGL ≈ 1 kadr/s — faqat pastki chegara); real soyalar
  (hozir SpotLight soyasiz, konus faqat vizual); telefon maketi. Assetlar protsedurali: AG-11 dan keyin almashtiriladi.
- Keyingi: SX-2 (asbob dvigateli: zond/kateter/burg'u, `three-mesh-bvh` masofasi, to'qnashuv, titrash).

## SX-2 — asbob dvigateli (2026-11-23, `sx/main`)

Operatsiya xonasi panelida **Asbob**: Zond | Kateter | Burg'u (protsedurali, uchi = boshlanish nuqtasi, mm masshtabda; kateter 2.7 mm
tashqi diametr, har 10 mm da chuqurlik belgisi). `src/or/tools/`: `engine.ts` (`ToolEngine`), `models.ts`, `useTool.ts`, `ToolPanel.tsx`
(panel + HUD), `handBridge.ts`.
- **Kiritish qatlami manbaga qaramaydi:** `ToolEngine.setInput(tip, dir)` (sahna mm). Manbalar: sichqoncha (ko'rsatkich ostidagi sirt
  nuqtasi, `BrainScene.pickPoint` endi normal va nur yo'nalishini ham qaytaradi), g'ildirak / ikki barmoq — uchini ichkariga suradi
  (chuqurlik −20…120 mm; atlasning o'z g'ildirak ishlovchisi surish qiladi, shuning uchun bizniki `host` ota-elementida capture'da,
  pinch = Ctrl zoom, Shift surish saqlanadi), bosish — qotirish/bo'shatish. Qo'l: ochiq = ko'rsatish, chimdish = ushlash (nur qotadi,
  qo'lni pastga siljitish 0.25 mm/px kiritadi); asbob yoqiqligida `HandsEngine` kamerani aylantirmaydi (`handBridge.handTool`),
  ikki qo'l zoomi saqlanadi.
- **Masofa:** `three-mesh-bvh` `closestPointToPoint` atlas meshlarining o'zida (yuklangan barcha tuzilmalar + bosh terisi), qutilar bo'yicha
  qirqish; eng yaqin sirt, eng yaqin tomir/nerv, terigacha ishorali masofa (manfiy = chuqurlik). "Ichida" — yopiq meshda nur-juftlik testi
  (qattiq burchakli bir nur, birinchi urilgan yuz teskari bo'lsa ichkarida).
- **To'qnashuv:** tomir/nerv yuzasigacha < 1 mm = TEGDI (bitta `hazard` hodisasi), tuzilmaga kirish/chiqish `enter`/`exit` hodisalari
  (chuqurlik bilan). HUD: pastda katta mm raqami va nomi; < 5 mm sariq, tegsa qizil chekka pulsi (`prefers-reduced-motion` hurmat qilinadi);
  Gamepad `vibrationActuator` titrashi yaqinlikka qarab (gamepad yo'q bo'lsa faqat vizual).
- **PhD:** uch traektoriyasi (≥ 0.2 mm va ≥ 50 ms siljishda nuqta): yo'l uzunligi, eng chuqur nuqta, tomir/nervga eng yaqin masofa,
  CSV (MNI mm; `t_s,x_mni,y_mni,z_mni,skin_mm,hazard_mm`) — SX-3 baholash (yo'l samaradorligi, titrash RMS) shundan hisoblanadi.
- Chizg'ich va asbob bir-birini o'chiradi (ikkalasi ham bosishni ishlatadi).
- Tekshiruv: `NA_URL=http://localhost:3021/ node scripts/shot-tools.mjs /tmp/sx-tools` — masofa brute-force bilan (xato ≈ 1e-15 mm,
  chegara 0.5), ichida/tashqarida (60/60 yuz, normallar tashqariga), bitta kirish/chiqish hodisasi, arteriya uchida TEGDI, sichqoncha va
  qo'l bir xil uchni beradi (Δ 0), g'ildirak 20.000 mm, chimdish 10 mm, qotirish, 40 mm yo'l → 40.00 mm, CSV MNI, bir harakat 0.3 ms
  (headless CPU), xonadan chiqqanda asbob olib tashlanadi. `shot-or` 20/20, `shot-hands` 13/13, `audit-pick` 0, `audit-lesions` 0.
- **Tekshirilmadi:** haqiqiy kamera bilan qo'l (chimdish chuqurligi barmoq-ekran bo'yicha, kameraga yaqinlik bo'yicha emas), haqiqiy
  gamepad titrashi, Mac'da kadr byudjeti. Burg'u hozircha faqat ko'rinish (kesish SX-4 da). "Ichida" testi nomanifold meshlarda adashishi mumkin.
- Keyingi: SX-3 (EVD: Kocher nuqtasi, qadamlar, baholash; AG-9 va AG-12 hujjatlari kerak — taxtani tekshiring).

## SX-3 — EVD mantig'i (2026-11-24, sx/main)

Kod: `src/or/evd/` — `params.ts` (sonlar, har birida manba), `kocher.ts` (koronar chokni meshlardan topish: frontal suyak
cho'qqilari o'ng tepa suyakka < 2 mm; lateral 28 mm da mahalliy chiziqli moslash; +15 mm oldinga; vertikal nur bilan tashqi
plastinkaga tushirish; ideal yo'nalish = kirish → Monro), `score.ts` (titrash RMS 4–12 Hz, Kakarla, 8 metrika, ballar,
chegaralar), `session.ts` (9 qadam holat mashinasi, tartib xatolari, urinishlar, to'qnashuvlar, CSF, hisobot),
`world.ts` (`EvdWorld` — atlas meshlari BVH ustida). Tekshiruv: `NA_URL=… node scripts/shot-evd.mjs <papka>` (31 ✓).

Real mesh natijalari: kirish (28.0, 54.8, 57.4), suyakdan qorinchaga 59 mm, Monro gacha 80.5 mm; Ghajar normali ideal
yo'nalishdan 10.9° farq qiladi.

Qarorlar (AG-9 hujjatidan ONGLI chetga chiqishlar):
1. **Chuqurlik** adabiyot oynasi (55–65 mm) bilan emas, atlasning o'z ideal chuqurligidan og'ish (≤5 / ≤10 mm) bilan
   baholanadi: atlas boshi kattaroq (kirish→Monro 80 mm), aks holda ideal o'tish ham 1 ball olardi.
2. **Kakarla 1** — asl Kakarla bo'yicha: ipsilateral frontal shox yoki uchinchi qorincha; hujjatdagi "Monro ≤ 10 mm" sharti
   alohida "Monro masofasi" metrikasiga ko'chirildi. Yo'l xavflari (kaudat, tomir) darajaga emas, `collisions` va
   umumiy ball chegarasiga (cap) kiradi.
3. Qorincha ichida qattiq xavf (kaudat, fornix) hisoblanmaydi: atlas meshlari qorincha bilan ustma-ust tushadi (kaudat
   yo'lda 62–72 mm da, fornix 76–80 mm da).
4. Oddiy ideal yo'lda ham 3 mm dan yaqin tomirlar (ichki miya venasi 1.9 mm) bor → "yaqinlik" ogohlantirishi, to'qnashuv emas
   (collisions bahosi 3). Bu atlas anatomiyasi, xato emas.

Tekshirilmadi / ochiq: haqiqiy kamera va geympad bilan; chap tomon (`side: 'left'`) kodi bor, lekin sinovdan o'tmagan;
suyak SX-4 gacha teshiksiz o'tiladi (asbob suyak bilan to'qnashmaydi); daraja 3 (slit/siljish) geometriyasi yo'q;
UI (EvdPanel) va `sceneWorld` ni ToolEngine bilan ulash AG-15 + keyingi qadam.

## SX-4 — Suyakni burg'ulash (voksel dvigateli), 2026-11-24

`src/or/drill/`: `volume.ts` (BoneVolume), `mesher.ts` (surface nets), `session.ts` (DrillSession), `boneWorld.ts` (atlas meshlari → `BoneSource`),
`view.ts` (DrillMeshView, bo'lak-bo'lak mesh). Sinov: `node scripts/shot-drill.mjs <papka>` (21 ✓, `check-all` da "7c").

**Model.** Burg'u joyi atrofida 40 × 40 mm, 28 mm chuqur, 0.5 mm voksel; `sdf` (manfiy = suyak). Burg'u = sfera (R 2 mm), uchi = eng pastki nuqta
(`DrillState.tip`), markazi bir radius orqada. Kesish: `sdf = max(sdf, r − |x − p|)`, olib tashlangan hajm = ishorasi o'zgargan vokselar × h³.
Qatlamlar asl suyakdan (o'zgarmas): tashqi plastinka / diploe / ichki plastinka (har biri ustun qalinligining 20 %, 0.5–1.5 mm), undan keyin dura (1 mm) va miya.
Tezlik: `cutRate × rpm × (0.2 + 0.8·push) ÷ qatlam qattiqligi`; to'xtagan burg'u suyakka kirmaydi (qarshilik ≥ 0.4). Ichki plastinkadan push > 0.6 bilan o'tilsa —
"plunge": uch `lungeMm` (3 mm gacha) oldinga otiladi, `pastBoneMm` shuni o'lchaydi; oldin `plunge-warning` (ichki plastinkada < 1 mm qolganda).

**Muhim topilma (atlas).** BodyParts3D suyaklari qattiq jism emas, **juft yupqa qatlam** (tashqi va ichki sirt, har biri 2 ta ustma-ust yuza, enter/exit/exit/enter).
Shuning uchun `sceneBone` ray urilishlarini 0.15 mm ichida bitta sirtga birlashtiradi va **juftlik (parity)** bo'yicha suyak oraliqlarini oladi (1–2-sirt = suyak).
Yo'nalish normaliga ishonilmaydi. Faqat birinchi oraliq (kalvariya) olinadi: chuqurroq oraliq (orbita tomi) boshqa tuzilma.

**Natijalar (Kocher nuqtasi, o'ng).** Suyak qalinligi 6.0 mm (patch bo'yicha 0.15–6.85, o'rtacha 5.5; adabiyotda frontal ≈ 6–7 mm). Sintetik plitada (8 mm)
teshik chuqurligi ±0.25 mm, kengligi 4.0 mm. Tick CPU p95 0.2 ms, kesish + remesh p95 ≤ 1 ms (byudjet 8 ms, headless CPU). Mesh bo'laklar chegarasida yopiq (ochiq qirra 0).
PhD: `thicknessMap()` (qalinlik xaritasi: min / o'rtacha / maks / qoplam).

**Ongli qarorlar.** Burg'u sferik (burr), perforator / kraniotom emas (SX-7). Qatlam nisbati (20 %) dizayn qiymati, adabiyot bo'yicha emas.
Dura "membrana" sifatida modellanadi, yirtilishi (`pastBoneMm`) ko'rsatkich, to'qima fizikasi yo'q.

**Sinalmagan.** Haqiqiy kamera / geympad bilan; ToolEngine va ORPanel ga ulanmagan (kiritish → `DrillSession.update`, `DrillMeshView.sync` har kadr);
bosh suyagining boshqa joylari (patch egriligi katta joyda ustunlar qiya); haqiqiy Mac'da kadr byudjeti (faqat headless CPU o'lchandi); suyak mesh'ining asl bo'shlig'i (sinus) hisobga olinmagan.
AG-17 (chang / ovoz / titrash) `DrillState` ni shu sessiyadan oladi.

### SX-4b — burg'u ToolEngine ga ulandi, 2026-11-24

`src/or/drill/rig.ts` (DrillRig), `cutout.ts`, `useDrill.ts`, `DrillPanel.tsx`; `ToolEngine.setTool('drill')` rig yaratadi, `setInput` → `rig.aim`.
Kocher (o'ng) nuqtasida 40 × 40 mm suyak bo'lagi; atlas suyagi shu quti ichida **fragment shader `discard`** bilan olib tashlanadi
(`onBeforeCompile`, `clippingPlanes` ga tegilmaydi), o'rniga kesilgan mesh ko'rinadi. Ishga tushirish: Space (bosib turish) yoki "Burg'u aylanadi", bosim — slayder,
chuqurlik — g'ildirak (mavjud asbob boshqaruvi). Test: `scripts/shot-drill-ui.mjs` (9 ✓, `check-all` "7d"); kadr tsikli sinovda qo'lda (`rig.manual`, 60 Hz qadam), chunki
dasturiy GL bir necha fps beradi. Sinalmagan: real vaqtda sichqoncha bilan (qo'l bilan), boshqa nuqtalar (patch faqat Kocher), qo'l kuzatuvi bilan burg'u, burg'u tovushi/changi (AG-17).

### SX-3b — EVD paneli ORPanel ga ulandi, 2026-11-24

`src/or/evd/link.ts` (EvdLink: sessiya, kateter uchi, belgi, burg'u hodisasi, belgi/Kocher halqasi), `useEvd.ts`; `ORPanel` da "Protsedura: EVD" tugmasi va o'ng tomonda
`.evd-dock` (EvdPanel OR panelini yopmasligi uchun). Oqim: **belgi** — scalp ustida bosish (`tapOverride` → `placeMark`, ustki sirtdan skullga proyeksiya), qizil shar; "laser" bo'lsa yashil Kocher halqasi.
**Burg'u qadami** — SX-4 burg'usi ichki plastinkadan o'tganda (`breakthrough`) avtomatik tasdiqlanadi (qo'lda tasdiqlash ham ishlaydi). **Kateter** — `ToolEngine.query` har harakatda `session.feed`
(scalpDepth = −skinMm, tableDepth sessiya o'zi hisoblaydi). OR dan chiqilsa panel yopiladi.
Topilgan xato: `EvdSession.publish` throttle oxirgi yangilanishni yo'qotardi (panelda CSF ko'rinmay qolardi) → keyingi yangilanish `setTimeout` bilan kechiktirib beriladi.
Test: `scripts/shot-evd-ui.mjs` (12 ✓, `check-all` "7e"): bosish → belgi (xato 8.2 mm), burg'u → qadam, kateter → CSF 59 mm, hisobot, panel yopilishi.
Sinalmagan: real sichqoncha bilan belgi qo'yish; chap tomon; burg'u patchi belgidan emas, doim ideal Kocher nuqtasida (belgi 8 mm gacha farq qilishi mumkin); tarix tabi real mashg'ulotlar bilan.

## SX-6 — DBS mantig'i (OP-2), 2026-11-24

`src/or/dbs/`: `logic.ts` (kirish/chiqish turlari: `DbsData`, `DbsWorld`, `DbsReport`), `params.ts`, `geometry.ts` (AC–PC ramka), `trajectory.ts`, `mer.ts`, `stim.ts`, `score.ts`, `session.ts` (`DbsSession`).
Ma'lumot (nishonlar, MER qatlamlari, nojo'ya ta'sirlar) **inyeksiya** qilinadi: `DbsData` — haqiqiy ma'lumot AG-16 `data.ts` dan keladi; sinov `scripts/dbs-fixture.mjs` (dbs.md 3.2, 3.3, 4.2, 4.3) bilan. Sinov: `scripts/shot-dbs.mjs` (22 ✓, `check-all` "7f"), haqiqiy atlas meshlarida.

**Oqim (7 qadam):** plan (AC/PC belgilash → ramka xatosi, nishon rejasi) → trajectory (kirish nuqtasi, burchaklar, xavfli tuzilmalargacha masofa) → burr (ochiq dura soati, `sealDura`) →
guide (kanula; < 10 mm yuqorida = "too-deep") → mer (mikrodrayv 0.5 mm, +15…−5 mm, Ben-Gun yo'llari, chegara belgilash) → stim (mA) → implant → hisobot (6 metrika + ramka xatosi, CSV qatori, atlaslararo farq).

**Modellar (dizayn, adabiyot raqam bermagan):**
- *Haqiqiy nishon:* STN uchun `j-stn-right` (Julich) markazi; GPi (butun GP markazi nishon emas) va Vim (j-vim butun tuzilma, z = +6.8 vs adabiyot 0) uchun **haqiqiy AC–PC ramkasidagi adabiyot nuqtasi**. Reja o'rtacha diapazon bo'yicha; STN rejasi Julich markazidan 2.1 mm (atlaslararo farq PhD hisobotida).
- *MER haqiqati:* qatlam oynalari rejalangan nishonga nisbatan; yo'l nishondan `miss` mm o'tsa nishon qatlami `√(1−(miss/R)²)` ga qisqaradi (R: STN 3, GPi 4, Vim 2.5 mm), `miss ≥ R` — qatlam yo'q (qo'shni qatlam eshitiladi).
- *Brain shift:* dura ochiq 0.25 mm/min, yopilgach 0.05 mm/min, cheklov 4 mm, yo'nalish orqa-pastki (dbs.md 5: 2–4 mm).
- *Stimulyatsiya:* nojo'ya ta'sir chegarasi = o'rtacha chegara × (d / 6 mm)², d = kontaktdan tuzilma sirtigacha (yuklanmagan tuzilmalar uchun markazgacha); foyda chegarasi = 0.8 mA × (1 + (r/3 mm)²), r = kontaktdan haqiqiy nishongacha. 6 mm atlasda ichki kapsula–STN masofasi bo'yicha kalibrlangan (≈ 3.7 mA, dbs.md 6 "> 3.5 mA").
- *Baho:* dbs.md 6 jadvali (radial ≤ 1.5/2.5, xavfsizlik ≥ 3 mm / kesib o'tish, MER ±0.5/1.0, oyna ≥ 1.5/1.0 mA, yo'llar ≤ 2/3/≥ 4), + AC–PC ramka xatosi (≤ 1/2 mm). Kesib o'tish yoki radial > 2.5 mm → umumiy ≤ 2.0.

**Natijalar (atlasda):** AC–PC 32.0 mm (adabiyot 23–28 — atlas kattaroq); STN rejasi (11.5, −3.0, −4.5); adabiyot burchaklari (65°/20°) bilan chiziq 0 to'qnashuv, eng yaqin: dumli yadro 5.6 mm; qorincha markazi orqali chiziq to'qnashuv; STN MER ketma-ketligi thal → ZI → STN → SNr, oyna 3.5 mm;
ehtiyotkor sessiya (2 yo'l, medial yo'l tanlandi) radial 0.89 mm, 5.0 ball; beparvo (AC/PC 3 mm xato, dura 40 min ochiq, qorincha orqali, 4 yo'l, MER belgisiz) 2.0 (cap). gross↔Julich STN farqi 7.6 mm (dbs.md 3.4 bilan mos).

**Sinalmagan / ochiq:** UI yo'q (ORPanel, 3D elektrod, AG-16 paneli keyin); real AG-16 ma'lumoti bilan; GPi va Vim to'liq sessiyalari (faqat STN sinaldi, GPi/Vim yo'llari fixture bilan MER ketma-ketligigacha emas); chap tomon faqat reja x ishorasi; yuklanmagan tuzilmalar (JHU, Julich) uchun nojo'ya ta'sir masofasi markazdan olinadi (meshlar yuklansa aniqroq); kirish nuqtasi suyakda ekanini tekshirmaydi; `aheadOfCoronalMm` hisoblanmaydi; screenshotlar yo'q (UI yo'q).

### SX-6b — DBS paneli ORPanel ga ulandi, 2026-11-24

AG-16 (`dbs/data.ts`, `merAudio.ts`, `strings.ts`) va AG-17 (`drill/dust.ts`, `drillAudio.ts`) tekshirilib birlashtirildi. SX-6 mantig'i haqiqiy AG-16 ma'lumoti bilan ham o'tadi (`shot-dbs --real`, 22 ✓); farq: `avoid` dagi kapsula/dumli yadro/trakt kesib o'tilishi to'qnashuv emas
(faqat qorincha, tomir, sulkus — dbs.md 6 qator 2); `TrajectoryItem.critical`.
`src/or/dbs/link.ts` (DbsLink), `useDbs.ts`, `DbsPanel.tsx`; ORPanel da "DBS" tugmasi (EVD bilan o'zaro chiqarib tashlaydi), o'ngdagi `.evd-dock`. 7 qadam: AC–PC (yordamli tugma yoki AC/PC ni bosish; tuzilmani bosish markazga snap qiladi),
kirish nuqtasini boshda bosish (teri → suyak ray) va tahlil (burchaklar, masofalar), dura yopish va brain shift, kanula, MER (yo'llar, chuqurlik slayderi, qatlam/chastota/javob, WebAudio, chegara belgilari) + makrostimulyatsiya (mA, foyda, oyna, nojo'ya ta'sirlar), implant va hisobot (CSV nusxa).
3D: sariq chiziq (yo'l), ko'k shar (reja), to'q sariq shar (elektrod uchi). Test: `scripts/shot-dbs-ui.mjs` (16 ✓, "7g"): panel tugmalari, bosish orqali kirish nuqtasi, MER ketma-ketligi, hisobot 5.0.
Sinalmagan: haqiqiy AC/PC ni sichqoncha bilan topish (tuzilmalar odatda yashirin; asosiy yo'l "yordamli"), MER tovushining eshitilishi (headless), 3D da elektrod konturi (faqat nuqta), GPi/Vim ning UI orqali to'liq o'tishi, chap tomon, mobil joylashuv.

### SX-4c — burg'u hissi (AG-17) DrillRig ga ulandi, 2026-11-24

`DrillRig` endi `createDust()` (sahnada `drill-dust` Points), `createDrillAudio()` va `createDrillHaptics()` ni yaratadi: har tick `dust.update`, `audio.update`, `haptics.update`; `DrillSession` hodisalari (start/layer/stall/plunge-warning/breakthrough)
`audio.event` va `haptics.event` ga uzatiladi. Tovush brauzer qoidasi bo'yicha faqat bosishdan keyin: DrillPanel "Tovush" tugmasi → `rig.setSound(true)` (`audio.start()`), Space ham ishlatiladi lekin tovushni boshlamaydi. Rig yo'q qilinganda chang va audio ham dispose.
Sinov (`shot-drill-ui`, 15 ✓): kesish paytida 336 gacha zarracha, hodisalar audio va haptikaga yetadi (11 ta), qatlamga qarab burg'u balandligi o'zgaradi (tashqi plastinka 639 Hz, diploe 504 Hz), breakthrough eng kuchli titrash.
Sinalmagan: tovushning eshitilishi va sifati (headless), geympad titrashi, changning ko'rinishi (rasmda zarrachalar kesish tugagach tarqab ketgan), changning mikroskop/yaqin rejimdagi o'lchami.

### PhD qatlami: LDJ va LC-CUSUM (sim-metrics.md 3.3, 5.3), 2026-11-24

`src/or/skill.ts`: `ldj(trace)` — −ln(DJ), DJ = D⁵/L² · ∫|j|² dt (50 Hz ga qayta namunalash, 3 nuqtali silliqlash, uchinchi hosila); `lcCusum(success[], {p0 .25, p1 .10, h 2.5})` — muvaffaqiyat +ln(0.9/0.75) = +0.182, xato ln(0.1/0.25) = −0.916, S ≥ 0 dan pastga tushmaydi.
Oracle: minimum-jerk harakat DJ = 720 (LDJ −6.58) o'lcham va davomiylikka bog'liq emas (sinov: −6.46 / −6.53); 8 Hz titrash −16.0; to'xtab-yurish −10.8; 14 ta ketma-ket muvaffaqiyat h ga yetadi, bitta xato signalni 20-sessiyagacha kechiktiradi.
EVD: `EvdMetrics.ldj` (ballanmaydi), hisobotda "Silliqlik" qatori; tarix qatoriga va CSV ning oxirgi ustuniga `ldj` (eski saqlangan sessiyalarda yo'q: egri chiziqda o'tkazib yuboriladi); tarix tabida "Kompetentlik (LC-CUSUM)" kartasi (S_t chizig'i, h chegarasi, "barqaror kompetent ✓ (n-sessiyadan)").
Muvaffaqiyat = Kakarla 1, to'qnashuvsiz, umumiy ball ≥ 4.0. Test: `scripts/shot-skill.mjs` (14 ✓, `check-all` "7h").
Ochiq: DBS ning tarixi yo'q (LC-CUSUM u yerga keyin: radial xato ≤ 1.5 mm, to'qnashuvsiz); LDJ chegaralari ekspert/novice ma'lumotisiz kalibrlanmagan (faqat nisbiy ko'rsatkich); p₀, p₁, h simulyatsiyasi bilan tanlanmagan (hujjatdagi boshlang'ich qiymatlar); LDJ doimiy tezlikli sinov yo'lida past (−16): haqiqiy qo'l harakatida boshqacha bo'ladi.

### RL-A A-0 — anatomiya auditi (`scripts/audit-anatomy.mjs`), 2026-11-25

Asbob: `NA_URL=http://localhost:3021/ node scripts/audit-anatomy.mjs [papka] [--strict] [--rays 3000] [--vessels 80000] [--layers id,id]` (≈ 4 daq, headless). Bu AG-19…AG-23 natijalarining ham qabul o'lchovi (`--strict`). Xom raqamlar: `docs/audit/anatomy-a0.json`, kesim rasmi: `docs/audit/anatomy-a0-sagittal-cut.png`.
Usul: miya markazidan (MNI 0.5, −16.2, 19.2) nur; suyak juft qatlam parity bilan (ichki/tashqi plastinka), "qatlam" = `meninges` meshlari (+ `--layers`, `anat-*`) parity bilan hajmga; **to'lmagan bo'shliq** = (ichki plastinka → po'stloq) − qatlamlar qoplagan uzunlik. Tomirlar: 270 431 vertexdan 67 702 namuna (har 4-si), po'stloq (55 mesh birlashmasi) bilan masofa va parity bilan ichkarida/tashqarida.

**Nuqtalar (mm):** Kocher (o'ng) suyak 6.53, ichki plastinka→po'stloq 0.92, to'lmagan 0.00; pterional 4.98 / 3.77 / 1.53; vertex 5.27 / 4.15 / 2.04; oksipital 7.41 / 2.02 / 0.05; temporal 3.39 / 3.33 / 1.16. (Pterional/temporal/oksipital yo'nalishlari taxminiy — MNI vektori, aniq nuqta emas.)
**Qubba (2998/3000 nur):** suyak qalinligi median 4.63 (p95 6.54); ichki plastinka→po'stloq median 3.47, p95 10.2; to'lmagan bo'shliq median 1.37, p95 7.7; nurlarning **65.4 %** ida to'lmagan oraliq > 0.5 mm; dura 100 % nurda bor (lekin u 2.2–2.5 mm qalin juft qatlam: haqiqiy 0.3–1 mm — A-3 da qayta yasaladi); arachnoid, likvor, pia yo'q. Po'stloq ichki plastinkaga kirgan nur: 1.
**Tomirlar:** namunalarning 14 259 i po'stloq ichida, 18 112 i > 6 mm uzoqda, **35 331 i yuzaga yaqin (≤ 6 mm tashqarida)**; shulardan 83.4 % yuzadan > 0.5 mm da ("havoda"), 65.0 % > 1 mm, 12 689 > 2 mm; yaqin masofa median 1.46 mm. Eng "havodagi" meshlar: chap oldingi temporal arteriya, ko'z arteriyalari, PICA, gipotalamik shoxlar.
**Xulosa A-1…A-4 hajmi uchun:** bo'shliq asosan 1–8 mm (po'stloq "bo'laklari" silliq, suyakdan uzoq); likvor/arachnoid qobig'i hamma joyda kerak (65 %); tomirlar yuzaga yopishtirilishi kerak (35 k namuna yaqin, 29 k havoda). Hozir `--strict` 3 ta ✗ (bo'shliq, kirish, tomirlar), 1 ta ✓.
**Ehtiyot:** tomir ko'rsatkichi VERTEX bo'yicha (uzunlik o'rniga) va tubidagi tomirlar (karotid, bazilyar) bazal po'stloqqa yaqin bo'lgani uchun "yuzaga yaqin"ga kiradi — AG-20 mezoni (≥ 95 %) uchun yuqori chegara; po'stloq mesh silliq bo'lagi bo'lgani uchun egatdagi haqiqiy tomirlar "uzoq" ko'rinishi mumkin (A-1 dan keyin qayta o'lchanadi). Suyak qalinligi p5 0.18 mm — tikuv/asos joylarida bitta qatlam (parity artefakti), vault emas. Sinalmagan: `--layers` bilan haqiqiy yangi qobiq (hali yo'q); `--shot` bayrog'i yo'q (rasm `scripts/shot.mjs` bilan olindi).

### RL-A 2-qadam — qatlam dvigateli, likvor shaderi, dura ochish (vaqtinchalik qobiqlar), 2026-11-25

`src/or/anatomy/` (AG-21 ning `layers.ts` ga tegilmadi): `shells.ts` — miya markazidan nurli balandlik maydoni (192×72 katak: ichki plastinka va po'stloq radiusi; skull parity, po'stloq — ichki plastinkadan orqaga `raycastFirst`) va zanjir **suyak | dura 0.6 | araxnoid 0.2 | likvor | po'stloq** (qalinliklar `PROVISIONAL_MM`, TAXMINIY; yupqa joyda pardalar proporsional kichrayadi, havo qolmaydi); `layerStack.ts` — 3 qobiq (har biri ikki varaq, BVH, bosilmaydi, `scene.sectionPlanes` bilan kesim mos), `setSkin`/`setLayer`, `gapCsv()`; `materials.ts` — dura (disk fragment testi bilan teshiladi), araxnoid (sut rangli parda), likvor (Fresnel + puls, `clearcoat: 0`, refraksiya yo'q); `duraOpen.ts` — `DuraOpening`: halqa kesim (`cut` 0..1, bog'lam yoyi o'rta chiziq tomonda), qopqoq (`flap` 0..1, 135° gacha, bog'lam atrofida aylanadi), `report()` (maydon, likvor chuqurligi min/o'rtacha); `LayersPanel.tsx` — ORPanel da "Pardalar" chiplari va "Durani ochish" (kesish/burish slayderlari). `orMode.ts` qatlamlarni ulaydi (`__orMode.anatomy()/dura()`); `BrainScene.sectionPlanes` getteri. Qurilish ≈ 270 ms.
**Audit (A-0 → hozir, 3000 nur):** to'lmagan bo'shliq > 0.5 mm: **65.4 % → 4.0 %** (o'rta yoriqdan tashqari **1.68 %**; yoriq — gap > 10 mm nurlar 5.1 %: falks bor chuqur tirqish, radial qobiq kuzatolmaydi → keyin); dura 99.1 %; ichki plastinkaga kirgan 1 nur (po'stloq mesh). Vertex nuqtasi "to'lmagan 4.15" — test yo'nalishi to'r meridianiga aniq tushadi (qirra urilishi, juft hisob), sweep'da yo'q. `--strict`: bo'shliq ✗ (1.68 > 1 %), dura ✓, kirish ✗, tomirlar ✗ (A-4 ishi). CSF ichki varag'i po'stloqdan 1 mm ichkarida (`CSF_INSET_MM`): to'r radiusni tugunlar orasida interpolatsiya qiladi, tik gyrusda 0.3–0.9 mm kam bo'lardi; po'stloq tiniq emas, ko'rinmaydi.
Testlar: `scripts/shot-layers.mjs` (15 ✓: 3 qobiq, BVH, bosilmaydi, 13 398 katakli gap xaritasi, skin bo'yicha ko'rinish, kesish/qopqoq/yopish, qopqoq 135° va 17 mm ko'tariladi, likvor chuqurligi), rasmlar `docs/audit/layers-*.png`; regressiya: audit-pick diff 0, audit-lesions 0, shot-drill, shot-evd, shot-or ✗ yo'q; tsc, build ✓.
**PhD:** `LayerStack.gapCsv()` — suyak–po'stloq masofa xaritasi (MNI nuqta + gap), `DuraOpening.report()` — ochiq maydon ostidagi likvor chuqurligi (koridor xavfi).
**Sinalmagan / ochiq:** kadr byudjeti (≤ 6 ms) va Mac FPS o'lchanmadi (headless dasturiy GL); suyak teshigi bilan birga dura ochish (burg'u → dura) ko'rinishi; qopqoq vizualida bog'lam geometriyasi taxminiy (disk tekis, qopqoq egilmaydi); tomirlar hali dura ustida/ichida muallaq (A-4); o'rta yoriq (falks) qobig'i yo'q; qalinliklar manbasiz (AG-21); likvor oqishi va brain shift yo'q (A-6).

### RL-B B-1 — qatlamli bosh terisi va teri kesmasi, 2026-11-25

`src/or/anatomy/headLayers.ts` (`HeadLayers`): kesim joyida teri (xonaning `scalpMesh` ining o'zi) ostida **yog', galea, perikranium** va temporal chuqurlikda **temporal mushak** varaqlari — skalp sirti bilan suyak tashqi plastinkasi orasida, `scalp.ts` ning yumshoq to'qima qalinligining ulushlari (`HEAD_FRACTIONS`: teri 0.40, yog' 0.28, galea 0.22, perikranium 0.07; TAXMINIY, AG-21 manbasi kelgach almashadi; saytda 6.6 mm: teri 2.63 / yog' 1.84 / galea 1.45 / perikranium 0.46). Kesim: chiziq (`cut`, o'rtadan ikki tomonga o'sadi), chuqurlik (`depth`: teri 0.2, yog' 0.4, galea 0.6, perikranium 0.8 da kesiladi), kengaytirish (`retract`). Har qatlam o'z kengligida teshiladi (fragment testi, har chuqur qatlam 1.3 mm torroq) — chetda rangli pog'onalar ko'rinadi; to'liq chuqurlik+retraksiyada **o'z-o'zini ushlovchi retraktor** (ikki pichoq + ko'ndalang planka) va suyak ko'rinadi (suyak qatlami teri ostida avtomatik yoqiladi: `showLayers`). `report()`: kesma uzunligi/kengligi, qatlam qalinliklari, qaysi qatlamgacha kesilgan, ochilgan suyak maydoni (mm²), Kocher (yoki belgi) dan lateral og'ish (PhD: kesma joyini aniqlik bilan baholash).
**EVD ulanishi:** `EvdLink.onIncisionStep` — sessiya `incision` qadamiga o'tganda kesma belgi (yoki Kocher) ostida rejalashtiriladi (25 mm, old–orqa yo'nalishda); sessiya mantig'i va ball o'zgarmadi (kesma hali ballanmaydi). Panel: `LayersPanel` da "Teri kesmasi" (kesish / chuqurlik / retraktor slayderlari, qalinlik va "kesilgan: …" qatori).
Test: `scripts/shot-head.mjs` (15 ✓: qatlamlar, ketma-ket kesilish, suyak ochilishi va qatlami, retraktor, bosilmaslik, `skin: off` da yashirinish, yopish, EVD qadami kesmani rejalashtiradi, Kocherdan 0.0 mm); rasmlar `docs/audit/head-layers-steps.png`, `head-bone-retractor.png`. Regressiya: audit-pick diff 0, audit-lesions 0, shot-head/layers/evd/evd-ui/or/drill/drill-ui ✗ yo'q; tsc, build ✓.
**Sinalmagan / ochiq:** Mac FPS va kadr byudjeti; temporal mushak (kesim faqat Kocher saytida sinaldi, temporal fossada ko'rilmadi; mushak qalinligi skalp bilan chegaralangan — haqiqiy 10–15 mm emas); kesim chetlarida yon devor yo'q (qatlamlar pog'ona sifatida ko'rinadi, kesim kesimi emas); soch/kartalar va real yuz — B-2 (AG-22); kesma ballanmaydi va burg'u/DrillRig teshikdan o'tishi yo'q (skalp sirti hali ray nishoni); retraktor sodda to'rtburchaklar; perikranium ko'tarish (elevatsiya) alohida emas.

### RL-A 3-qadam — AG-19/20/21 tekshiruvi va A-1/A-3/A-4 ulash, 2026-12-11

**Tekshiruv:** har branch faqat o'z fayllariga tegkan; 9 DOI Crossref ✓. AG-19: watertight, hajm +0.156 %, yorliqlar 100 %, HD95 0.229 / HD99 0.496 mm, HD100 3.217 mm ✗ (foydalanuvchi qabul qildi). AG-21: auditi PASS, lekin mesh'lar `watertight=False` (handoff'da aksincha), dura–araxnoid oraliq median 0.91 / p90 6.38 mm — shuning uchun faqat pia va qalinliklar olindi. AG-20: auditi PASS (98.48 % ≤ 0.5 mm; generator 85 227 kesishuvchi yuzni olib tashlaydi).
**Ulash:** `src/or/anatomy/realMeshes.ts` (`RealAnatomy`: pial sirt `aGyrus` atributi bilan, tanlangan egat bo'yaladi; tomirlar; atlas mesh'lari "stand-in" bo'lib tanlash uchun qoladi), `LayerStack.attachPia()`, qalinliklar `layers.ts` dan (`shells.ts`, `headLayers.ts`). **PhD:** `gyrusAreas()` — egatlar yuzasi (adabiyot bilan solishtirilmagan).
**Audit `--strict` (oldin → keyin):** to'lmagan (yoriqsiz) 1.68 → 1.43 % ✗; dura 99.1 → 99.9 % ✓; po'stloq suyakda 1 → 1 ✗ (atlas mesh ustma-ustligi); muallaq tomir 83.4 → 12.3 % ✗. Tomir mezoni endi devorni hisobga oladi (vertex masofa − qarshi devor xordasi); eski vertex metrikasi ham chiqadi. AG-20 ning 98.5 % mustaqil auditda takrorlanmadi (sababi tekshirilmagan; taxmin: tomirlar egat og'zi ustidan o'tadi).
**Testlar:** shot-real 10, layers 15, head 15, evd 29, evd-ui 12, drill 21, drill-ui 15, dbs 19, dbs-ui 16, skill 12, or 18, tools 19 ✓; audit-pick diff 0; audit-lesions 0 mos kelmaslik. Headless Chrome ba'zan qulaydi ("Target closed") — qayta yugurilganda o'tdi, sababi aniqlanmagan.
**Sinalmagan:** Mac Chrome FPS va xotira (yangi mesh'lar ≈ 950k yuz).
### RL-B B-2 — real bemor boshi, 2026-12-12

CC0 MakeHuman asosida `head_fit.py` (qovoq yopish, landmark + RBF, gumbaz 7.25 mm, Laplas deformatsiya, Catmull-Clark) + `head_ao.mjs`; `src/or/head/` (yuklash, protsedural teri shaderi), lampa soyasi. AG-22 ning moslashi rad etildi (gumbaz median 13 mm, ko'z ochiq). Audit: kirish 0, gumbaz median 8.45 mm. Saboqlar: (1) suyak ichidagi nuqtani normal bo'yicha itarish yo'nalishi teskari chiqadi; (2) radial pastki chegara yuzni shishiradi — Laplas deformatsiya kerak; (3) qovoqlarni suyak cheklovidan chiqarish kerak. Qolgan kamchiliklar: `docs/handoff/RL-B2.md`.

## ATLAS-PRO — umumiy atlasni professional darajaga keltirish, 2026-12-24

Foydalanuvchi talabi: chap tomon to'liq bo'lsin, egatlar tanlansin, kesimlar real bo'lsin, pastki panel, logo, operatsiya xonasi yuqori o'ngda.
Branchlar: `atlas/pro` (master ustida, umumiy ish) → `atlas/pro-or` (`int/rl` bilan birga + xona tugmasi).

- **Tomonlar** — `pipeline/complete_sides.py`: jufti yo'q tuzilmalar 18 tadan 7 taga tushdi; o'rta chiziqdagi yaxlit qismlar ikki yarmiga bo'lindi.
- **Logo** — `src/ui/Brand.tsx`: Quark Neuro (mavzuga mos), o'ng pastda QuarkSci belgisi.
- **Kesimlar** — `pipeline/tissue_volume.py` + `src/scene/tissueCap.ts`: kesim yuzasi endi alohida mesh qopqoqlaridan emas, uzluksiz hajmdan
  chiziladi (po'stloq, oq modda, yadrolar, qorinchalar tutash). Miyacha varaqlari sxematik.
- **Egatlar** — `pipeline/sulci.py`, tizim `sulci`: 20 juft; matn `gross-sulci.json` (`expert` — jarrohlik izohi). Chuqurlik shu modelniki:
  kalkarin egat manbada juda sayoz (o'rtacha 2.6 mm), haqiqiy qiymat deb olinmasin.
- **Chuqurlik** — `BottomBar.tsx` `DepthControl`: faqat ekrandagi qobiqlar, qo'yib yuborilganda butun qobiqqa tushadi, ro'yxat, `[outline]` konturi
  (`src/scene/outline.ts`), kamera burilgan tomonni va foydalanuvchi zoomini saqlaydi. `pipeline/depth.py`: tuzilmaning yuzadan chuqurligi (mm).
- **Operatsiya xonasi tugmasi** — `Header.tsx` `OrButton`; xonada atlas egatlari yashirin va asboblarga nishon emas.

Ochiq: "Tarqatish" o'rniga nima bo'lishi foydalanuvchi bilan muhokama qilinadi; 7 tuzilmaning juftida farq qolgan.

## UI-PRO — shisha, 1-qism (Chromium), 2026-12-24

Branch `atlas/ui-pro` (`atlas/pro-or` dan). Panellarning zich fonlari (52–93 %) olib tashlandi, hammasi bitta `.glass` materialiga o'tdi.
- **Sinish** (`liquidGlass.ts`): Snell qonuni bo'yicha dumaloq qirra (n = 1.5), 2x zichlikdagi xarita. `.lens` to'liq optika, kichik panel bitta o'tish, 130 000 px² dan
  kattasi faqat xiralik: ikki katta panel ochiq turganda kadr 16 → 33 ms ga chiqqan edi, endi eskisi bilan teng (7–8 ms).
- **Rang** : oq/qora parda o'rniga faqat yorqinlikni suradigan filtr (`TONES`), rang farqi saqlanadi.
- **Kontrast** : `scripts/audit-glass.mjs` 11 holat × 2 mavzu, 4.5 dan past 0; `--plain` (sinishsiz zaxira) ham 0. Faol tab matni endi ko'k emas, `--foreground`.
- Operatsiya xonasining zich panellari ataylab o'zgarmadi.
- Testlar: tsc, build ✓; `or-verify.sh` 27/27; audit-lesions 0; audit-sections 7 ta ustma-ustlik (avvalgidek); audit-pick oddiy 0, GPU 55 (branch asosida ham 55).
- **Cheklov:** sinish faqat Chromium'da. Foydalanuvchi Safari'da ishlaydi va uni ko'rmadi; keyingi qadam WebGL linza.

### UI-PRO — shisha, 2-qism: hamma brauzerda, 2026-12-24

Sabab: CSS orqali sinish faqat Chromium'da ishlaydi, foydalanuvchi esa Safari'da ("liquid effect yo'q"). Panellar ortida o'zimizning canvas turgani uchun linza endi
sahnada chiziladi: `src/scene/glassPass.ts`. Tayyor kadr teksturaga olinadi, har `.glass` ostida Snell sinishi, rang ajralishi, yorqinlik filtri va chet yaltirashi bilan
qayta chiziladi; katta panelda cheti aniq, o'rtasi 14 px xiralikda (chorak o'lchamda Gauss). Nusxa saqlanadi: faqat panel siljisa miya qayta chizilmaydi (~1 ms).
- `liquidGlass.ts` olib tashlandi, optika bitta yo'lda. `.about-panel`, `.sv-card` va operatsiya xonasi oddiy CSS tanada qoladi.
- Ustma-ust panel (menyu Inspector ustida): tepadagisi `.lg-over` zich varaq bo'ladi. Sahna yorliqlari panel ostida `clip-path` bilan kesiladi (aks holda o'tkir ko'rinadi).
- Safari dvigateli (WKWebView) da rasm va vaqt: kadr 10 → 13 ms. Chrome 1440×900@2, ikki katta panel ochiq: CSS xiralik 8.7 → 11.3 ms.
- `audit-glass.mjs` 0 va `--plain` 0; tsc, build ✓; `or-verify.sh` 27/27; audit-pick GPU 55 (oldingidek, ochiq ish).
- Sinalmagan: haqiqiy telefon, Firefox.

## UI-PRO 2 — tugmadan ochilish, ixcham pastki panel, qatlam gologrammalari (2026-12-24, `atlas/ui-pro`)

- **Tomchi.** `src/ui/morph.ts` (`createMover`: ikki prujina, bo'yin `glassPass.ts` da smooth-min) + `src/ui/MorphPanel.tsx`
  (`MorphPanel`, xira fonli oynalar uchun `MorphDialog`). Ochilib-yopiladigan HAMMA narsa shundan o'tadi: menyular, yon panel, qidiruv, kesim tekisliklari, AI
  (biriktirish menyusi ham), "Atlas haqida", inspektor, dars, kesim ko'ruvchisi va izohi, viktorina, pastki tasma va qobiqlar ro'yxati, qo'l paneli,
  operatsiya xonasi (asosiy, EVD, DBS). Yangi panel qo'shilsa: ochadigan tugmaga `data-opens="nom"`, panelga `from="nom"`; bir necha joydan ochilsa `follow`
  (oxirgi bosilgan joydan chiqadi, modelda bosilsa o'sha nuqtadan). CSS'da `transform`/`opacity` bilan ochish yozilmaydi; padding va aylantirish `.morph-body` da.
- **Qoidalar.** (1) Yopilayotgan panel ko'rsatib turgan narsasini `held` da saqlaydi: holat allaqachon o'chgan bo'ladi. (2) `plain` kabi parametrlar ochiq va
  yopiq holatda BIR XIL berilsin, aks holda mover qayta yaraladi va tomchi ko'rinmaydi. (3) Xira fon `opacity` bilan emas, rang bilan so'nadi: opacity < 1
  element ichidagi `backdrop-filter` ni sahifadan uzadi. (4) `BrainScene.insets()` `restRect()` ni o'qiydi, yo'ldagi o'lchamni emas.
- **Pastki panel** (`DockTool`): tinch holatda kichik tugma (asbob nomi + qiymati), bosilsa tasma shu tugmaning o'zidan chiqadi; strelka yoki Escape yig'adi.
  Dars va 3D kesimda ham shunday (kesimda ochiq boshlanadi, chiqish tugmasi ko'z oldida bo'lsin).
- **Kesim chiziqlari** (`pickLevel`): modeldagi halqa yoki belgi chizig'ini bosish o'sha kesimni ochadi (7 px, barmoqda 14 px; model orqasidagi qismi hisobga
  olinmaydi). Belgilar endi bitta silliq ustun, ustma-ust tushmaydi.
- **Gologramma** (`outline.ts` `ShellGhost`): yoqilgan bo'lsa olingan HAR BIR qatlam qoladi, faqat po'stloq emas. Qobiq bitta geometriyaga birlashadi (2 chizish),
  ichkidan tashqariga chiziladi. Tadqiqotchi uchun: qobiqlar ro'yxatidagi ko'z har qatlam gologrammasini alohida o'chiradi (`ghostsOff`).
- **Topilgan xatolar.** Panel xirasida tik chiziqlar: blur to'liq kadrni siyrak o'qirdi → avval 4× to'g'ri kichraytirish (`SHRUNK`). Gologramma so'nayotganda AO
  hisoblanib, eski chuqurlik soyasi qolib ketardi → ko'rinadigan gologramma bor paytda AO hisoblanmaydi.
- **Tekshiruv.** tsc, build ✓; `or-verify.sh` 27/27; `audit-glass` 0; `audit-lesions` 0; `audit-sections` 15 toza / 7 ustma-ust va `audit-pick` oddiy 0 / GPU 55 (ikkalasi avvalgidek).
  Har panel ochish/yarim yo'l/yopish, telefon o'lchami, harakat kamaytirilgan rejim, WebKit (WKWebView) da ko'rildi. Sinalmagan: haqiqiy telefon, Safari ilovasining o'zi, Firefox.
  QOIDA: test ketayotganda `docs/*.md` va `scripts/` ga ham tegilmaydi — Tailwind ularni kuzatadi va sahifa qayta yuklanadi.

## UI-PRO 3 — atlas ranglari (2026-12-24, `atlas/ui-pro`)

Talab: "atlasda ranglar bir biriga juda juda yaqin". Sabab: rang tizimdan olinib, tasodifiy `seed` bilan ozgina surilardi, qo'shnilar esa hisobga olinmasdi.
- **Bitta manba:** `pipeline/palette.py` → `src/data/colours.json` → `src/data/colours.ts` (`grossColor`, `systemColors`, `colorKey`, `supplyOf`). Model, kesim,
  gologramma, ro'yxat/qidiruv/inspektor nuqtalari shundan. `SYSTEMS[].color` va `SHELL_COLOR` olib tashlandi. `materials.ts` da faqat yuza (g'adir-budurlik) qoldi.
- **Hisob:** kim kimga tegishi o'lchanadi (`palette_contacts.json`: to'qima hajmi + mesh yuzalari 1.5 mm, 514 juft; qayta olish — `export-part-points.mjs`),
  so'ng ranglar shu graf ustida tanlanadi (CIEDE2000, deuteranopiya/protanopiya bilan). Har bo'lak/tizim o'z tus oralig'ida qoladi. Ishga tushirish ~20 s.
- **Real:** pushtalar farqi ataylab yengil (kuchlisi sinaldi — miya yamoqli chiqdi); yadrolar, miya ustuni, miyacha tabiiy tusda ajraladi.
- **Kesim** (`tissueCap.ts`): Atlas'da kulrang modda to'liq rang, pushta ichidagi oq modda och (`tint` 0.34), nomli yo'llar va miya ustuni o'z rangida (`WHITE_TINT`).
- **Tadqiqotchi uchun:** rang asosi (tuzilma | tizim | bo'lak | arteriya havzasi), izoh ro'yxati (bosilsa modelda yonadi), rang ajratolmaydiganlar palitrasi,
  inspektorda "Asosiy arteriya" va chegara sohasi. Havzalar butun tuzilma bo'yicha soddalashtirilgan: Tatu 1996, 1998; Liu 2023 (DOI'lar Crossref'da tekshirilgan;
  Tatu matni ochiq emas, pushtalar bo'yicha taqsimot umumiy qabul qilingan sxema — 🟡 mutaxassis ko'rigi kerak).
- **`audit-pick` 55 farq hal bo'ldi:** hammasi kesim yuzasida, ilova chizilgan to'qimani to'g'ri aytardi, test esa orqadagi mesh bilan solishtirardi. Test tuzatildi.
- `g-white-matter-of-left-temporal-lobe` id'si chalg'itadi: bu butun yarim sharning oq moddasi, shuning uchun bo'lak va havza rangini olmaydi.
- **Ekrandagi o'lchov:** `scripts/audit-colours.mjs` (screenshot pikseli + `pick`), qo'shni juftlar farqi 10 dan kam: Atlas yon 27 → 2, o'rta kesim 25 → 4, old 16 → 1,
  gorizontal 26 → 1. Real yon 24 → 20 (5 dan kami 14 → 5); Real kesimda
  5 dan kami 24/16/23 → 14/11/13: qolgani asosan oq modda yo'llari, ular tabiatda ham bir xil. Xavfsiz palitra deuteranopiyada (`--safe --cvd deut`) to'rt ko'rinishda 18 ta,
  oddiy Atlas 31 ta.
- **Tekshiruv.** tsc, build ✓; `or-verify.sh` 27/27; `audit-glass` 0; `audit-pick` 0 (GPU'da ham); `audit-lesions` 0; `audit-sections` 15/7 avvalgidek; WebKit va
  390×800 da ko'rildi. Sinalmagan: haqiqiy telefon, Safari ilovasining o'zi, Firefox.

## YO'LAK — jarrohlik yo'lagi (2026-12-24, `atlas/corridor`)

Foydalanuvchi qarori: "Tarqatish" joyida qoladi, "Yo'lak" pastki panelda uchinchi bo'lim (`mode: 'corridor'`).
- **Hisob** (`src/scene/corridor.ts`, MNI mm): yo'l chiziq miyaga birinchi kirgan joydan nishongacha; har 0,25 mm da to'qima hajmidan (0,9 mm) tuzilma,
  har tomirgacha eng qisqa masofa (`nearest`: masofa 1 mm da 1 mm dan tez kamaymaydi, shuning uchun sakrab o'tish xavfsiz), quvur ichidagi hajm ulushlari.
- **3D** (`corridorLink.ts`): 4-kesim tekisligi yo'l bo'ylab, operator tomoni olinadi; quvur, uchi, nishon, 13 mm ichidagi tomirlar.
  Nuqta tanlash `tapOverride` orqali: kirish — butun miya yuzasida, nishon — kesim yuzasida yoki ro'yxatdan.
- **Karta** (`CorridorPanel.tsx`, `corridorEye.ts`): yo'lak ichidan ko'rinish, kesiladigan to'qimalar, yaqin tomirlar; PhD: MNI, AC–PC burchaklari, hajmlar.
  Namunada ichki ko'rinish ko'zgudagidek teskari edi (belgilar to'g'ri, tomonlar almashgan) — to'g'rilandi: o'ng × tepa = kuzatuvchi tomonga.
- **Tayyor yo'llar** (`corridors.json`, `export-corridors.mjs`): Kocher, STN, GPi, Vim, ikki tomon. Frazier va Keen yo'q: ular uchun inion va eshituv
  yo'lini modelda ishonchli topish kerak. SABOQ: birinchi hisob faqat manba burchaklariga tayangan edi va Vim kirishi toj chokidan 19–20 mm orqaga,
  harakat po'stlog'iga tushgan. Mustaqil hisob buni topmaydi (sonlar to'g'ri, reja noto'g'ri), rasm ko'rsatdi. Endi kirish suyak belgilaridan (yon masofa,
  chokdan oldinda), harakat po'stlog'i va tomirlardan xoli; burchak farqi (Vim 8–11°) kartada yozilgan. Model AC–PC si 32 mm (adabiyotda 23–28).
  GPi nishoni modeldagi rangpar shardan 4–5 mm chetda, STN yadro chetida — kartada yozilgan.
- 140 xil tomir nomiga o'zbekcha nom (`vesselNames.ts`), "yarim shar oq moddasi" ham.
- Tekshiruv: `shot-corridor.mjs` (foydalanuvchidek), `check_corridors.py` (xom fayllardan, umumiy kodsiz).

## KUB — ko'rinishlar orasida silliq o'tish va kub menyusi (2026-12-24, `atlas/view-cube`)

Foydalanuvchi: "bir ko'rinishdan ikkinchisiga o'tsa otilib o'tyapti". Sabab: har kadrda joriy joydan `lerp` (ulushi o'sib boradi, shuning uchun
yo'lning 90 % i 0,13 s da) va to'g'ri chiziq (kamera miyaga 27 % gacha yaqinlashardi); kadr siljishi (`setViewOffset`) bir zumda.
- **`src/scene/glide.ts`**: azimut, balandlik, masofa (log), burilish markazi va kadr siljishi 5-darajali egri chiziq bilan; boshida mavjud tezlik saqlanadi,
  yo'lda boshqa ko'rinish bosilsa ham silkinmaydi. 17–18° → 2–5° bir kadrda, masofa o'zgarmaydi. Foydalanuvchi ushlasa `letGo()`: faqat kadr joylashadi.
  `prefers-reduced-motion` da o'tish bir zumda. Amaliyot xonasi kamerasi (`flyCamera`) o'zgarmagan.
- **`cutSlide.ts`**: ko'rinish tanlansa kesim asta yopiladi, joyi eslab qolinadi.
- **`ViewCube.tsx`**: kamera bilan aylanadigan kub (sudrasa model aylanadi), 6 tomon rasmi + ¾, burchak; `View` ga `right | back | bottom` qo'shildi, AI vositasida ham.
  SABOQ: ichma-ich `preserve-3d` + `backface-visibility` WebKit rasmida buzildi. Endi har tomon alohida joylashadi, orqadagisi hisob bilan yashiriladi.
- Tekshiruv: `scripts/shot-views.mjs`. WebKit'da bir marta menyu o'zi yopilgan, qayta sinovda takrorlanmadi, sababi noma'lum.

## KESIMDA MRI — plastinkalarning oltinchi ko'rinishi (2026-12-24, `atlas/section-mri`)

Foydalanuvchi g'oyasi: "kesimlarda MRI ko'rinish qo'shsak". Namuna (3 kesim) ma'qullangach to'liq qilindi.
- **Tasvir:** T1, T2, PD — ICBM 2009b (ko'p odam o'rtachasi, 0,5 mm); 7T — bitta donor miyasi (Edlow 2019, 0,2 mm, CC0). 19 plastinka, 75 rasm, 0,85 MB.
  U1 yo'q (hajm tugaydi), U2 da 7T yo'q (namuna shu yerda kesilgan) → T2 ochiladi. Kesish `mri_slices.py`: ilovaning o'z tekisligi, shuning uchun konturlar
  o'z-o'zidan mos; o'zaro axborot bilan o'lchangan siljish 7T↔T2: o'rta miya 0, ko'prik va bazal yadrolar 0,75 mm.
- **Slayder** MRI ↔ BigBrain: qiymat `--blend` CSS o'zgaruvchisida, React holatida emas (har surishda butun kesim qayta chizilmaydi).
- **Klinik ko'rinish** (`slicePlane.ts`): miya ustuni kesimlari sxemada dorsal tepada; tomografda old tomon tepada. b → −b, o'ng tomon chapda qoladi.
  B5 sxemasi boshidan old tomoni bilan tepada chizilgan, atlas kesimi esa dorsal tepada chiqardi: yuqori/pastki so'zlar Atlas va Real ko'rinishlarda ham
  TESKARI edi. Endi kesim sxemaga moslab ag'dariladi, `shot-mri.mjs` barcha plastinkalarda so'zlarni MNI bilan solishtiradi.
- **O'lchash:** ikki nuqta, mm; ikki uchining MNI koordinatasi ham.
- **DBS nishonlari** (`targets.ts`): STN, GPi, Vim — Horn 2017, 1-jadval, shu shablonning o'zida. SABOQ: avval yo'lakdagi nuqtalar qo'yilgan edi, ular 3D modelning
  AC–PC si (32 mm; shablonda 28) bo'yicha hisoblangan va MRI'da GPi rangpar shardan tashqariga tushgan. Rasm ko'rsatdi, sonlar emas.
  E'lon qilingan nuqtalar o'z plastinkasidan (B4, B3, T1) 0,4 mm uzoqda chiqdi: tekisliklar to'g'riligining mustaqil tasdig'i.
- **Telefon:** asboblar bir qatorli, yon tomonga suriladigan bo'ldi; avval ular kesimni 40 px gacha siqib qo'yardi.
- Tekshiruv: `scripts/shot-mri.mjs` (`--lang en --theme light --w 390 --h 800` bilan ham).
- Qolgan imkoniyatlar: 7T ning 0,1 mm asli (4,7 GB, yuklanmagan); o'choqning MRI'dagi ko'rinishi (T2/FLAIR, DWI vaqt bo'yicha).

## HAMMA JOYDA — MRI uch tekislikda, yo'lak va insult har qanday tuzilma uchun (2026-12-24, `atlas/use-anywhere`)

Foydalanuvchi: "MRI ni axial, coronal, sagittal kesimlar bo'yicha qilish kerak, belgilangan sohani ko'rsatib; corridor va stroke … hamma narsada foydalansa bo'ladigan
qilish kerak". Namuna ma'qullangach to'rt band to'liq qilindi. "Tarqatish" joyida.
- **MRI ko'ruvchi** (`MriViewer.tsx`, `scene/mriVolume.ts`): butun bosh, 0,5 mm, T1/T2, uch tekislik bir xoch bilan. SABOQ: 3D model boshqa odamning miyasi, uning konturi MRI'da
  tuzilmadan chetga tushadi. Shuning uchun chegara Allen atlasidan olinadi (aynan shu shablonda chizilgan). Boshqa atlaslar MNI meshidan, tomirlar taxminan.
- **Insult** (`data/stroke.ts`, `arterial_territories.py`): 10 arteriya, ikki tomon, 45 shox. Tomir meshlari 5 daraxtga ulanadi (~1,2 mm bo'laklar), har to'qima nuqtasi eng yaqin bo'lakdan
  oladi, bo'laklar daraxt bo'ylab raqamlangan: tromb = [n, last] oralig'i. Belgilar zararlangan tuzilma ulushidan chiqadi. PhD: ASPECTS / pc-ASPECTS, sindromlar, hajm, manbalar.
  Atlasda yo'q shoxlar kartada ochiq yozilgan ("Bu yerda atlasda nima yo'q").
  SABOQ: yuza bo'yog'i aynan yuzadan o'qilsa, miyacha ustiga ensa bo'lagining qoni tushardi (8 %); 1 mm ichkaridan o'qilsa 0 %.
- **MRI'da insult va yo'lak** (`scene/mriPlan.ts`, `mri_territories.py`): model MRI'ga 82 juft tuzilma markazi bo'yicha silliq siljitiladi (o'rtacha farq 7,1 → 5,8 mm, har biri navbat bilan
  chiqarib o'lchangan). Yo'lak nishoni tanlangan tuzilmaning MRI'dagi o'z chegarasiga keltiriladi. Slayder: yo'lak bo'ylab uch tekislik birga yuradi (navigatsiyadagidek), insultda tromb suriladi.
  Xato o'rtacha ~6 mm ekani ekranda yozilgan; operatsiya rejasi uchun emas.
- **Tugmalar** (`UseButtons.tsx`): tuzilma kartasi, qidiruv, dars, kesim. Boshqa atlaslarning 1182 qismi ham arteriyasiga bog'langan (`stroke-index.json`).
  Insult/yo'lak MRI'da faqat o'z bo'limidan ochilganda chiziladi, aks holda aloqasi yo'q tuzilma ustida ko'rinardi.
- Tezlik (WebKit): MRI ~0,4 s da ochiladi, tromb slayderi 17 ms (avval 78), yo'lak slayderi 27 ms.
- Tekshiruv: `shot-stroke.mjs [numbers|pictures]`, `shot-use.mjs [mri|plan|places]`. Haqiqiy telefonda sinalmagan (faqat o'lchami taqlid qilingan).
- **Birlashtirish (2026-12-24):** foydalanuvchi roziligi bilan `int/rl` da (`3f0330d`), GitHub'ga yuborilmagan, `sx/main` va `master` da yo'q. `int/rl` ning o'zida qayta tekshirildi:
  `or-verify` 27/27, `shot-use` ×3, `shot-stroke` ×2, `shot-corridor`, `shot-mri`, `shot-views`, tsc va build xatosiz.

## KESIMDA MRI 3D — modelning o'z kesimida MRI (2026-12-25, `atlas/cut-mri`)

Foydalanuvchi rasm bilan ko'rsatdi: MRI u aytgan joyda emas edi. Avval u O'rganish kesimlariga va alohida ko'ruvchiga qo'yilgan, so'ralgani esa 3D modelning "Kesim ko'rinishi" paneli
(Sagittal, Koronal, Aksial). SABOQ: "kesim" so'zi ilovada uch joyni bildiradi, qaysi ekran ekanini boshlashdan oldin rasmda aniqlashtirish kerak.
- **Panel** (`CutFaceControls.tsx`): To'qima | MRI T1 | MRI T2; Faqat miya | Butun bosh; to'qimadan MRI ga slayder; yorqinlik va kontrast. Uch tekislikda, birga ham ishlaydi.
- **Kesim yuzasi** (`scene/mriCap.ts`): MRI egilmaydi, haqiqiy tekisligida o'zidek chiziladi. Nomlar va tanlangan soha shu MRI ustida chizilgan Allen atlasidan. MRI va model ikki xil odam
  (o'rtacha 7 mm), panelda yozilgan. "Faqat miya" da model konturi ham MRI piksellari bilan to'ldiriladi, aks holda ikki miya orasida teshik qolardi.
- **Bosh tepasi:** hajm z 98 da kesilgan edi, endi 110 (bosh terisi ~106). Kulrang darajalar avvalgi oynadan olinadi, ko'rinish o'zgarmadi.
- **Chetlar:** `mask.bin.gz` (1 MB): bosh va miya chegarasigacha masofa. Avval havo yorqinlikdan topilardi, chet g'adir-budir chiqardi.
- **Nuqtalar:** MRI'dan emas, tekislikka tik tushgan mesh devorlaridan edi (meshlar yashirilganda yo'qoldi). Yechim: `polygonOffset`, MRI modeldan keyin chiziladi.
  Shu tartib aralash holatdagi oq teshiklarni ham yo'qotdi (avval MRI ortida model emas, fon ko'rinardi).
- **Mutaxassis uchun, tomograf oynasi (W/L):** "Kulrang / oq modda" oynasi shu MRI'dan o'lchangan medianalar atrofida toraytiriladi (T1: po'stloq 0,68, oq modda 0,90; T2: 0,62 va 0,45).
  Bu ko'p odam o'rtachasi, shuning uchun bemorning mayda o'chog'ini izlashga yaramaydi.
- **Telefon:** MRI 1 mm da yuklanadi (xotira 8 marta kam). Panel kesimning ko'p qismini yopadi, bu avvaldan shunday.
- Tekshiruv: `scripts/shot-cutmri.mjs <papka> [--phone] [--dark]` (nomlar, aralash holat, panel kengligi, slayder tezligi). WebKit: ~0,8 s da tayyor, surish to'liq tezlikda.
  To'liq tekshiruv: `or-verify` 27/27, atlasning 8 ta sinovi, `shot-cutmri` (kompyuter va telefon o'lchami, qora rejim), tsc va build xatosiz. Keyin yuklanish xatosi holati tuzatildi
  (T2 yuklanmasa, T1 ga qaytganda yozuv qolmaydi, qayta tanlansa qayta yuklanadi); undan so'ng `shot-cutmri`, `audit-pick`, `shot-or` qayta o'tdi. Haqiqiy telefonda sinalmagan.
- **Birlashtirish (2026-12-25):** foydalanuvchi roziligi bilan `int/rl` da (`3732e92`), GitHub'ga yuborilmagan, `sx/main` va `master` da yo'q. `int/rl` ning o'zida qayta tekshirildi:
  `or-verify` 27/27, atlasning 10 ta sinovi, tsc va build xatosiz.

## INSULT MRI'DA — birinchi soatdan 6 oygacha (2026-12-27, `atlas/stroke-mri`, namuna)

Foydalanuvchi "davom et" dedi: insult MRI'da tomografdagidek ko'rinsin. Namuna o'rta miya arteriyasida qilindi.
- **Ko'rinish** (`MriViewer.tsx`, `StrokeAge.tsx`): insult ochiq bo'lsa DWI | ADC | FLAIR | T2 | T1, "Hamma rejim" (to'rttasi bir kesimda), vaqt slayderi (logarifmik, 1 soat → 6 oy),
  davr nomi va nima ko'rinishi. Hudud endi faqat kontur bilan chiziladi, bo'yoq signalni yopardi.
- **Model** (`scene/mriStroke.ts`): DWI, ADC va FLAIR ning sog'lom ko'rinishi T2 hajmidan hisoblanadi (har nuqtada suyuqlik, kulrang va oq modda ulushi), yangi fayl yuklanmadi. Hudud ichida signal
  `data/strokeMri.ts` egri chiziqlari bo'yicha o'zgaradi. DWI alohida egri chiziq emas: T2 × exp(−b·ADC), shuning uchun T2 shine-through o'zi chiqadi. 3 haftadan keyin markaz suyuqlikka aylanadi,
  FLAIR'da chetida yorug' hoshiya qoladi.
- **Manbalar:** davrlar Allen 2012; ADC Schlaug 1997 (96 soatgacha 58 %) va Lansberg 2001 (2-haftada normaga qaytadi); T2 fogging O'Brien 2004; DWI–FLAIR PRE-FLAIR 2011; WAKE-UP 2018.
  Lansberg va Allen'ning to'liq matni o'qilmagan (birinchisi faqat annotatsiya, davr chegaralari Radiopaedia orqali tasdiqlangan). Manbasi yo'q nuqtalar kodda `rough` deb belgilangan.
- **Mutaxassis uchun:** DWI–FLAIR nomuvofiqligi (≤4,5 soat: sezgirlik 62 %, o'ziga xoslik 78 %) va beshala signalning vaqt grafigi.
- **Chegara:** butun hudud o'lgan deb olinadi; kollateral, shish, qon quyilishi yo'q. Ekranda yozilgan: bemor rasmi emas, insult vaqtini aniqlash uchun emas.
- SABOQ (tezlik): tromb slayderi to'rt rasm bilan 149 ms edi (ikki kadr). Hudud butun hajmda hisoblanardi, ekranda esa bitta kesim ko'rinadi. Endi faqat kesim atrofidagi yupqa qatlam
  hisoblanadi va to'rt rejim uchun bir marta: 33 ms, ya'ni to'liq tezlik, Chrome va WebKit'da, eski insultda ham. Oldingi usul bilan 24 rasm piksel darajasida bir xil.
- Tekshiruv: `scripts/shot-strokemri.mjs <papka> [--phone] [--light]`: ekrandagi piksellar sog'lom tomon bilan solishtiriladi (5 vaqt × 4 rejim).
  To'liq tekshiruv: `or-verify` 27/27; atlas sinovlari: `shot-use` ×3, `shot-stroke` ×2, `shot-corridor`, `shot-cutmri`, `shot-mri`, `shot-views` o'tdi; keyin faqat `mriStroke.ts` tezlashtirildi,
  undan so'ng `shot-strokemri` (kompyuter, telefon o'lchami), `shot-use` ×3, WebKit, tsc va build qayta o'tdi. Haqiqiy telefonda va Firefox'da sinalmagan.
- **Holat:** commit `atlas/stroke-mri` da, `int/rl` ga birlashtirilmagan, GitHub'ga yuborilmagan.

### Kichik o'choqlar MRI'da (2026-12-27, `atlas/stroke-mri`)

- **Topildi** (`scripts/audit-smallstroke.mjs` hududning o'z piksellarini sog'lom rasm bilan solishtiradi): 0,15 ml dan kichik o'choqda signal 0–72 % edi, yumshoq chegara (3 mm) uni yeb qo'yardi;
  talamus va yon ko'prikda 6 oydan keyin bo'shliq chiqmasdi, chunki 5 mm chandiq butun o'choqni egallardi.
- **Tuzatildi** (`scene/mriStroke.ts`, `cutOf`): 3 ml gacha yengil chegara va ~2 mm chandiq, 8 ml dan boshlab avvalgisi, orasida silliq o'tish; 0,4 ml dan kichigida hududning o'z nuqtalari ham sanaladi.
  Chandiq qalinligi taxminiy. O'rta miya arteriyasining katta insulti piksel darajasida o'zgarmadi.
- **Ko'rinish:** 4,2 ml gacha (20 mm li shar) MRI 2× da ochiladi; chuqur shoxlarda 3 haftadan keyin izoh: bo'shliq 52–94 % (Lee 2017, Loos 2012), talamus va miya ustunida FLAIR 18 dan 10 (Moreau 2012), T1 ga qarash kerak.
  Uchala maqolaning faqat annotatsiyasi o'qilgan. Kichrayish chizilmagan, ekranda yozilgan.
- Tekshiruv: `or-verify` 27/27, atlasning 13 ta sinovi, WebKit, tsc, build. SABOQ: `shot-cutmri.mjs` natija papkasini o'zi ochmaydi, oldin `mkdir -p`.

### Qolgan arteriyalar MRI'da (2026-12-27, `atlas/stroke-mri`)

- 10 arteriyaning hamma shoxi, ikki tomon, tromb to'rt joyda: 136 ta hudud `audit-smallstroke.mjs --all` da, 9 qator rasmda (`--sheet`). DWI, ADC, FLAIR, T2 hammasida to'g'ri.
- **Topildi:** ikki bo'lakli hududda MRI bo'laklar orasidagi deyarli bo'sh kesimda ochilardi (oldingi xorioid: eng to'la kesimning 5-21 % i, yon ko'prik: 14-45 %). `lostOnScan().centre` (`scene/mriPlan.ts`)
  endi uch tekislikdan biri 40 % dan bo'sh bo'lsa, tekisliklari eng to'la nuqtani tanlaydi; qolgan hududlarda avvalgidek.
- SABOQ (o'lchov): AICA da "6 oylik bo'shliq ochilmayapti" degan natija xato edi. Chuqurlik faqat 6 yo'nalishda o'lchanib, chetdagi nuqta tanlangan; 26 yo'nalishda 0,25, rasmda ham bo'shliq bor.

### Insult modelning o'z kesimida (2026-12-27, `atlas/stroke-mri`)

- "Kesim ko'rinishi" paneli insult ochiqligida: To'qima | DWI | ADC | FLAIR | T2 | T1, vaqt slayderi (1 soat – 6 oy), davr matni, "Insult hududi" chegarasi. Tekisliklar o'choq markazidan o'tadi
  (`lostOnScan().centre`), kamera pastdan (tomografdagidek: bemorning chapi o'ngda). To'qimada hudud binafsha (`strokeLink.ts`, `panes`).
- `scene/mriCap.ts` `sequence()` = `scene/mriStroke.ts` `drawStroke()` ning shaderdagi nusxasi. **Ikkalasi birga o'zgartiriladi**; `shot-cutstroke.mjs` ularni nuqtama-nuqta solishtiradi.
- 10 arteriya, 1 kun va 6 oy, 5 rejim: o'rtacha farq 255 dan 2,4 gacha. Slayderlar (vaqt, tekislik, tromb) ikki kadrga ~33 ms.
- Tromb surilganda eski katta o'choqning bo'shlig'i oldingisidan olinadi (`infarctOf(..., before)`), 250 ms to'xtagach aniq hisoblanadi (91 → 33 ms).
- **Topildi va tuzatildi:** (1) ACA, AChA, PCA ning yuza ko'rinishi miyaning yarmini kesadi, panel ochiqda bu MRI yuzini yo'qotardi; (2) hudud qutisining chetida ortiqcha chegara chiziqlari
  (`edge` sakrashi → `fwidth` katta; qutidan tashqari qiymat uning bo'sh hoshiyasi bilan bir xil bo'lishi shart); (3) telefonda panel va karta modelni to'sardi.
- Joylashuv: 1024 px dan keng oynada panel karta yonida; torroqda uning o'rnida (`StrokePanel.tsx`, `ROOM`), telefonda pastki varaq.
- Ma'lum: miyachaning chap va o'ng yarmi orasidagi tirqishdan orqadagi rang 1 pikselda xira bilinadi (PICA).
- `int/rl` ga birlashtirildi: 2026-12-27, `2701cb9`; u yerda `or-verify` 27/27 va atlasning 14 ta sinovi qayta o'tdi.

### Erkin o'choqlar MRI'da (2026-12-27, `atlas/focal-full`, to'liq)

`int/rl` ga birlashtirildi: 2026-12-28, `c072ed4`; birlashgan kodda `or-verify` 27/27, atlas sinovlari 18/18, tsc va build xatosiz.

- Shikastlanish → Nuqta dagi o'choqlar MRI'da infarkt sifatida ko'rinadi: bittasi "MRI da, infarkt sifatida", bir nechtasi "Barcha o'choqlar MRI da, infarkt sifatida". DWI, ADC, FLAIR, T2, T1, 1 soat – 6 oy. Signal modeli insultniki (`scene/mriStroke.ts`).
- **Bir nechta o'choq:** raqamli nishon va ro'yxat, har birining va hammasining hajmi. Har infarkt alohida chiziladi (`drawStrokes`), chunki chandiq kengligi o'choq hajmiga bog'liq. Tegib turganlari bitta infarkt: bitta chegara, yosh, hajm (`ballsOnScan`, `BallGroup`).
- **Mutaxassis uchun:** "Har biri alohida yoshda": eski infarktlar orasidan yangisini DWI/ADC bo'yicha topish.
- `scene/mriBall.ts`: plastinkadagi disk shar deb olinadi, miya niqobi bilan kesiladi. `useMri.foci`, `focus`, `showFoci()`.
- **Miya ustunining joylashuvi (`ui/plateOnScan.ts`):** model orqali ko'chirilganda pastki uzunchoq miya ~8 mm orqaga, K3 o'rta miya balandligiga tushardi; u yerda skanda nomli tuzilma yo'q, audit ko'rmagan, faqat ustma-ust rasm ko'rsatdi. Endi U1–U4, K1–K3, O1, O2 to'g'ridan-to'g'ri skanga qo'yiladi: ustunga perpendikulyar tekislik (15°), old chegara va kenglik T1'dan o'lchangan. O3 va yuqorisi eski yo'lda (`focalMni` → `toScan`), O3 da u aniqroq (2,6 va 3,1 mm). 3D model o'zgarmagan.
- **Aniqlik** (`audit-focalmri`): 16 plastinkaning har tuzilmasiga 3 mm o'choq qo'yildi: hammasi miya ichida va to'g'ri tomonda; skanda nomi bor 114 tasida o'z tuzilmasigacha o'rtacha 1,8 mm, eng ko'pi 10,7 mm (B3, dumli yadro dumi). U1–K3 da millimetrda o'lchab bo'lmaydi: kontur va rasm bo'yicha tekshirilgan.
- **Sinovdagi ikki xato:** qarama-qarshi tomon bilan solishtirish simmetrik ikki o'choqda 1,00 beradi (o'choq joyi almashtirildi); zsh `$a` ni bo'lmaydi, shuning uchun `"--phone --dark"` bitta so'z bo'lib, telefon aslida sinalmay qolgan edi.
- Tekshirildi: `or-verify` 27/27, atlasning 18 sinovi, `shot-focalmri` (kompyuter va telefon o'lchami, yorug' va qora), WebKit (kompyuter o'lchami, qora), tsc, build. Haqiqiy telefon va Firefox sinalmagan.
- Chegara: skleroz o'choqlari kirmagan, ular infarktdan boshqacha ko'rinadi (ekranda yozilgan).

## SAYT — yangi atlas quarkneuro.com da, operatsiya xonasisiz (2026-12-27, `release/site`)

- **Yashirish:** `src/ui/simulator.tsx` atlasdan operatsiya xonasi va kameraga yagona eshik. `VITE_SIMULATOR=off` da vite uni `simulator.none.tsx` bilan almashtiradi: kod, tugma va fayllar (`or/`, `models/`) saytda yo'q.
- **3D fayllar:** `draco_meshes.py --site` katalogdagi 1682 model va to'qima hajmini oladi: 201 → 22 MB, arxiv 25 MB (`meshes-v2`). Har model asli bilan solishtirildi: eng katta siljish 0,024 mm, o'rtacha 0,0015 mm.
- **Topildi:** yuklash ko'rsatkichi 95 % da qolardi. Faqat ishlab chiqish serverida: StrictMode bekor qilgan birinchi yuklash ko'rsatkichni 100 dan qaytarardi (`SceneView.tsx`). Tuzatilgach 6/6.
- **Tekshiruv:** atlasning 18 sinovi siqilgan modellar bilan; `or-verify` 27/27 mahalliy (simulyatorli) nusxada; `shot-site.mjs` tayyor nusxada kompyuter va telefon o'lchami, qora va yorug'; WebKit. Haqiqiy telefon va Firefox sinalmagan.
- **Jonli saytda** (`45fafba`): 1855 faylning hammasi 200 va hajmi to'g'ri; `or/`, `models/` 404; `shot-site` va WebKit'da atlas, kesim, yo'lak, insult, MRI, plastinkalar ochildi.
- **Tezlik:** shu yerdan GitHub Pages 0,2–0,3 MB/s (boshqa serverlar 3–4 MB/s), birinchi ochilish 50–70 s, to'qima hajmi (4,8 MB) 15–25 s. Eski sayt ham shu serverda edi (birinchi ochilish 5,4 MB, endi 6,0 MB). Yechim: CDN yoki fayllarni birlashtirish.
- **`int/rl` ga qaytarildi** (`b39e2ed`): `or-verify` 27/27, atlas sinovlari 16/16. `shot-cutstroke` avval bir marta yiqildi: birinchi T1 yuklanib ulgurmagan, ilova "MRI yuklanyapti…" deb to'qimani ko'rsatib turgan. Sinov endi yuklanishni kutadi (T1 4 s kechiktirilganda eskisi yiqiladi, yangisi o'tadi).
- **Sayt ikonkasi:** Safari Falcon'dan qolgan raketani ko'rsatardi: fayl almashgan, nomi (`/favicon.svg`) esa eski edi, brauzer ikonkani nomi bo'yicha keshda saqlaydi. Yangi nomlar: `public/icons/quark-neuro.svg` (brand kit, brauzer yorug' bo'lsa kit'ning yorug' ranglari), `favicon.ico`, `apple-touch-icon.png`. Ikonka yana o'zgarsa, faylga YANGI nom bering.
- Erkin o'choqlar MRI'da (bitta o'choqli namuna) ham saytga chiqdi: foydalanuvchi "qolgan hammasini chiqar" dedi.

## AI-7: Neuro Atlas AI, 1-bosqich namunasi (2026-12-28, `atlas/ai-account`)

Foydalanuvchi: "AI openrouter bilan kiriladi, bu juda noqulay". Endi foydalanuvchi Google bilan kiradi va yozadi; kalit va limit serverda bo'ladi.

**Qarorlar (foydalanuvchi, 2026-12-28):** bepul kunlik limit + keyinroq oylik obuna; O'zbekiston va chet el, bittasidan boshlab; YTT hali yo'q; oylik narx keyin;
tugmalar Tez / Kuchli / Tadqiqot (keyin Axon / Nucleus / Cortex bo'ldi, "AI-7b"); OpenRouter va o'z kaliti "Qo'shimcha" ga yashiriladi. Server ortida bitta OpenRouter (Gemini maslahati), to'lov eng oxirida.

**Bosqichlar:** 1) namuna, $0; 2) Supabase + OpenRouter, $5 kredit ($5.80), $1 sinov balansi, haqiqiy narxni o'lchash; 3) 5–10 kishi; 4) ruxsatlar; 5) to'lov.
Pul olishdan oldin: notijorat manbalar egalaridan (Julich, SUIT, JHU, BigBrain) va OpenRouter'dan (shartlari "reselling API access" ni taqiqlaydi) yozma javob.

**Kod:** `src/ai/atlas/`: `levels.ts` (uch daraja, model, narx), `server.ts` (server shartnomasi), `fakeServer.ts` (qoidalar brauzerda, `na:ai:fake-server`), `provider.ts` (`ATLAS_AI` faqat dev).
`src/ui/AtlasAccount.tsx`: kirish, daraja tugmalari, limit, hisob kartasi. Sayt nusxasida (build) eski kirish qoladi, tekshirilgan.
- Limit pulda (dollarning milliondan biri), ekranda savol sonida. Kuniga $0.12 — vaqtinchalik raqam. Kun Toshkent yarim tunida almashadi.
- Savol boshida taxminiy narx **band qilinadi**, oxirida aniq summa yechiladi: 10 ta kuchli savol birdan yuborilsa, 2 tasi o'tadi. Asbob ishlatgan savol yarmida uzilmaydi (≤ 6 so'rov).
- Javob kelmasa pul yechilmaydi; to'xtatilsa ishlatilgani yechiladi. Model band bo'lsa boshqa darajaga o'zi o'tmaydi: u limitdan boshqacha oladi.
- "Tadqiqot" darajasi tadqiqot rejimini (PubMed/Crossref) o'zi yoqadi, shuning uchun pastki qatorda takrorlanmaydi.

**Haqiqiy serverda yana kerak:** savol raqamini server berishi (hozir brauzer beradi, unga ishonib bo'lmaydi), model nomi va narxini server tanlashi, so'rov hajmi va tezligi chegarasi,
umumiy kunlik chegara, Supabase bepul tarifida 150 s javob chegarasi.

Tekshirish: `NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/shot-account.mjs <papka> [--phone] [--dark] [--en]` (23 tekshiruv), `audit-glass` 0, WebKit ko'rilgan.

### AI-7b: foydalanuvchi ko'rigidan keyin (2026-12-28)

- **Yon oyna shaffof bo'lib qolardi:** `BrainScene.snapshot()` sahnani shishasiz chizib, shu holda qoldirardi (AI ga "3D ko'rinish" rasmi biriktirilganda). Endi rasmdan keyin `dirty = true`.
- **Miya uchun joy:** `insets()` AI oynasini hisobga oladi, `makeRoom()` kadrni bo'sh joyga suradi (yo'nalish va masofa o'zgarmaydi), oyna yopilsa qaytadi.
- **Darajalar:** Axon / Nucleus / Cortex (`levels.ts` `TIERS`, `MODELS`); har birida Anthropic, OpenAI va Google'ning teng modellari, tanlov foydalanuvchida. Id va narxlar OpenRouter ro'yxatidan. Savol narxi `questionCost()` — taxmin.
- **Ikki xona** (`env: 'study' | 'lab'`, yuqoridagi almashtirgich): O'qish (Repetitor, Sokratik, Keys) va Laboratoriya (PubMed/Crossref, to'q fon). Har birining suhbati (`aside`) va modeli alohida.
- **Yozish paneli:** model va "+" pastda, kontekst panel ortidagi yorliqda, rasm panel ostida. Rang: brend teal `#0F766E` / `#14B8A6` (`--ai`).
- **Limit — miya rasmi** (`BrainGauge`): qolgan ulush bo'yalgan; 80% dan keyin sariq, tugasa qizil.
- Tekshiruv: `shot-account.mjs` (shisha tekshiruvi tuzatishsiz yiqilishi sinab ko'rilgan).

### AI-7c: bo'sh oyna va limit (2026-12-28)

- **"Sinab ko'ring" savollari olib tashlandi:** bo'sh suhbatda faqat Quark Neuro belgisi va har rejimga bitta qisqa savol (`HELLO`, `AIPanel.tsx`).
- **Limit xabari:** sariq kartochka o'rniga yozish paneli ortidagi yorliqda bitta qator (`LimitBar`, kontekst o'rnida): qachon yangilanadi va yetadigan model.
- **Miya rasmi:** chizma emas, atlasning o'z 3D modelidan (chap yarim shar, miyacha, miya ustuni) — `scripts/render-brain-gauge.mjs` → `src/assets/brain-side.webp`. Rang CSS da (`hard-light`), bo'yalgan yuza qolgan ulushga teng (`LEVEL`).
- Axon / Nucleus / Cortex nomlari teal rangda (yozish panelida va javob ostida).

### AI-7d: ixcham model paneli, brend rangidagi miya (2026-12-28)

- **Miya faqat brend rangida:** `brain-side.webp` (soyali) o'rniga ikki niqob: `brain-body.webp` va egatlar `brain-lines.webp` (30 px uchun `-small`), hammasi `scripts/render-brain-gauge.mjs` dan. Qolgan qismi teal, chiziq oq (yorug' rejimda qora); sarflangan qismi qora (yorug'da oq), chiziq teal. Sariq/qizil holat yo'q.
- **Model paneli** 286×160 px (kompyuterda), har model bitta qatorda; limit yetmasa "0 savol" va xira nom.
- Bo'sh oynadagi savol yozish paneli ustiga tushirildi.

### AI-7e: oynalar bir-biriga halaqit qilmaydi (2026-12-28)

- **Sabab:** AI paneli (z 24) menyu, kesim paneli va qidiruvdan yuqorida edi; ochilgan narsa uning ortida yoki ko'rinmas holda qolardi. `scripts/audit-overlap.mjs` 107 juftlikni ochib o'lchaydi: tuzatishdan oldin 1280 px da 20, telefonda 57 ta qayd (telefonda bir qismi pastki varaqlar uchun odatiy holat, keyin ruxsat etilganlar qatoriga yozildi).
- **Qoida** (`index.css` oxiri, "Panels in each other's way"): menyu va qidiruv hammasidan ustun va shaffof emas; doimiy panellar yonma-yon (kesim paneli bo'sh chap tomonga o'tadi, kesim/MRI/viktorina oynasi AI yoniga torayadi, ≥ 1200 px); joy bo'lmasa `src/ui/room.ts` eskisini yopadi.
- **Telefon:** kesim paneli tepada; tuzilma kartasi ochiq bo'lsa u kutadi, kesim saqlanadi.
- **Esc** (`src/ui/useEscape.ts`): bitta navbat, faqat oxirgi ochilgani yopiladi (avval menyu bilan AI paneli ham yopilardi). Yangi panel o'zi `keydown` tinglamasin, `useEscape` ishlatsin. Tekshiruv: `scripts/audit-escape.mjs` (14 tartib).
- Yon panel ochiq planshetda (768–940 px) yuqoridagi ikki tugmalar qatori ustma-ust tushardi: tuzatildi.
- Tekshirish: `NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/audit-overlap.mjs [--w 390 --h 844] [--sidebar] [--only ai] [--shots papka]`.

### AI-8: haqiqiy server kodi (2026-12-28)

- `supabase/`: baza qoidalari (SQL) va `atlas-ai` funksiyasi (bitta fayl, Supabase saytidagi muharrirga qo'yiladi). Ishga tushirish: `supabase/README.md`. Supabase, Google kirishi va OpenRouter ($1 chegarali `quark-neuro` kaliti) ulangan; haqiqiy modellar javob berdi (2026-12-28).
- **Himoya:** faqat Google bilan kirgan va taklif qilingan (`ai_testers`) manzil; kishi boshiga va hammaga birga kunlik chegara; bitta savolga 8 so'rov; faqat ro'yxatdagi 10 model; OpenRouter'ning pullik qo'shimchalari o'tmaydi.
- **Narx taxmin emas:** OpenRouter qaytargan `usage.cost`; to'xtatilgan javobda `/generation` dan olinadi. Server uzilib qolsa, ushlab turilgan qismi yechiladi.
- **Ilova:** `VITE_ATLAS_URL` berilsa haqiqiy server (`realServer.ts`, `session.ts`), bo'lmasa soxtasi. Ommaviy saytda ikkalasi ham yo'q.
- Modelning fikrlash qismi (`reasoning_details`) bitta savolning asbob qadamlari orasida o'zgarishsiz qaytariladi, keyingi savolga o'tmaydi.
- Tekshiruv: `audit-server-db.mjs`, `audit-server.mjs`, `shot-server.mjs`.
- **"Soya miya" xatosi:** AI paneli ochilganda rasm yonga suriladi (`setViewOffset`), egat soyalari esa eski joyida qolardi, chunki ularning kaliti faqat kamera va kattalashtirishni hisoblardi. Endi butun proyeksiya kalitga kiradi. Tekshiruv: `scripts/audit-shadow.mjs` (tuzatishdan oldin rasmning 6-13 % i farq qilgan, endi 0).
- **Birinchi haqiqiy narxlar** (uchta savol, kam): Haiku 5.5 0.18 va 0.08 sent, Opus 5.6 qisqa javob 3.96 sent (asosan 5.9 ming tokenlik yo'riqnoma va asboblar matni). Kunlik $0.12 ≈ 3 ta Opus savoli.
- **Bo'sh javob xatosi:** Haiku 6 ta so'rovning hammasini asboblarga sarflab, javob yozmay tugatdi. Sabablari: (1) `find_structure` hamma so'z mos kelishini talab qilardi, model esa uzun ibora yoki plastinka id'sini yozadi; (2) oxirgi raundda ham asbob chaqirish mumkin edi. Endi `lookUp()` siyrak so'zlarni ko'proq hisoblab yaqinini topadi, faqat plastinkada bori alohida aytiladi (MLF o'rniga SLF taklif qilinmaydi), oxirgi raund faqat javob uchun, baribir matn bo'lmasa xato ko'rsatiladi. Tekshiruv: `scripts/audit-tutor.mjs`.
- **Google oynasidagi nom:** oldin oynada Supabase manzili (`cuwcreoswqxilcqpgrjm.supabase.co`) chiqardi, chunki Google qaytish manzilining domenini ko'rsatadi. Endi ilova Google'ga o'zi o'tadi (`response_type=id_token`) va tokenni Supabase'ga beradi (`grant_type=id_token`): oynada lokalda "Quark Neuro", saytda "quarkneuro.com" (saytda ham nom chiqishi uchun Google brend tekshiruvi kerak, keyinroq). Qo'shimcha skript va to'lov yo'q. Himoya: `nonce` (o'g'irlangan token o'tmaydi) va `state` (bu oyna so'ramagan javob hech kimni kiritmaydi). Qaytish manzili hamma sahifa uchun bitta, kirgandan keyin foydalanuvchi o'z sahifasiga qaytadi. Tekshiruv: `shot-server.mjs`.
- **GPT va Gemini haqiqiy savolda (2026-12-28):** GPT-6 Luna 3 savol 0.15 sent (0.045 / 0.035 / 0.069), 3–8 s, asboblar va qo'shnilar ro'yxati to'g'ri ishladi, Horner + ALS → chap lateral medulla (U3). Gemini Helium 1 savol 2.8 sent: 4 so'rov, 10 asbob (qo'shnilarni bittalab qidirdi), javob yozishga limit yetmadi. Sol, Astra, Neon, Carbon hali sinalmagan.
- **Javobsiz qolish xatosi:** server har so'rovga ushlaydigan summa suhbat uzaygan sari oshadi, ilova esa buni bilmay asbob chaqiraverardi va oxirida 402 olardi. Endi `useAI` savol uchun qolgan pulni (`purse`) hisoblaydi; u keyingi ikki so'rovga (`nextReserve`) yetmasa, navbatdagi so'rov faqat javob uchun. `select_structure` tavsifida qo'shnilarni o'zi qaytarishi aytildi. Tekshiruv: `shot-server.mjs` (`#greedy`).
- **Sinov qoidasi:** Neuro Atlas AI'da model `atlasModel[env]` dan olinadi, `choose('atlas', id)` uni o'zgartirmaydi. Qaysi model javob berganini server javobidagi `model` maydonidan tekshiring.

### AI-9: maxfiylik sahifasi va "Yopiq sinov" (2026-12-28)

- **Qaror:** AI do'stlar sinovi uchun alohida saytga emas, quarkneuro.com ga chiqadi; tugma hammaga ko'rinadi, AI faqat taklif qilinganlarga javob beradi. Himoya serverda (`ai_testers`, `invite_only`), oyna faqat buni oldindan aytadi. Google ilovasi "Testing" rejimida qolsin: ro'yxatda yo'q odam Google'ning o'zida to'xtaydi va emaili bazaga tushmaydi.
- **Sahifa:** `/privacy/` va `/uz/privacy/`. Matn `scripts/privacy.mjs`, umumiy qobiq `scripts/page-shell.mjs` (`build-pages.mjs` ham shundan foydalanadi), dev serverda `vite.config.ts` `devPrivacy`. Har gap kodga mos: server, kirish yoki saqlanadigan narsa o'zgarsa, matn va sana ham o'zgarsin.
- **Ehtiyot so'z:** "savolni hech kim saqlamaydi" deyilmagan. `data_collection: 'deny'` ma'lumot yig'maydigan xizmatlarni tanlaydi, lekin suiiste'mol deb belgilangan savol istisno bo'lishi mumkin (OpenRouter `zdr` sahifasi).
- **Aloqa:** `CONTACT` hali bo'sh. `check-site.mjs` shu holatda saytni chiqarmaydi (ataylab).
- **Havolalar:** kirish oynasi, Hisob, "boshqa" menyusi, Atlas haqida, `index.html` va hamma matn sahifalarining pasti. Eski "serveri yo'q" matni tuzatildi.
- **"O'z API kalitim bilan"** endi kalitlar bo'limini ochiq ko'rsatadi (`useAI.ownKeys`).
- **Hisob o'chirish:** SQL `supabase/README.md` da; `audit-server-db.mjs` aynan shu qatorlarni o'qib bajaradi. Taklif ro'yxati hisobga bog'lanmagan, alohida o'chiriladi.

### SEE-1: chuqur tuzilma shaffof po'stloq ichida (2026-12-28)

- **Muammo:** chuqur yadro tanlansa (AI yoki qidiruv orqali), u po'stloq ichida ko'rinmay qolardi.
- **Yechim:** `BrainScene` `see` (0–1, silliq). `isBuried()` tanlangan tuzilmaning kameraga qaragan nuqtalaridan nur yuboradi; 15 % dan kami ochiq bo'lsa, miya shishaga aylanadi: tashqarida `ShellGhost(…, glass)`, ichida talamus, miya ustuni va miyacha chiziqlari (`SEE_LANDMARK`). Qaror tanlov, tizim yoki qatlam o'zgarganda olinadi, miyani aylantirganda almashmaydi.
- **Qachon yo'q:** pushta (yuzadan < 4 mm), tomir va nerv, ajratish, kesim, dars, Chuqurlik, Tarqatish, jarrohlik va insult rejimlari. Foydalanuvchi po'stloqni o'chirgan va tuzilma ko'rinib turgan bo'lsa ham yo'q.
- **Kamera:** `pivotTo` tanlovni panellar orasidagi bo'sh joy markaziga qo'yadi (avval qizil yadroda miya karta ostiga kirardi); hali yuklanmagan atlasdagi tuzilma kelgach unga buriladi (`pivotLater`); telefonda butun miya karta ustiga sig'diriladi.
- **PhD darajasi, "Eng yaqin qo'shnilar":** `pipeline/neighbours.py` → `src/data/neighbours.json` (675 tuzilma, 18 KB gzip, kerak bo'lganda yuklanadi). Foiz = tuzilma yuzasining qo'shniga 1 mm dan yaqin qismi; tegmasa oraliq mm da. AI `select_structure` javobida ham bor.
- **Cheklov:** Julich atlasida VPM bor-yo'g'i ~1 mm bo'lak, shuning uchun VPL qo'shnilari orasida yo'q; 20 mm² dan kichik bo'laklarga ro'yxat berilmaydi.
- Tekshiruv: `audit-see.mjs`. `audit-escape.mjs` faqat soxta serverda (3025) ishlaydi: haqiqiysida Google sahifasiga o'tib ketadi.

## TELEFON — telefon va planshet ko'rinishi, tezlik (2026-12-28, `atlas/phone`)

- **Tuzilish:** bitta varaq (`MorphPanel` + `SheetGrip`), pastda to'rtta bo'lim, Tarqatish shu panel ustidagi do'nglikda. Ro'yxatlar va AI to'liq ekranda, tuzilma va dars past kartada ochiladi. X tugmasi yo'q: panel yonini bosish yopadi.
- **Shart bitta joyda emas, ikkitada:** `src/ui/phone.ts` va `index.css` dagi `(max-width: 767px), (max-height: 500px) and (min-width: 560px) and (pointer: coarse)` doim bir xil bo'lsin. Ikkinchi qismi yonboshlatilgan telefon.
- **Tezlik (Samsung Galaxy A55, sahifaning o'zida o'lchangan):** aylantirishda kadr 33 → 16,7 ms (60 kadr/s). Telefonda kesim bo'lmasa orqa yuzalar nusxasi va `localClippingEnabled` o'chiq, qismlar yaqinidan boshlab chiziladi, shader'lar yuklanish paytida tayyorlanadi.
- **To'xtashlar:** Qidiruv birinchi ochilishi 202 → 50 ms (ro'yxat oldindan quriladi, panellar yuklangach bir marta deyarli ko'rinmas chiziladi: `.warming`); O'rganish birinchi yopilishi 133 → 83 ms (22 yorliqdagi `backdrop-filter` olib tashlandi). QOIDA: telefonda jonli 3D ustidagi ko'p mayda elementga `backdrop-filter` qo'ymang.
- **Yonbosh holat:** klaviatura ustida ~150 px qoladi, shuning uchun `html.kb` da faqat yozish maydoni va natija ko'rinadi; viktorina javoblari 2 ustunda, "Keyingisi" doim pastda; MRI'ning uch rasmi balandlikka sig'adi. Yorliqlar (`updateMarkers`) telefonda ekrandan chiqmaydi, past ekranda 4 ustungacha.
- **Qoldi:** O'rganish birinchi yopilishidagi bir martalik 83 ms sababi aniqlanmagan; yonbosh holatdagi klaviatura faqat Mac'da taqlid qilib tekshirilgan.
- **Test haqida:** Mac band bo'lsa `audit-overlap.mjs` "mri is not on screen" deydi (u 450 ms kutadi, MRI sahifasi birinchi marta yuklanadi). `--only mri` bilan bo'sh paytda qayta yurgizing.

## GOOGLE-2 — eng ko'p qidiriladigan 24 qism (2026-12-29, `atlas/google`)

- **Qaror (foydalanuvchi):** sahifalarni o'zbekcha va inglizcha ko'paytirmay, Google'ga faqat eng ko'p qidiriladigan miya qismlari bilan chiqamiz. Sitemap 332 → 29 manzil. Qolgan 304 tuzilma sahifasi (o'zbekchalari ham) saytda ochiq, lekin `noindex, follow`.
- **Tanlov:** `scripts/search-top.json`, inglizcha Wikipedia'ning bir yillik o'qilishi (2025-12 … 2026-11) bo'yicha; suyaklar olinmadi. Google'ning o'z qidiruv soni emas, unga yaqin ko'rsatkich. 46 ta kam tanilgan tuzilma soni olinmay qoldi (xizmat cheklovi).
- **Sahifa:** sarlavha ≤ 60 belgi, tavsif 1–2 to'liq gap (`lead`, faqat atlasdagi manbali matndan), sahifa boshida ham shu javob; atlasning o'z rasmi 1200×675, `ImageObject` (CC BY-SA 2.1 JP), `max-image-preview:large`.
- **Rasmlar:** `scripts/render-structures.mjs` → `public/pictures/*.jpg` (1.1 MB). Yangi tuzilma qo'shish: ro'yxatga yozing, `node scripts/render-structures.mjs public/pictures <slug>`.
- `check-site.mjs` ro'yxatdagi har bir sahifa sitemap'da va `noindex` emasligini tekshiradi.
- **Boy matn (2026-12-29):** 24 ta inglizcha sahifaga `scripts/search-more.json` dan qo'shimcha bo'limlar (qismlari, yo'li/ulanishlari, qon ta'minoti, tadqiqot yoki jarrohlik izohi), 2–4 ta ilmiy manba va 6 ta yaqin tuzilma (faqat shu 24 tadan). Sahifa ≈ 200 → 383–512 so'z; manzillar soni 29 ligicha.
  Aniq raqamlar ochiq maqolalardan (Europe PMC) olingan, umumiy anatomiya — darslik bilimi. DOI, sarlavha, birinchi muallif va yil Crossref bilan solishtirilgan; Acta Biomedica (`10.23750/…`) mEDRA'da ro'yxatda, Crossref'da chiqmaydi.
  Yangi yozuv: `sections` (`h`, `p`, `list` | `steps`, `after`), `sources`, `related`; `related` 24 tadan tashqarida bo'lsa yig'ish to'xtaydi.

## QUARK-1 — nom: Neuro Atlas → Quark Neuro (2026-12-29, `quark/rename`)

- **Qaror (foydalanuvchi):** nom ajratib yoziladi: **Quark Neuro**, AI — **Quark Neuro AI**. "NeuroAtlas" faqat `index.html` dagi JSON-LD `alternateName` da qoldi: eski nomni qidirganlar saytni topishi uchun.
- **Almashdi:** sayt sarlavhalari va matni, `/uz/` sahifasi, AI tizim matni, Anki to'plami va teglari (`quark-neuro`), EVD fayl nomlari, NCBI `tool=`, `package.json`, README, LICENSE, ATTRIBUTION, amaldagi hujjatlar. Logo ostidagi qator endi "3D miya atlasi · N ta tuzilma" (nom ikki marta takrorlanmasin).
- **`public/og.jpg`** qayta olindi: eski nom rasm ichida edi, matn qidiruvi buni ko'rmaydi. Retsept: 1200×630, `en`, qora rejim, yon panel ochiq, boshlang'ich ko'rinish.
- **Tegilmadi:** papka yo'llari, `na:` kalitlari (odamlarning sozlamasi), shu fayldagi va `docs/handoff`, `docs/research` dagi eski yozuvlar, `docs/APPLE.md` dagi `neuroatlas://` sxemasi (ilova hali yo'q).
- **Repo nomi (2026-12-29):** GitHub'da `QuarkSci/neuro-atlas` → `QuarkSci/quark-neuro`, havolalar (`scripts/page-shell.mjs`, README, AI.md, CLAUDE.md, PLAN.md) almashdi. Eski havolalarni GitHub yo'naltiradi: `neuro-atlas` nomli yangi repo OCHILMASIN, aks holda yo'naltirish buziladi. Kompyuterdagi papka nomi `neuro-atlas` ligicha.

## LANG-1 — ruscha atamalar lug'ati, namuna (2026-12-29, `quark/languages`)

- **Nima:** `glossary/terms.json` (34 atama), qoidalar `glossary/README.md`, tekshiruv `node scripts/check-glossary.mjs [--online]`. Sayt kodi o'zgarmagan, tarjima boshlanmagan.
- **Natija:** 23 atama ikkala manbada, 10 tasi bittasida, 1 tasi (sulcus calcarinus) manbasiz va bo'sh. Mutaxassis hali ko'rmagan.
- **Nega avtomatik ko'chirilmaydi:** IFAA'ning ruscha jadvali tugallanmagan va xatoli; lotincha nom bo'yicha moslashtirish nucleus arcuatus'ni boshqa yadroga bog'lab qo'ydi. TA98 kodi qo'lda tekshiriladi.

## LANG-2 — saytning ruscha versiyasi, namuna (2026-12-29, `quark/languages`)

- **Nima:** "Boshqa tillar" menyusi (Русский; Qaraqalpaqsha hali o'chiq), asosiy interfeysning 315 matni, tizim/qatlam/mavzu nomlari, 5 tuzilma to'liq (predsentral pushta, talamus, amigdala, putamen, miyacha), lug'atdagi 33 nom. Qolgani hozircha inglizcha ko'rinadi.
- **Tuzilishi:** `Lang` = koddagi ikki til (en, uz), `UiLang` = hamma til. Qo'shimcha til `src/i18n/<til>/` papkasida (`strings`, `phrases` — koddagi qisqa yozuvlar inglizcha matni bo'yicha, `content` — nomlar rodi bilan va tavsiflar), faqat tanlanganda yuklanadi (`src/i18n/locale.ts`). Jarrohlik simulyatori `baseLang()` orqali inglizcha qoladi.
- **Tomon va rod:** левый таламус, левая скорлупа, левое миндалевидное тело — rod har nom yonida yoziladi.
- **Tekshiruv:** `node scripts/check-locale.mjs [--todo]` (kalitlar, bo'sh yoki inglizcha qolgan matn, lug'atga moslik); `node scripts/shot-lang.mjs <papka> ru [desktop|tablet|phone]` (rasm, matn kesilishi, shrift).
- **Eslatma:** headless'da panel ochilishi sekin, rasmdan oldin `__morph.tick()` kerak, aks holda menyu kesilgandek chiqadi.
- **Qoldi:** matnlarni mutaxassis ko'rmagan; ~960 nom, 827 tavsif, darslar, kesimlar, AI paneli yozuvlari; AI'ning ruscha javobi sinalmagan (pullik).

## LANG-3 — ruscha versiya to'liq (2026-12-29, `quark/languages`)

- **Nima:** hamma narsa ruscha: 995 tuzilma nomi, 833 tavsif, kesimlar lug'ati (183 tuzilma), darslar, viktorina, shikastlanish, insult, yo'laklar, MRT, AI panel yozuvlari (1813 ibora, 316 tugma/yozuv).
- **Yig'ma gaplar:** kodda bo'laklardan quriladigan matnlar `tr()`, `joined()`, `fill()` bilan yoziladi (`src/data/l10n.ts`): `L10n.parts` har bo'lakni alohida tarjima qiladi. Ilgari `${...}` bilan yopishtirilgani uchun boshqa tilga o'girib bo'lmasdi. O'zbekcha va inglizcha 60 ta dars matni oldingisiga bayt-bayt teng. Insult gaplarining tayyor inglizchasi `phrases/composed.json` da.
- **Nomlar manbasi:** `glossary/ru-names.json`, har nom uchun: `ifaa` (TA98 jadvali), `wiki`, `web`, `built` (manbali so'zlardan tuzilgan), `map` (atlas sohasi kodi), `none`. Manbasi topilmagan 8 nom lotincha qoldi (tapetum, stratum sagittale, planum polare, ...), taklif faqat mutaxassis jadvalida.
- **Rasmiy jadval bo'yicha tuzatildi:** перикаллёзная → околомозолистая, мозолисто-краевая → краевая артерия мозолистого тела, претектальная → предкрышечная va boshqalar; butun matnda bir xil.
- **Mutaxassis jadvali:** `node scripts/locale-texts.mjs /tmp/texts.json ru`, so'ng `python3 scripts/specialist_table.py /tmp/texts.json ru glossary/review/quark-neuro-ru.xlsx` (gitignore). Birinchi varaq: 174 ta shubhali nom.
- **Tekshiruv:** `check-locale.mjs` endi koddagi har bir ibora, kesim lug'ati va insult gaplarini ham talab qiladi; `shot-lang.mjs <papka> ru <ekran> study|clinic` dars, kesim, insult, AI oynalarini oladi.
- **TNA jadvali ishlatilmadi:** CC BY-ND.
- **Qoldi:** mutaxassis ko'rmagan; AI'ning ruscha javobi sinalmagan (pullik).

## LANG-4 — ruscha versiya saytda, "sinov" belgisi bilan (2026-12-30, `quark/ru-beta`)

- **Topildi:** LANG-3 "to'liq" deyilgan edi, lekin viktorinaning 200 savoli o'girilmagan, tekshiruv ham buni ko'rmagan. Endi savollar `src/i18n/ru/quiz/<mavzu>.json` da (id bo'yicha: savol, 4 variant, izoh), mavzu ochilganda yuklanadi (`translateQuiz`, `src/i18n/locale.ts`). `check-locale.mjs` har savolni talab qiladi.
- **Sinov belgisi:** qo'shimcha til tanlanganda logo yonida va menyuda kichik "sinov" belgisi (`TrialMark`), menyuda xato haqida yozish uchun contact@quarkneuro.com. Foydalanuvchi qarori: mutaxassis ko'rmasdan, sinov sifatida chiqadi.
- **Solishtirish:** 4205 juft matnda raqam, chap/o'ng, old/orqa inglizchasi bilan avtomatik solishtirildi; bitta rod xatosi tuzatildi (верхний мозговой парус).
- **Qaraqalpaqsha:** shu bosqichda menyuda "tayyorlanmoqda" edi, keyingisi LANG-5.
- **Google:** ruscha sahifalar yaratilmaydi, sitemap 29 manzilligicha.

## LANG-5 — qoraqalpoqcha interfeys (2026-12-30, `quark/kaa`)

- **Nima:** hamma tugma, menyu va xabar qoraqalpoqcha (318 interfeys yozuvi, 463 ibora: AI paneli, MRT, insult, shikastlanish, viktorina tugmalari), 22 tuzilma nomi, 5 tuzilma matni. Menyuda "sinov" belgisi bilan.
- **Qolgani o'zbekcha ko'rinadi:** dars, kesim, sindrom, viktorina savollari, qolgan nomlar (`uzbekRest`, `src/i18n/locale.ts`). Yig'ma gapning bitta bo'lagi o'girilmagan bo'lsa, gap butunlay o'zbekcha chiqadi, ikki til aralashmaydi.
- **Nega to'liq emas:** rasmiy darslikda (2019) mayda tuzilmalar nomi yo'q, o'ylab topilgan atama saytga tushmasligi kerak.
- **Tekshiruv:** `check-locale.mjs` har tugma va xabarni, 2016 yil alifbosini tekshiradi. So'z ildizlari darslik matni bilan solishtirildi (bitta xato: bárqulla); darslikda yo'q ildizlar (brauzer, akkaunt, kabi) solishtirilmagan. Shriftda yo'q ǵ `pipeline/tools/geist_gacute.py` bilan yasalgan.
- **Faqat havola bilan ochiladi:** `quarkneuro.com/?til=qaraqalpaqsha` (`src/i18n/invite.ts`). Boshqalar menyusida avvalgidek "tayyorlanmoqda". Qulf emas, matn ochiq kodda turadi. Hammaga ochish: `LINKS` dan olib tashlash.
- **Qoldi:** qoraqalpoq tilini biladigan o'quvchi ko'rmagan (jadval: `glossary/review/`, gitignore); shubhali: "oshaq" (o'choq), "qarıq aralıǵı" (pushta), "nerv jolı"; AI'ning qoraqalpoqcha javobi sinalmagan (pullik).

## UI-LIGHT — standart ko'rinish yorug' (2026-12-30, `quark/kaa`)

- **Qaror (foydalanuvchi):** sayt birinchi ochilganda yorug' rejimda. Qorani o'zi tanlagan odamda (`na:theme` = `dark`) qora qoladi, menyudagi almashtirgich o'zgarmagan.
- **Qayerda:** `initialTheme` (`src/store/useAtlas.ts`), `index.html` (yuklanish ekrani, saqlangan tanlov birinchi chizilishdan oldin o'qiladi, `theme-color`), matnli sahifalar (`scripts/page-shell.mjs`: endi tizim rejimiga emas, shu tanlovga qaraydi).
- **Nom:** saytda ko'rinadigan "Neuro Atlas" qolmagan. "NeuroAtlas" faqat JSON-LD `alternateName` da, QUARK-1 qarori bo'yicha.
- **Rasmlar:** tuzilma sahifalaridagi 24 ta rasm yorug' fonda (`scripts/render-structures.mjs`). Kadr qora fonda o'lchanadi, rasm yorug'da olinadi; miyacha va uzunchoq miyaga faqat rasmda shisha tusi beriladi. `og.jpg` hali qora.
- **Qoldi:** atlasning o'zida yorug' rejimda shaffof miya ichidagi miyacha va uzunchoq miya oqish (`ShellGhost`, `src/scene/outline.ts`).

## TOUR-1 — birinchi kirganda tanishuv (2026-12-30, `quark/tour`)

- **Nima:** saytga birinchi kirgan odam yetti bo'limli tanishuvni ko'radi: aylantirish, qismlarga ajratish, kesim va MRI, o'choq, insult, viktorina, AI yordamchi. "O'tkazib yuborish" darrov atlasga olib o'tadi. Keyingi kirishda chiqmaydi (`na:tour`), tuzilma havolasi bilan kirganda ham. Qayta ochish: "boshqa" menyusi → "Atlas bilan tanishuv" yoki `?tour`.
- **Oyna ichida haqiqiy atlas:** alohida sahna yo'q. `.scene` sahifa ustiga chiqariladi va `clip-path: polygon()` bilan kesiladi; atlasni ochish = oynaning kengayishi, holat saqlanadi. Model oynaning o'rtasida turishi uchun `BrainScene.setStage`.
- **Shakllar:** `src/ui/tour/shapes.ts`, har shakl 240 burchakdagi masofa, shuning uchun biri ikkinchisiga silliq o'tadi: doira, olti burchak, ark, quti, tomchi, to'lqinli doira, xabar pufagi.
- **Ko'rsatkichlar:** "Quark" o'zi yuradi (`scenes.ts`, `play`), odam oynaga kirsa to'xtaydi va "You" chiqadi.
- **Har bo'limda** mutaxassis uchun alohida satr bor.
- **AI bo'limi tayyor misol:** so'rov yuborilmaydi, javob atlasning o'z matni; bu oynada yozib qo'yilgan.
- **Tillar:** uz, en, ru, kaa (`phrases/tour.json`). Source Serif 4 da ǵ yo'q, g va urg'udan yig'iladi. Qoraqalpoqcha avvalgidek faqat havola bilan.
- **Safari:** SVG ichidagi filtr chizilmaydi (soya `svg` elementida); qutidan chiqib turgan panel iz qoldiradi (`will-change` bilan alohida qatlam).
- **Tekshiruv:** `NA_URL=… scripts/or-lock.sh node scripts/shot-tour.mjs <papka> desktop|phone uz|en|ru|kaa`; iPad simulyatorida Safari.
- **Qoldi:** haqiqiy telefonda sinalmagan; qoraqalpoqcha matnni til biladigan odam ko'rmagan; ruschani mutaxassis ko'rmagan. O'choq bo'limida kadr tezligi yo'lda 30 atrofida (dars modeli almashayotganda).

## TOUR-2 — tanishuv atlasning hamma qismidan (2026-12-30, `quark/tour`)

- **Sabab (foydalanuvchi):** TOUR-1 da O'rganish qismidan deyarli hech narsa yo'q edi. Endi 14 bo'lim. Atlas: qidiruv, qismlar, qatlamlar, po'stloq xaritalari, kesim va MRI, jarrohlik yo'lagi, insult. O'rganish: likvor darsi, kesim plastinkalari, kortikospinal yo'l, o'choq, viktorina. Oxirida AI. Sarlavha ustida bo'lim nomi (Atlas yoki O'rganish) turadi.
- **Shakllar:** har bo'limniki boshqa, 14 ta (`shapes.ts`).
- **Oxiri:** "Pastga" oxirgi oynada ham bor, bosilsa atlas ochiladi; yana surilsa ham (`PULL`). Oxirgi oynaga olib kelgan surishning o'zi atlasni ochib yubormaydi, sahifa avval to'xtashi kerak (`resting`).
- **Qidiruv haqiqiy:** odam o'zi yozib topishi mumkin; sensorli ekranda klaviatura oynani yopmasligi uchun faqat ko'rsatiladi.
- **Uzoq bo'limga sakraganda** oradagilar yuklanmaydi (`passing`).
- **Sinov:** `shot-tour.mjs` bo'limlarni uchta brauzerga bo'ladi, shuning uchun undagi kadr tezligi band kompyuterniki.

## NET-1 — yuklash foizda qotib qolardi (2026-12-30, `quark/tour`)

- **Belgi:** foydalanuvchining telefonida sayt 19 daqiqadan keyin ham 33% da turgan. Fayllar va server joyida edi.
- **Sabab:** model ~500 alohida fayldan yig'iladi. So'rovda kutish chegarasi ham, qayta urinish ham yo'q edi: mobil aloqa uzilmasdan jim qolsa, `fetch` abadiy kutadi, 12 ta "ishchi" birin-ketin osiladi. Uzilgan yoki 503 qaytargan fayl esa indamay tashlab ketilardi (modelda teshik).
- **Tuzatish:** `src/scene/steady.ts` `fetchSteady()`: 6 s (keyin 12, 25, 45 s) davomida bitta ham bayt kelmasa uzib qayta so'raydi; uzilish va 5xx da ham. Faqat 404 kabi javob xato hisoblanadi. Draco dekoderi ham shu orqali olinadi.
- **Sinov:** siqilgan modellar va nosoz server (50 ta fayl: javobsiz, yarmida to'xtagan, uzilgan, 503). Eski kod 20% da qotdi, yangisi 32 s da ochildi, yo'qolgan qism 0. Sog'lom aloqada ~2 s.
- **QOLDI:** birinchi ochilish og'ir: ~1 MB asosiy fayl va ~500 so'rov. Modellarni bir nechta to'plamga yig'ish kerak.

## NET-2 — birinchi ochilish 2–3 barobar tez, tanishuv toza atlas bilan yopiladi (2026-12-31, `quark/tour`)

- **Belgi:** foydalanuvchi: "hali ham kechikish juda katta"; tanishuvdan keyin atlas bodomsimon tana tanlangan holda ochilgan.
- **Sabab 1:** ochilishda 492 ta kichik fayl so'ralardi (6 MB). Har javob ~0.33 s kutadi, 12 tadan: tez internetda ham 14.7 s faqat kutish.
- **Tuzatish 1:** `scripts/mesh-packs.mjs` (Vite plugini) build paytida modellarni qatlam bo'yicha to'plamga yig'adi (`packs/<nom>-<hash>.bin`, gzip). `gross` ikkiga bo'lingan: `gross-1` miyaning o'zi (2.4 MB, atlas shu bilan ochiladi), `gross-2` tomir, nerv, suyak, pardalar (3.1 MB, orqadan qo'shiladi).
  - Birinchi to'plam `index.html` dagi kichik skript bilan asosiy fayldan oldin so'raladi (`__firstPack`).
  - `src/scene/packs.ts`: kelgan sari ochadi, Cache Storage'da saqlaydi (`na-packs`), eski versiyalarni o'chiradi. To'plam yo'q yoki brauzer eski bo'lsa, fayllar avvalgidek bittadan olinadi. Dev'da to'plam yo'q.
  - `steadyStream()` (`steady.ts`): uzilsa boshidan emas, to'xtagan joyidan davom etadi (Range).
  - QOIDA: `linkCorridor` va `linkStroke` faqat hamma qism kelgach ulanadi, aks holda yo'lda tomir "yo'q" deb o'lchanardi. `FIRST` ro'yxati `packs.ts` va `mesh-packs.mjs` da bir xil bo'lsin; `check-site.mjs` to'plamlarni bayt darajasida tekshiradi.
- **Sabab 2:** oxirgi bo'limdagi AI namunasi bodomsimon tanani tanlaydi, "Pastga" esa oynadagi holatni saqlab ochardi. Endi oxiridan toza atlas ochiladi ("Atlasda ochish" tugmasi avvalgidek).
- **O'lchov** (telefon o'lchami, protsessor 4 barobar sekin, 330 ms kechikish): 6 Mbit/s 22.5 → 7.4 s; 1.5 Mbit/s 45.4 → 23.2 s; ikkinchi kirish 6.7 va 10.5 s. Uzilishli aloqada 492 qismning hammasi keldi.
- **QOLDI:** asosiy fayl ~1 MB (siqilgan).

## TOUR-3 — tanishuv haqiqiy telefonga sig'adi, logo, kompyuterda bo'limlar qatori (2026-12-31, `quark/tour`)

- **Belgi (foydalanuvchi):** kompyuterda bo'shroq, telefonda zo'rg'a sig'yapti, pastdagi tugma noto'g'ri joyda, logo yo'q.
- **Sabab:** sinov 390×844 da edi, brauzer panellari bilan esa sahifaga ~664 px qoladi. 14 bo'limdan 10 tasida matn ekrandan chiqqan, "Pastga" 12 tasida boshqa narsaning ustida turgan.
- **Telefon:** matn kerakli joyni oladi, oyna qolganini (`grid-template: minmax(0, 1fr) auto`); teng tomonli shakllar `measure()` da o'rtaga qo'yiladi (`EVEN`). Balandlik 740 px dan kam bo'lsa ikkinchi (mutaxassislar uchun) xatboshi yashirinadi. Nuqtalar o'rniga "3 / 14".
- **"Pastga"** endi har bo'limda "Atlasda ochish" yonida (`.tour-go`). Ruscha "Листайте вниз" → "Дальше" (sig'masdi).
- **Logo:** `QuarkMark` + `QuarkWordmark`.
- **Kompyuter (≥1100 px):** nuqtalar pastdagi 14 nomli qatorga aylanadi (`TourScene.short`), birinchi bo'limda atlas raqamlari (`COUNTS`, ma'lumotdan sanaladi).
- **Qoraqalpoqcha:** yangi so'zlar faqat saytda bor shakllardan; ro'yxat `glossary/review/quark-neuro-tanishuv-kaa.csv` oxirida.
- **QOIDA:** telefon sinovi 390×664 da. `scripts/audit-tour.mjs` — 4 til × 12 o'lcham: matn, tugmalar, tepa va bo'limlar qatori sig'ishi (0 xato bo'lsin).

## MAKER-1 — QuarkSci logosi ortida asoschi kartasi (2027-01-01, `quark/tour`)

- **Belgi (foydalanuvchi):** pastdagi QuarkSci logosi odamni GitHub'ga otib yuborardi. Endi u asoschi haqidagi kichik kartani ochadi.
- **Ko'rinish:** rasm doirasi va ism kapsulasi qutidan alohida, unga faqat pastdan suyuq bo'yin bilan ulangan. Logodan tomchi chiqadi → quti → ism → teal doira → rasm to'lqin bilan tealni tepaga surib chiqaradi (~1.5 s).
- **Kod:** `src/ui/Maker.tsx` (`useMaker`, `QuarkSciSeal`, `useDrops`), `morph.ts` `liquids`/`everyFrame`, `glassPass.ts` `pool` materiali (`DROPS` ta shakl bitta shishada), `BrainScene` `morphsMoving`.
- **Brand kitlar:** Falcon Atlas va Visus belgilari o'z kitidan (`src/assets/brand/*.svg`, yorug'/qora), havolalar ularning saytiga. Quark Neuro faylida chet bo'shlig'i yo'q, shuning uchun qatorda `padding: 3px`.
- **Gap foydalanuvchiniki:** "miya", "2D/3D" atayin aytilmagan, o'quvchi o'zi topadi. Kelishmasdan o'zgartirilmasin.
- **LinkedIn:** kompaniya sahifasi ochilgach tugma va `sameAs` qo'shiladi.
- **Qoraqalpoqcha:** 9 ta ibora do'st tekshiruvini kutmoqda (`glossary/review/quark-neuro-asoschi-kaa.csv`, faqat diskda).
- **Tekshiruv:** `scripts/audit-maker.mjs` — 4 til × 10 o'lcham (0 xato bo'lsin). Haqiqiy telefonda ko'rilmagan.
- **Telefonda qayerda (MAKER-2):** uch nuqta menyusida "Atlas haqida" ostida oddiy "Founder" qatori (rasm va ismsiz, faqat telefonda: `usePhone`). Rad etilgan joylar: About matni orasi, asosiy ekran, logoning o'zi (atlas haqidagi ma'lumot muhimroq).
- **Yonbosh telefon:** karta 540 px kenglikda, loyihalar uch ustunda; avval rasm va ism tepadan chiqib ketardi. `audit-maker.mjs` endi 12 o'lcham.

## KAA-1 — birinchi qoraqalpoqcha dars (2027-01-01, `quark/tour`)

- **Nima:** "Qorinchalar va likvor" darsi to'liq qoraqalpoqcha (`src/i18n/kaa/phrases/lessons.json`): matn, klinika, modeldagi yorliqlar, savollar.
- **Qoida:** oddiy so'z 8-sinf darsligidan; darslikda yo'q atama lotincha qoladi, o'ylab topilmaydi.
- **Ochiq savol:** ona tilida so'zlashuvchi talaba "miy paǵanası" dedi, darslikda esa ustun "baǵana" ("omırtqa baǵanası", 51 marta; "paǵana" yo'q). Hozir talabaniki turibdi.
- **Qoldi:** darsni hali hech kim o'qib tasdiqlamagan; 6-qadamda bitta tuzilma nomi va kesim nomlari o'zbekcha; telefonda uzun yorliqlar qisqaradi.

## KAA-2 — uchala asosiy dars va kesim nomlari qoraqalpoqcha (2027-01-01, `quark/tour`)

- **Nima:** "Shúyel tárizli dene hám komissuralar" (7 qadam) va "Gippokamp, fornix hám yad sheńberi" (6 qadam) — `phrases/lessons.json`; kesimlarning nomlari — `phrases/data.json`.
- **KAA-1 savoliga javob:** ona tilida so'zlashuvchi talaba birinchi darsga "zo'r chiqibdi" dedi va "omırtqa paǵanası" deb yozdi. Darslikda "baǵana", saytda "paǵana" qoladi. Lotincha atamalar haqidagi savolga javob bermagan.
- **Tekshirildi:** har bir qadam telefon va kompyuter o'lchamida ochildi, matn sig'adi; kompyuterda yorliqlar butun, telefonda 7 tasi qisqaradi.
- **Ona tilida so'zlashuvchining javobi (2027-01-01):** "yad", "teńiz atı", "qoshqar múyizi", "gúbelek", "nawqas", "isik", "tutqanaq" to'g'ri. So'rg'ichsimon tana = "sorǵısh sıyaqlı dene", dumli yadro = "quyrıqlı yadro" — darslar, kesim nomi va atlas nomlariga kiritildi. Tishsimon pushta = "tis tárizli qır": talaba "bizda o'zbekchasi qo'llanadi, ayrim manbalarda shunday" dedi, shuning uchun matnda lotinchasi yonida. "Doǵa" (ravoq) darslikda bor ("gabırǵalar doǵaları").
- **Qoldi:** bu ikki darsni ona tilida so'zlashuvchi to'liq o'qimagan; nerv yo'llari darslari, testlar va kesimlarning ichki matni o'zbekcha.
