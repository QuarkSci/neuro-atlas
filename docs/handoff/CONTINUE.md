# Davom ettirish: yangi chat uchun (2026-12-27)

**Atlas ishining yagona boshlanish hujjati.** Yangi chatga pastdagi "1. Asosiy prompt" ni nusxalang; aniq ish tanlagan bo'lsangiz, 2-bo'limdagi promptni.
Tafsilot: `docs/HISTORY.md` (kerakli bo'limni `grep` qiling). Jarrohlik simulyatori: `docs/handoff/NEW-CHAT.md`.
Bu hujjatning eng yangi nusxasi `atlas/focal-mri` branchida (`.claude/worktrees/atlas-pro`), u birlashtirilguncha `neuro-atlas-sx` dagi nusxa ham to'g'ri.

## Holat

| Nima | Qayerda | Holat |
|---|---|---|
| Asosiy ish branchi | `int/rl`, papka `/Users/apple/Documents/Loyihalar/neuro-atlas-sx` | testlardan o'tgan (`2701cb9`), **GitHub'ga yuborilmagan** |
| Asosiy OR | `sx/main` (`a6046ae`) | GitHub bilan bir xil; atlasning yangi ishlari **yo'q** |
| `master` | `/Users/apple/Documents/Loyihalar/neuro-atlas` (`60d6655`) | GitHub'dan **1 commit orqada** (`0b10dba`: sayt domeni, 2026-12-26); atlasning yangi ishlari **yo'q** |
| Eng yangi kod | `.claude/worktrees/atlas-pro`, branch `atlas/focal-mri` | erkin o'choqlar MRI'da: **namuna tayyor, commit qilingan, foydalanuvchi hali ma'qullamagan** |
| Jonli sayt | https://quarkneuro.com, GitHub `master` dan o'zi yangilanadi | ishlayapti, lekin eski atlas; pastda "Saytga chiqarish" |

**Xavf:** `int/rl` dagi commitlar faqat shu Mac'da (`git log --oneline int/rl --not --remotes`). Disk buzilsa, yo'qoladi. Yuborish uchun foydalanuvchi roziligi kerak.

## Qilindi (hammasi `int/rl` da)

| Ish | HISTORY bo'limi |
|---|---|
| Ikkala tomon to'liq, 20 juft egat, haqiqiy to'qimadek kesim, logo, xona tugmasi yuqorida | ATLAS-PRO |
| Liquid Glass hamma brauzerda (Safari ham), panellar tugmadan tomchi bo'lib chiqadi, ixcham pastki panel, gologrammalar | UI-PRO, UI-PRO 2 |
| Aniq ajraladigan ranglar, rang asosi, rang ajratolmaydiganlar palitrasi | UI-PRO 3 |
| Yo'lak: jarrohlik yo'li, kesiladigan to'qimalar, Kocher, STN, GPi, Vim | YO'LAK |
| Silliq ko'rinish almashishi, kub menyusi | KUB |
| Kesimlarda MRI: T1, T2, PD, 7T, slayder, klinik ko'rinish, o'lchash, DBS nishonlari | KESIMDA MRI |
| Butun bosh MRI'si uch tekislikda; insult 10 arteriya, 45 shox; MRI, Yo'lak, Insult tugmalari hamma joyda | HAMMA JOYDA |
| 3D modelning o'z kesimida MRI: T1, T2, butun bosh, to'qima bilan aralashtirish, yorqinlik va kontrast | KESIMDA MRI 3D |
| Insult MRI'da va modelning o'z kesimida, 1 soatdan 6 oygacha: DWI, ADC, FLAIR, T2, T1 | INSULT MRI'DA |

Oxirgi tekshiruv (2026-12-27, `int/rl` ning o'zida): `or-verify` 27/27, atlasning 14 ta sinovi, tsc va build xatosiz.

## Hozir qilinayotgan ish

**Erkin o'choqlar MRI'da, namuna** (`atlas/focal-mri`). Insult MRI'da va 3D kesimda to'liq tayyor, `int/rl` da.
Ko'rish: http://localhost:3025 → kesimlardan B5 (ichki kapsula) → Shikastlanish → Nuqta → plastinkani bosing → "MRI da, infarkt sifatida".
Tekshirish: `NA_URL=http://localhost:3025/ scripts/or-lock.sh node scripts/shot-focalmri.mjs <papka> [--phone]`.

1. **Avval foydalanuvchi javobi:** namuna ma'qulmi?
2. Ma'qul bo'lsa: bir nechta o'choq MRI'da birga (hozir faqat tanlangani), qolgan plastinkalar, yorug' va qora rejim, `or-verify` to'liq, atlasning 14 ta sinovi, WebKit, hujjat, commit.
3. Keyingi alohida ish: skleroz o'choqlari MRI'da. Ular infarktdan boshqacha ko'rinadi, namunaga kirmagan (`FocalLesion.t` va `gd` skleroz uchun).
4. Modelda yo'q: shish va o'rta chiziq siljishi, qon quyilishi (SWI), penumbra va kollaterallar (PWI–DWI nomuvofiqligi), laminar nekroz.
5. "Taxminiy" egri chiziq nuqtalariga manba topish (`src/data/strokeMri.ts`, `rough`).

## Saytga chiqarish (quarkneuro.com)

**Sana belgilanmagan.** `master` ga har push saytni ~1 daqiqada yangilaydi (`.github/workflows/deploy.yml`). Yangi atlas saytda yo'q, chunki u `int/rl` da. 2026-12-27 da tekshirildi:

- `int/rl` ni GitHub'ga yuborishning o'zi saytni **o'zgartirmaydi**, faqat zaxira nusxa. Yuborilmagan commitlarda kalit yoki taqiqlangan fayl topilmadi.
- `origin/master` + `int/rl` sinov birlashtirishida to'qnashuv yo'q (`git merge-tree`). Haqiqiy birlashtirish va build qilinmagan.
- **To'siq 1, fayllar:** 22-noyabrdan keyin paydo bo'lgan 89 ta 3D fayl (qaysi biri faqat simulyatorga kerakligi ajratilmagan; 91 MB: `gross/sides`, `gross/sulci`, pardalar, pial tomirlar, `volume/tissue.bin.gz`) saytda yo'q, hammasi 404. Ular `meshes-v1` arxivida bo'lishi kerak.
  `pipeline/tools/draco_meshes.py` faqat `.glb` ni oladi, `tissue.bin.gz` ni qo'shmaydi: vosita tuzatilishi kerak. Yangi arxiv alohida `meshes-v2` relizga qo'yiladi va `MESH_RELEASE_TAG` o'zgaruvchisi bilan ulanadi,
  shunda eski sayt buzilmaydi va orqaga qaytish oson. Siqilgan fayllar bilan sayt avval shu Mac'da sinaladi.
- **To'siq 2, qaror:** foydalanuvchi qarori bo'yicha simulyator va kamera kodi `master` ga qo'shilmaydi (`docs/SURGERY.md` 1-qoida, `docs/HANDS.md`). `int/rl` da esa atlas va simulyator birga. Foydalanuvchi tanlaydi:
  (a) saytda simulyator yashiriladi, (b) simulyator ham chiqadi.
- Tartib: qaror → arxiv → `master` dan sinov branchi, shu Mac'da build va testlar → foydalanuvchi ko'rigi → rozilik → `master` ga push → jonli saytni tekshirish.

## Oldinda

**Birinchi navbatda (foydalanuvchi ishtirokida):**
1. Foydalanuvchi ko'rigi: Safari'da http://localhost:3025 (erkin o'choq namunasi) va http://localhost:3021 (MRI, yo'lak). Hali fikr bildirmagan.
2. Haqiqiy telefonda sinash. Hozirgacha faqat telefon o'lchami taqlid qilingan. Firefox ham sinalmagan.
3. `int/rl` ni GitHub'ga yuborish (zaxira) va saytga chiqarish. **Rozilik berilmagan**, E va G promptlar.

**Yangi imkoniyatlar (foydalanuvchi tanlaydi):**
4. MRI'da o'choqlar: "Hozir qilinayotgan ish" ning 2-5-bandlari.
5. "Tarqatish" o'rniga "Insult". Hozircha "Tarqatish" joyida qoladi, bu foydalanuvchi qarori; o'zi aytmaguncha tegilmaydi.
6. 7T MRI ning 0,1 mm asli (4,7 GB). Yuklash uchun rozilik kerak.
7. Yo'lak: Frazier va Keen yo'llari (inion va eshituv yo'lini modelda ishonchli topish kerak).
8. Jarrohlik simulyatori: pterionalda ham boshni burish, tomir pulsatsiyasi, qon oqishi, bilak bukilishi (`NEW-CHAT.md`, "Keyingi qadamlar" 6).
9. Mavzu viktorinasi + Anki, kontent (Glasser, Destrieux, Desikan, JHU) (`PLAN.md` 5-bo'lim va `CLAUDE.md`).

**Ma'lum kamchiliklar:**
- 3D model va MRI boshqa-boshqa odamlarniki: MRI'dagi insult hududi va yo'lakda o'rtacha ~6 mm xato (ekranda yozilgan). O'rganish uchun, operatsiya rejasi uchun emas.
- Atlasda yo'q tomirlar: gippokamp, labirint, orqa miya arteriyalari, ko'prikning ko'p mayda arteriyalari va boshqalar. Har kartada yozilgan (`src/data/stroke.ts`, `gap`).
  Villiz halqasi orqali keladigan qon hisobga olinmagan.
- Kontent va arteriya havzalari mutaxassis (nevrolog, neyroxirurg) ko'rigidan o'tmagan.
- 7 tuzilmaning chap va o'ng jufti farq qiladi; miyacha varaqlari sxematik; kalkarin egat sayoz (manba shunday).
- `audit-sections`: 22 plastinkadan 7 tasida chegaralar ustma-ust (eski, `master` da ham shunday).

## Qanday ishlanadi

- **Ko'rish** (server to'xtagan bo'lsa): `neuro-atlas-sx` papkasida `node node_modules/.bin/vite --port 3021 --strictPort`, fonda. `curl` 200 bersa, yangisini ochmang.
- **Yangi ish:** `.claude/worktrees/atlas-pro` da `int/rl` dan yangi branch: `git switch -c atlas/<nom> int/rl`. Serveri:
  `node node_modules/.bin/vite --config scripts/vite-worktree.config.mjs --port 3025 --strictPort`. `int/rl` ga to'g'ridan-to'g'ri yozilmaydi.
- **Tartib:** avval kichik namuna rasm bilan → foydalanuvchi ma'qullaydi → to'liq qilinadi → testlar → branch'ga commit → birlashtirish alohida rozilik bilan.
- **Testlar** (bir vaqtda bitta brauzer; test paytida o'sha papkada hech narsa tahrirlanmaydi, `.md` ham: Tailwind sahifani qayta yuklaydi):
  `NA_URL=http://localhost:3025/ scripts/or-verify.sh <papka>` (to'liq, 27 skript); atlas uchun `scripts/or-lock.sh node scripts/<x>.mjs <papka>`:
  `shot-use.mjs [mri|plan|places]`, `shot-stroke.mjs [numbers|pictures]`, `shot-corridor.mjs`, `shot-mri.mjs`, `shot-views.mjs`, `shot-cutmri.mjs`, `shot-strokemri.mjs [--phone] [--light]`, `shot-cutstroke.mjs [--phone]`, `audit-smallstroke.mjs [--all]` (papkasiz), `shot-focalmri.mjs [--phone]`. **Hammasiga `NA_URL=http://localhost:3025/` kerak**, bo'lmasa 3019 ni qidirib yiqiladi. `<x>` ning tartibi: avval papka, keyin qism.
- **Safari:** foydalanuvchi Safari'da ishlaydi, shuning uchun har ko'rinish WebKit'da ham tekshiriladi: `swiftc -O scripts/wkshot.swift -o <vaqtinchalik>/wkshot`, keyin
  `scripts/or-lock.sh <vaqtinchalik>/wkshot http://localhost:3025/ 1280 800 steps.json` (qadamlar formati fayl boshida; 85 s da o'zi to'xtaydi).
- **Commit oldidan:** `npx tsc -p tsconfig.app.json --noEmit && npm run build && rm -rf dist`. Xabar o'zbekcha: nima va NEGA. Fayllar nomi bilan qo'shiladi, `git add -A` yo'q.
- **Commit qilinmaydi:** `data/raw`, `public/meshes`, `pipeline/.venv`, `scripts/_ap_vite.config.mjs`, `*-out/`. Tegilmaydi: `master` papkasidagi `public/brand/`, `scripts/_x_tmp.mjs`.
- **Taqiq:** `git push --force`, `rm -rf data/raw/*`, `rm -rf public/meshes/*`; umumiy `public/meshes` dagi mavjud fayl ustidan yozish; CC BY-ND manba; kalitlarni repoga yozish.
- **Rozilik kerak:** `int/rl`, `sx/main`, `master` ga birlashtirish, GitHub'ga yuborish, yangi fayl yuklash (nomi, manbasi, hajmi aytiladi).
- **Sifat:** klinik raqam manbali (DOI Crossref'da) yoki "taxminiy" deb yoziladi. Har yangi funksiyada tadqiqotchi yoki neyroxirurg darajasi ham bo'ladi, nima uchun kerakligi oddiy tilda aytiladi.
- **Javoblar** oddiy o'zbekcha, kod izohlari inglizcha.
- Namuna rasmlar va video: `/Users/apple/Documents/Loyihalar/neuro-atlas-ref/` (repoga qo'yilmaydi).

---

# PROMPTLAR

## 1. Asosiy prompt

```text
Neuro Atlas ishini davom ettiramiz. Avval shu hujjatni to'liq o'qing:
/Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md
Keyin haqiqiy holatni tekshiring (git status, oxirgi commitlar, http://localhost:3025 va 3021 ishlayaptimi; ishlamasa, yoqing).
Erkin o'choqlar MRI'da namunasi atlas/focal-mri branchida tayyor, men uni hali ma'qullamaganman: rasmini qayta ko'rsating va javobimni kuting.
Menga qisqa ayting: qayerdamiz, quarkneuro.com ga chiqarish uchun nima qoldi va "Oldinda" ro'yxatidan qaysi birini tavsiya qilasiz.
Har ishda avval kichik namunani rasm bilan ko'rsating, ma'qullasam to'liq qiling, tekshiring va branchga commit qiling.
Hammasi professional darajada bo'lsin, qancha vaqt ketishidan qat'iy nazar. Javoblar oddiy o'zbekcha.
Birlashtirish, GitHub'ga yuborish va saytga chiqarish faqat mening rozligim bilan.
```

## 2. Aniq ish uchun promptlar

### A. Ko'rikdan keyingi tuzatishlar

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Men http://localhost:3025 ni ko'rdim, kamchiliklar:
1) ...
2) ...
(rasmlar ilovada). atlas/focal-mri branchida davom eting, har birining sababini toping, tuzating, Safari dvigatelida ham tekshiring.
Oldin/keyin rasmini ko'rsating va branchga commit qiling. Birlashtirmang.
```

### B. Erkin o'choqlar: namunani to'liq qilish (bu promptni yuborish = namuna ma'qul)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Erkin o'choqlar namunasi ma'qul.
atlas/focal-mri branchida to'liq qiling: bir nechta o'choq MRI'da birga ko'rinsin, qolgan plastinkalarda ham tekshirilsin, yorug' va qora rejimda, telefonda ham.
Klinik raqamlar manbali bo'lsin, topilmasa "taxminiy" deb yozing. Hamma testlardan keyin commit qiling, birlashtirmang.
```

### C. Telefon va Firefox tekshiruvi

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Saytni haqiqiy telefonimda va Firefox'da sinaymiz.
Telefondan shu Mac'dagi saytga bir xil Wi-Fi orqali qanday kirishni oddiy qadamlar bilan ayting va nimalarni bosib ko'rishim kerakligini ro'yxat qiling
(MRI, yo'lak, insult, kub, kesim, panellar). Men topganlarimni yozaman, siz sababini topib tuzatasiz. Yangi branchda ishlang, birlashtirmang.
```

### D. (bajarildi) Insult int/rl ga birlashtirildi: 2026-12-27, `2701cb9`

### E. GitHub'ga zaxira (bu promptni yuborish = rozilik; sayt o'zgarmaydi)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Roziman: int/rl va atlas/focal-mri branchlarini GitHub'ga yuboring.
Oldin tekshiring: git fetch, commitlarda kalit yoki taqiqlangan fayl yo'qligi. --force ishlatmang, sx/main va master ga tegmang. Keyin CONTINUE.md dagi holatni yangilang.
```

### G. quarkneuro.com ga chiqarishga tayyorlash (push alohida rozilik bilan)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md dagi "Saytga chiqarish" bo'limini o'qing.
Yangi atlasni quarkneuro.com ga chiqarishga tayyorlang. Avval mendan so'rang: simulyator saytda yashirilsinmi yoki u ham chiqsinmi.
Keyin 3D fayllar arxivini tayyorlang (tissue.bin.gz ham), yangi branchda master bilan birlashtirib, saytni shu Mac'da siqilgan fayllar bilan sinang va rasmda ko'rsating.
Reliz yaratish, master ga birlashtirish va push qilishdan oldin rozligimni so'rang.
```

### F. Jarrohlik simulyatori

```text
Neuro Atlas jarrohlik simulyatori. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md va shu papkadagi NEW-CHAT.md ni o'qing.
Vazifa: pterional operatsiyada ham bosh yonga burilsin (namuna: RL-F1.md), keyin miya tomirlari pulsatsiyasi (_pulse_dist atributi tayyor).
int/rl dan yangi branch oching. Har birida avval namunani rasmda ko'rsating, ma'qullasam to'liq qiling, or-verify to'liq o'tsin. Birlashtirmang.
```
