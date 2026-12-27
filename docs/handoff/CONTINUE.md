# Davom ettirish: yangi chat uchun (2026-12-27)

**Atlas ishining yagona boshlanish hujjati.** Yangi chatga pastdagi "1. Asosiy prompt" ni nusxalang; aniq ish tanlagan bo'lsangiz, 2-bo'limdagi promptni.
Tafsilot: `docs/HISTORY.md` (kerakli bo'limni `grep` qiling). Jarrohlik simulyatori: `docs/handoff/NEW-CHAT.md`.
Bu hujjatning eng yangi nusxasi `atlas/stroke-mri` branchida (`.claude/worktrees/atlas-pro`). `neuro-atlas-sx` dagi nusxa birlashtirilguncha eski.

## Holat

| Nima | Qayerda | Holat |
|---|---|---|
| Asosiy ish branchi | `int/rl`, papka `/Users/apple/Documents/Loyihalar/neuro-atlas-sx` | testlardan o'tgan (`3732e92`), **GitHub'ga yuborilmagan** |
| Asosiy OR | `sx/main` (`a6046ae`) | GitHub bilan bir xil; atlasning yangi ishlari **yo'q** |
| `master` | `/Users/apple/Documents/Loyihalar/neuro-atlas` (`60d6655`) | GitHub bilan bir xil; atlasning yangi ishlari **yo'q** |
| Eng yangi kod | `.claude/worktrees/atlas-pro`, branch `atlas/stroke-mri` | insult MRI'da va 3D modelning o'z kesimida, 10 arteriyada tekshirilgan: commit qilingan, **`int/rl` ga birlashtirilmagan**, yuborilmagan |

**Xavf:** `int/rl` va `atlas/stroke-mri` dagi commitlar faqat shu Mac'da (`git log --oneline atlas/stroke-mri --not --remotes`). Disk buzilsa, yo'qoladi. Yuborish uchun foydalanuvchi roziligi kerak.

## Qilindi (oxirgi qatordan boshqa hammasi `int/rl` da)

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
| Insult MRI'da va modelning o'z kesimida, 1 soatdan 6 oygacha: DWI, ADC, FLAIR, T2, T1 (`atlas/stroke-mri`) | INSULT MRI'DA |

Oxirgi tekshiruv (2026-12-25, `int/rl` ning o'zida): `or-verify` 27/27, atlasning 10 ta sinovi, tsc va build xatosiz.

## Hozir qilinayotgan ish

**Insult MRI'da: namuna va kichik o'choqlar ma'qullangan, 10 arteriyaning hammasida tekshirilgan (1-band ✅). 3D modelning o'z kesimida ham tayyor (2-bandning birinchi yarmi ✅).** Ko'rish: http://localhost:3025, pastda Insult → O'rta miya arteriyasi → MRI → "Hamma rejim", vaqt slayderi.
Tekshirish: `scripts/or-lock.sh node scripts/audit-smallstroke.mjs --all --sheet <rasm.png>` (136 hudud, ~26 s). To'liq qilish uchun qoladi:
   3D kesim: Insult → kesim tugmasi → DWI. Tekshirish: `scripts/or-lock.sh node scripts/shot-cutstroke.mjs <papka> [--phone] [--only aca,pons]`.
2. Shu ko'rinish Shikastlanish bo'limidagi erkin o'choqlarda.
3. Modelda yo'q narsalar: shish va o'rta chiziq siljishi, qon quyilishi (SWI), penumbra va kollaterallar (PWI–DWI nomuvofiqligi), po'stloqdagi laminar nekroz.
4. "Taxminiy" deb belgilangan egri chiziq nuqtalariga manba topish (`src/data/strokeMri.ts`, `rough`).

## Oldinda

**Birinchi navbatda (foydalanuvchi ishtirokida):**
1. Foydalanuvchi ko'rigi: Safari'da http://localhost:3025 (insult MRI'da, yangi namuna) va http://localhost:3021 (MRI, yo'lak). Hali fikr bildirmagan.
2. Haqiqiy telefonda sinash. Hozirgacha faqat telefon o'lchami taqlid qilingan. Firefox ham sinalmagan.
3. GitHub'ga yuborish va `sx/main` ga birlashtirish. **Rozilik berilmagan.**

**Yangi imkoniyatlar (foydalanuvchi tanlaydi):**
4. Insult MRI'da: yuqoridagi 2-4-bandlar (tavsiya: 2-band, erkin o'choqlar).
5. "Tarqatish" o'rniga "Insult". Hozircha "Tarqatish" joyida qoladi, bu foydalanuvchi qarori; o'zi aytmaguncha tegilmaydi.
6. 7T MRI ning 0,1 mm asli (4,7 GB). Yuklash uchun rozilik kerak.
7. Yo'lak: Frazier va Keen yo'llari (inion va eshituv yo'lini modelda ishonchli topish kerak).
8. Jarrohlik simulyatori: pterionalda ham boshni burish, tomir pulsatsiyasi, qon oqishi, bilak bukilishi (`NEW-CHAT.md`, "Keyingi qadamlar" 6).
9. Mavzu viktorinasi + Anki, kontent (Glasser, Destrieux, Desikan, JHU), sayt deploy (`PLAN.md` 5-bo'lim va `CLAUDE.md`).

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
  `shot-use.mjs [mri|plan|places]`, `shot-stroke.mjs [numbers|pictures]`, `shot-corridor.mjs`, `shot-mri.mjs`, `shot-views.mjs`, `shot-cutmri.mjs`, `shot-strokemri.mjs [--phone] [--light]`, `shot-cutstroke.mjs [--phone]`, `audit-smallstroke.mjs [--all]` (papkasiz). `<x>` ning tartibi: avval papka, keyin qism.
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
Keyin haqiqiy holatni tekshiring (git status, oxirgi commitlar, http://localhost:3025 va 3021 ishlayaptimi; ishlamasa, yoqing) va menga qisqa ayting:
qayerdamiz va "Oldinda" ro'yxatidan qaysi birini tavsiya qilasiz. Ishni men tanlagandan keyin boshlang.
Har ishda avval kichik namunani rasm bilan ko'rsating, ma'qullasam to'liq qiling, tekshiring va yangi branchga commit qiling.
Hammasi professional darajada bo'lsin, qancha vaqt ketishidan qat'iy nazar. Javoblar oddiy o'zbekcha.
Birlashtirish va GitHub'ga yuborish faqat mening rozligim bilan.
```

## 2. Aniq ish uchun promptlar

### A. Ko'rikdan keyingi tuzatishlar

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Men http://localhost:3025 ni ko'rdim, kamchiliklar:
1) ...
2) ...
(rasmlar ilovada). atlas/stroke-mri branchida davom eting, har birining sababini toping, tuzating, Safari dvigatelida ham tekshiring.
Oldin/keyin rasmini ko'rsating va branchga commit qiling. Birlashtirmang.
```

### B. Insult MRI'da: namunani to'liq qilish (tavsiya; bu promptni yuborish = namuna ma'qul)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Insult MRI'da 10 arteriyada tayyor.
"Hozir qilinayotgan ish" dagi 2-band: shu ko'rinish 3D modelning "Kesim ko'rinishi" panelida ham bo'lsin; avval bitta kesimda namunani rasmda ko'rsating.
atlas/stroke-mri branchida davom eting. Klinik raqamlar manbali bo'lsin, topilmasa "taxminiy" deb yozing. Testlardan keyin commit qiling, birlashtirmang.
```

### C. Telefon va Firefox tekshiruvi

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Saytni haqiqiy telefonimda va Firefox'da sinaymiz.
Telefondan shu Mac'dagi saytga bir xil Wi-Fi orqali qanday kirishni oddiy qadamlar bilan ayting va nimalarni bosib ko'rishim kerakligini ro'yxat qiling
(MRI, yo'lak, insult, kub, kesim, panellar). Men topganlarimni yozaman, siz sababini topib tuzatasiz. Yangi branchda ishlang, birlashtirmang.
```

### D. Insultni int/rl ga birlashtirish (bu promptni yuborish = rozilik)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Roziman: atlas/stroke-mri ni int/rl ga --no-ff bilan birlashtiring,
int/rl ning o'zida testlarni qayta o'tkazing, CONTINUE.md dagi holat va yo'llarni yangilang. GitHub'ga yubormang.
```

### E. GitHub'ga yuborish va sx/main (bu promptni yuborish = rozilik)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md ni o'qing. Roziman: int/rl ni GitHub'ga yuboring va sx/main ga
--no-ff bilan birlashtirib, uni ham yuboring. Oldin tekshiring: git fetch, to'qnashuv yo'qligi, commitlarda kalit yoki taqiqlangan fayl yo'qligi, tsc va build.
--force ishlatmang, master ga tegmang. Keyin CONTINUE.md va docs/handoff/NEW-CHAT.md dagi holatni yangilang.
```

### F. Jarrohlik simulyatori

```text
Neuro Atlas jarrohlik simulyatori. /Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/CONTINUE.md va shu papkadagi NEW-CHAT.md ni o'qing.
Vazifa: pterional operatsiyada ham bosh yonga burilsin (namuna: RL-F1.md), keyin miya tomirlari pulsatsiyasi (_pulse_dist atributi tayyor).
int/rl dan yangi branch oching. Har birida avval namunani rasmda ko'rsating, ma'qullasam to'liq qiling, or-verify to'liq o'tsin. Birlashtirmang.
```
