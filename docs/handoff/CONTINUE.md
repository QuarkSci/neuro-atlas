# Davom ettirish: yangi chat uchun (2026-12-25)

**Atlas ishining yagona boshlanish hujjati.** Yangi chatga pastdagi "1. Asosiy prompt" ni nusxalang; aniq ish tanlagan bo'lsangiz, 2-bo'limdagi promptni.
Tafsilot: `docs/HISTORY.md` (kerakli bo'limni `grep` qiling). Jarrohlik simulyatori: `docs/handoff/NEW-CHAT.md`.

## Holat

| Nima | Qayerda | Holat |
|---|---|---|
| Eng yangi kod | `int/rl`, papka `/Users/apple/Documents/Loyihalar/neuro-atlas-sx` | testlardan o'tgan (`3f0330d`), **GitHub'ga yuborilmagan** |
| Asosiy OR | `sx/main` (`a6046ae`) | GitHub bilan bir xil; atlasning yangi ishlari **yo'q** |
| `master` | `/Users/apple/Documents/Loyihalar/neuro-atlas` (`60d6655`) | GitHub bilan bir xil; atlasning yangi ishlari **yo'q** |
| Ish papkasi | `.claude/worktrees/atlas-pro`, branch `atlas/cut-mri` | 3D kesimda MRI: testlardan o'tgan, commit qilingan, **`int/rl` ga birlashtirilmagan** |

**Xavf:** `int/rl` dagi atlas commitlari faqat shu Mac'da (`git log --oneline int/rl --not --remotes`). Disk buzilsa, yo'qoladi. Yuborish uchun foydalanuvchi roziligi kerak.

## Qilindi (oxirgi qatordan boshqasi `int/rl` da)

| Ish | HISTORY bo'limi |
|---|---|
| Ikkala tomon to'liq, 20 juft egat, haqiqiy to'qimadek kesim, logo, xona tugmasi yuqorida | ATLAS-PRO |
| Liquid Glass hamma brauzerda (Safari ham), panellar tugmadan tomchi bo'lib chiqadi, ixcham pastki panel, gologrammalar | UI-PRO, UI-PRO 2 |
| Aniq ajraladigan ranglar, rang asosi, rang ajratolmaydiganlar palitrasi | UI-PRO 3 |
| Yo'lak: jarrohlik yo'li, kesiladigan to'qimalar, Kocher, STN, GPi, Vim | YO'LAK |
| Silliq ko'rinish almashishi, kub menyusi | KUB |
| Kesimlarda MRI: T1, T2, PD, 7T, slayder, klinik ko'rinish, o'lchash, DBS nishonlari | KESIMDA MRI |
| Butun bosh MRI'si uch tekislikda; insult 10 arteriya, 45 shox; MRI, Yo'lak, Insult tugmalari hamma joyda | HAMMA JOYDA |
| 3D modelning o'z kesimida MRI: T1, T2, butun bosh, to'qima bilan aralashtirish, yorqinlik va kontrast (**faqat `atlas/cut-mri` da**) | KESIMDA MRI 3D |

Oxirgi tekshiruv (2026-12-24, `int/rl` ning o'zida): `or-verify` 27/27, atlasning 8 ta sinovi, tsc va build xatosiz.

## Hozir qilinayotgan ish

Yarim qolgan kod yo'q. `atlas/cut-mri` ni `int/rl` ga birlashtirish foydalanuvchi roziligini kutmoqda.

## Oldinda

**Birinchi navbatda (foydalanuvchi ishtirokida):**
1. Foydalanuvchi ko'rigi: Safari'da http://localhost:3021, MRI, yo'lak va insult. Birlashtirilgandan keyin hali fikr bildirmagan.
2. Haqiqiy telefonda sinash. Hozirgacha faqat telefon o'lchami taqlid qilingan. Firefox ham sinalmagan.
3. GitHub'ga yuborish va `sx/main` ga birlashtirish. **Rozilik berilmagan.**

**Yangi imkoniyatlar (foydalanuvchi tanlaydi):**
4. O'choq va insultning MRI'dagi haqiqiy ko'rinishi: DWI, FLAIR, T2 vaqt bo'yicha (birinchi soatlar → oylar). Insult hududi va MRI tayyor, shuning uchun eng mantiqiy davomi (tavsiya).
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
  `shot-use.mjs [mri|plan|places]`, `shot-stroke.mjs [numbers|pictures]`, `shot-corridor.mjs`, `shot-mri.mjs`, `shot-views.mjs`, `shot-cutmri.mjs`. `<x>` ning tartibi: avval papka, keyin qism.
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
Keyin haqiqiy holatni tekshiring (git status, oxirgi commitlar, http://localhost:3021 ishlayaptimi; ishlamasa, yoqing) va menga qisqa ayting:
qayerdamiz va "Oldinda" ro'yxatidan qaysi birini tavsiya qilasiz. Ishni men tanlagandan keyin boshlang.
Har ishda avval kichik namunani rasm bilan ko'rsating, ma'qullasam to'liq qiling, tekshiring va yangi branchga commit qiling.
Hammasi professional darajada bo'lsin, qancha vaqt ketishidan qat'iy nazar. Javoblar oddiy o'zbekcha.
Birlashtirish va GitHub'ga yuborish faqat mening rozligim bilan.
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

### B. Insult va o'choqning MRI'dagi ko'rinishi (tavsiya)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md ni o'qing. Vazifa: insult MRI'da haqiqiy tomografdagidek ko'rinsin.
MRI ko'ruvchida DWI, ADC, FLAIR va T2 tanlansin, vaqt slayderi bo'lsin (birinchi soatlar, kunlar, haftalar, oylar), zararlangan hudud har birida
adabiyotdagidek yorishsin yoki qoraysin. Har vaqt chegarasi manbali bo'lsin (DOI Crossref'da tekshirilsin), topilmasa "taxminiy" deb yozilsin.
Tasvir modellashtirilgani, haqiqiy bemor rasmi emasligi ekranda yozilsin. Mutaxassislar uchun: DWI va FLAIR nomuvofiqligi nimani bildirishi.
Avval bitta arteriyada (o'rta miya arteriyasi) namunani rasmda ko'rsating, ma'qullasam to'liq qiling. Yangi fayl yuklash kerak bo'lsa, avval so'rang.
```

### C. Telefon va Firefox tekshiruvi

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md ni o'qing. Saytni haqiqiy telefonimda va Firefox'da sinaymiz.
Telefondan shu Mac'dagi saytga bir xil Wi-Fi orqali qanday kirishni oddiy qadamlar bilan ayting va nimalarni bosib ko'rishim kerakligini ro'yxat qiling
(MRI, yo'lak, insult, kub, kesim, panellar). Men topganlarimni yozaman, siz sababini topib tuzatasiz. Yangi branchda ishlang, birlashtirmang.
```

### D. GitHub'ga yuborish va sx/main (bu promptni yuborish = rozilik)

```text
Neuro Atlas. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md ni o'qing. Roziman: int/rl ni GitHub'ga yuboring va sx/main ga
--no-ff bilan birlashtirib, uni ham yuboring. Oldin tekshiring: git fetch, to'qnashuv yo'qligi, commitlarda kalit yoki taqiqlangan fayl yo'qligi, tsc va build.
--force ishlatmang, master ga tegmang. Keyin CONTINUE.md va docs/handoff/NEW-CHAT.md dagi holatni yangilang.
```

### E. Jarrohlik simulyatori

```text
Neuro Atlas jarrohlik simulyatori. /Users/apple/Documents/Loyihalar/neuro-atlas-sx/docs/handoff/CONTINUE.md va shu papkadagi NEW-CHAT.md ni o'qing.
Vazifa: pterional operatsiyada ham bosh yonga burilsin (namuna: RL-F1.md), keyin miya tomirlari pulsatsiyasi (_pulse_dist atributi tayyor).
int/rl dan yangi branch oching. Har birida avval namunani rasmda ko'rsating, ma'qullasam to'liq qiling, or-verify to'liq o'tsin. Birlashtirmang.
```
