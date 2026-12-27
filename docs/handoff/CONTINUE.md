# Davom ettirish: yangi chat uchun (2026-12-28)

**Atlas ishining yagona boshlanish hujjati.** Yangi chatga pastdagi "1. Asosiy prompt" ni nusxalang; aniq ish tanlagan bo'lsangiz, 2-bo'limdagi promptni.
Tafsilot: `docs/HISTORY.md` (kerakli bo'limni `grep` qiling). Jarrohlik simulyatori: `docs/handoff/NEW-CHAT.md`.
Eng yangi nusxa shu: `int/rl` branchi, `neuro-atlas-sx` papkasi. `.claude/worktrees/atlas-pro` dagi nusxa eskirgan.

## Holat

| Nima | Qayerda | Holat |
|---|---|---|
| Asosiy ish branchi, eng yangi kod | `int/rl`, papka `/Users/apple/Documents/Loyihalar/neuro-atlas-sx` | saytdagi hamma narsa + to'liq erkin o'choqlar MRI'da (`c072ed4`, 2026-12-28), testlardan o'tgan. Oxirgi birlashtirish **faqat shu Mac'da**, GitHub'da yo'q |
| Asosiy OR | `sx/main` (`a6046ae`) | GitHub bilan bir xil; atlasning yangi ishlari **yo'q** |
| `master` | GitHub'da = `release/site`; Mac'dagi `/Users/apple/Documents/Loyihalar/neuro-atlas` papkasi hali eski (`60d6655`), `git pull` kerak | yangi atlas, saytga shu chiqadi |
| Yangi ish joyi | `.claude/worktrees/atlas-pro`, hozir `atlas/focal-full` | `int/rl` ga birlashtirilgan; keyingi ish uchun shu yerda `int/rl` dan yangi branch ochiladi |
| Jonli sayt | https://quarkneuro.com | yangi atlas, operatsiya xonasisiz (2026-12-27) |

**Zaxira:** ikkala branch 2026-12-27 da foydalanuvchi roziligi bilan GitHub'ga yuborildi. Keyingi yuborishlar uchun yana rozilik kerak. **Xavf:** `public/meshes` dagi 89 ta yangi 3D fayl (91 MB) va `data/raw` git'da yo'q, faqat shu Mac'da.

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
| Erkin o'choqlar MRI'da: bir nechta o'choq birga, har birining yoshi alohida, hamma plastinkada | Erkin o'choqlar MRI'da |

Oxirgi tekshiruv (2026-12-28, `int/rl` ning o'zida, `c072ed4`): `or-verify` 27/27, atlasning 18 ta sinovi, tsc va build xatosiz. Haqiqiy telefon va Firefox sinalmagan.

## Hozirgi yo'nalish: AI

**AI: Neuro Atlas AI (AI-7), 1-bosqich namunasi tayyor** (`atlas/ai-account`, birlashtirilmagan): Google bilan kirish, uch tugma, kunlik limit; server va model soxta, faqat mahalliy serverda ko'rinadi. Foydalanuvchi ko'rigini kutyapti. Keyingisi 2-bosqich (Supabase + OpenRouter, $5.80; hisoblarni foydalanuvchi ochadi). Qarorlar: HISTORY "AI-7". Mavjud kod: `src/ai/`, `src/ui/AIPanel.tsx`; tarix: HISTORY "AI-1"…"AI-5", reja: `PLAN.md` 5.6.

**Erkin o'choqlar MRI'da: tayyor va `int/rl` ga birlashtirilgan** (2026-12-28). Saytda hali faqat bitta o'choqli namuna; to'liq variantni chiqarish uchun rozilik kerak.
Ko'rish: http://localhost:3021 → B5 (ichki kapsula) → Shikastlanish → Nuqta → plastinkani bosing → "Yana o'choq" → "Barcha o'choqlar MRI da, infarkt sifatida".
Tekshirish: `NA_URL=http://localhost:3021/ scripts/or-lock.sh node scripts/shot-focalmri.mjs <papka> [--phone] [--dark]` va `audit-focalmri.mjs` (papkasiz).

1. Rozilik bilan: GitHub'ga yuborish va saytga chiqarish.
2. Keyingi alohida ish: skleroz o'choqlari MRI'da. Ular infarktdan boshqacha ko'rinadi (`FocalLesion.t` va `gd` skleroz uchun).
3. Modelda yo'q: shish va o'rta chiziq siljishi, qon quyilishi (SWI), penumbra va kollaterallar (PWI–DWI nomuvofiqligi), laminar nekroz.
4. "Taxminiy" egri chiziq nuqtalariga manba topish (`src/data/strokeMri.ts`, `rough`).

## Sayt (quarkneuro.com)

**2026-12-27 da yangi atlas chiqarildi**, operatsiya xonasi va kamera funksiyalarisiz (foydalanuvchi qarori). Branch: `release/site` = `master`. Natijalar: HISTORY "SAYT".

- `master` ga har push saytni ~1 daqiqada yangilaydi. **Rozilik har safar kerak.** Mahalliy serverda simulyator avvalgidek ochiladi, faqat sayt `VITE_SIMULATOR=off` bilan quriladi.
- 3D fayllar `meshes-v2` relizida (1682 model + to'qima hajmi). Yangi model qo'shilsa: `draco_meshes.py --site` → yangi reliz (`meshes-v3`) → `deploy.yml` dagi teg. Eski reliz ustidan yozilmaydi.
- Himoya: `scripts/check-site.mjs` deploydan oldin ishlaydi; biror fayl yetishmasa, eski sayt joyida qoladi.
- Chiqarishdan oldin: toza klonda `npm ci`, arxivni ochish, `VITE_BASE=/ VITE_SIMULATOR=off npm run build`, `check-site.mjs`, `vite preview`, so'ng `node scripts/shot-site.mjs <url> <papka> [--phone] [--light]`. Oxirgisi jonli sayt uchun ham.
- **Orqaga qaytarish:** `master` da chiqarish commitlarini `git revert` qilib push (`--force` siz). Eski holat: `0b10dba`, uning arxivi `meshes-v1` saqlanadi.
- **Sekin:** bu yerdan GitHub serveri 0,2–0,3 MB/s, sayt 50–70 soniyada ochiladi. Tavsiya: CDN (masalan Cloudflare) yoki modellarni bitta faylga yig'ish.
- `release/site` `int/rl` ga qaytarildi (`b39e2ed`, 2026-12-27): yangi ishlar yana `int/rl` dan boshlanadi. Keyin `master` ga to'g'ridan-to'g'ri tushgan ikonka (`dab7a17`) va Google qidiruvi (`39b374d`) ham qo'shildi. `master` ga alohida commit tushsa, uni `int/rl` ga ham qaytaring.

## Oldinda

**Birinchi navbatda (foydalanuvchi ishtirokida):**
1. Foydalanuvchi ko'rigi: Safari'da http://localhost:3021 (erkin o'choqlar, MRI, yo'lak). Safari'da hali fikr bildirmagan.
2. Haqiqiy telefonda sinash. Hozirgacha faqat telefon o'lchami taqlid qilingan. Firefox ham sinalmagan.

**Yangi imkoniyatlar (foydalanuvchi tanlaydi):**
4. MRI'da o'choqlar: "Hozir qilinayotgan ish" ning 2-4-bandlari.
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
  `shot-use.mjs [mri|plan|places]`, `shot-stroke.mjs [numbers|pictures]`, `shot-corridor.mjs`, `shot-mri.mjs`, `shot-views.mjs`, `shot-cutmri.mjs`, `shot-strokemri.mjs [--phone] [--light]`, `shot-cutstroke.mjs [--phone]`, `audit-smallstroke.mjs [--all]` (papkasiz), `shot-focalmri.mjs [--phone] [--dark]`, `audit-focalmri.mjs` (papkasiz). `shot-cutmri` papkani o'zi yaratmaydi: avval `mkdir -p`. **Hammasiga `NA_URL=http://localhost:3025/` kerak**, bo'lmasa 3019 ni qidirib yiqiladi. `<x>` ning tartibi: avval papka, keyin qism.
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
/Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md
Keyin haqiqiy holatni tekshiring (git status, oxirgi commitlar, http://localhost:3021 ishlayaptimi; ishlamasa, yoqing).
Erkin o'choqlar MRI'da tayyor va int/rl ga birlashtirilgan. AI: 1-bosqich namunasi atlas/ai-account branchida, HISTORY "AI-7" ni o'qing; keyingi bosqichni mendan so'rang.
Menga qisqa ayting: qayerdamiz, quarkneuro.com ishlayaptimi va "Oldinda" ro'yxatidan qaysi birini tavsiya qilasiz.
Har ishda avval kichik namunani rasm bilan ko'rsating, ma'qullasam to'liq qiling, tekshiring va branchga commit qiling.
Hammasi professional darajada bo'lsin, qancha vaqt ketishidan qat'iy nazar. Javoblar oddiy o'zbekcha.
Birlashtirish, GitHub'ga yuborish va saytga chiqarish faqat mening rozligim bilan.
```

## 2. Aniq ish uchun promptlar

### A. Ko'rikdan keyingi tuzatishlar

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md ni o'qing. Men http://localhost:3021 ni ko'rdim, kamchiliklar:
1) ...
2) ...
(rasmlar ilovada). int/rl dan yangi branch oching, har birining sababini toping, tuzating, Safari dvigatelida ham tekshiring.
Oldin/keyin rasmini ko'rsating va branchga commit qiling. Birlashtirmang.
```

### B. (bajarildi) Erkin o'choqlar int/rl ga birlashtirildi: 2026-12-28, `c072ed4`

### C. Telefon va Firefox tekshiruvi

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md ni o'qing. Saytni haqiqiy telefonimda va Firefox'da sinaymiz.
Telefondan shu Mac'dagi saytga bir xil Wi-Fi orqali qanday kirishni oddiy qadamlar bilan ayting va nimalarni bosib ko'rishim kerakligini ro'yxat qiling
(MRI, yo'lak, insult, kub, kesim, panellar). Men topganlarimni yozaman, siz sababini topib tuzatasiz. Yangi branchda ishlang, birlashtirmang.
```

### D. (bajarildi) Insult int/rl ga birlashtirildi: 2026-12-27, `2701cb9`

### E. (bajarildi) GitHub'ga zaxira: 2026-12-27, `int/rl` va `atlas/focal-mri`

### G. (bajarildi) quarkneuro.com ga chiqarildi: 2026-12-27

### H. Keyingi yangilanishni saytga chiqarish (bu promptni yuborish = rozilik)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md dagi "Sayt" bo'limini o'qing.
Roziman: tayyor yangi ishlarni quarkneuro.com ga chiqaring, operatsiya xonasi yashirin qolsin. Avval sayt nusxasini shu Mac'da to'liq sinang, keyin chiqaring va jonli saytni tekshiring.
```

### F. Jarrohlik simulyatori

```text
Neuro Atlas jarrohlik simulyatori. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md va shu papkadagi NEW-CHAT.md ni o'qing.
Vazifa: pterional operatsiyada ham bosh yonga burilsin (namuna: RL-F1.md), keyin miya tomirlari pulsatsiyasi (_pulse_dist atributi tayyor).
int/rl dan yangi branch oching. Har birida avval namunani rasmda ko'rsating, ma'qullasam to'liq qiling, or-verify to'liq o'tsin. Birlashtirmang.
```
