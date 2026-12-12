# RL-C1 — jarrohning qo'llari

Branch: `claude/rl-hands-a95dbd` · `sx/main` va `master`ga **birlashtirilmagan** · port 3023

## Oddiy tilda

Operatsiya xonasida endi jarrohning steril qo'lqopli ikki qo'li bor. Asbob qayerga borsa, qo'l ham ergashadi.
Skalpel, bor, bipolyar pinset, kateter, so'rg'ich, retraktor va elevator har biri o'ziga xos usulda ushlanadi.
"Jarroh" ko'rinishida qo'llar o'z ko'zingiz bilan qaragandek pastdan kiradi.
Mikroskopda qo'l shaffoflashadi va ishlayotgan nuqtani to'smaydi.
Haqiqiy neyroxirurg hali ko'rmagan, Mac'da tezlik o'lchanmagan.

![jarroh ko'rinishi](RL-C1/surgeon-view.jpg)
![skalpel](RL-C1/scalpel.jpg)
![bipolyar](RL-C1/bipolar.jpg)
![bor](RL-C1/drill.jpg)
![kateter](RL-C1/catheter.jpg)
![retraktor](RL-C1/retractor.jpg)
![mikroskop](RL-C1/microscope.jpg)

## Nima qilindi

| Fayl | Vazifa |
|---|---|
| `pipeline/tools/surgeon_hand.py` → `public/or/hands/right-hand.{json,bin}` | MakeHuman (CC0) dan 21 suyakli qo'l, 13 744 uchburchak; chap qo'l — ko'zgu |
| `pipeline/tools/hand_grips.py` → `src/or/hands3d/grips.json` | Har asbob uchun barmoq burchaklari oldindan hisoblanadi (scipy) |
| `src/or/hands3d/instruments.{ts,json}` | Asbob shakllari; hisobchi va ekran bitta fayldan o'qiydi |
| `SurgeonHands.ts`, `handRig.ts`, `arm.ts` | Ergashish, bilakni aylantirish, ikki bo'g'inli qo'l IK, yordamchi qo'l |
| `glove.ts` | Krem jarrohlik qo'lqopi, bo'g'im burmalari, yostiq yassilanishi, mikroskopda xiralashish; `uWet`/`uBlood` A-6 uchun |
| `handMetrics.ts` | Mahorat ko'rsatkichlari |
| `HandsPanel.tsx`, `useHands3d.ts` | Panel: asbob, ikkinchi qo'l, o'ng/chap, titrash, B (pinset siqish), V (so'rg'ich teshigi) |
| `src/or/tools/engine.ts`, `ToolPanel.tsx` | Kichik ulanish nuqtalari |

Litsenziya va manba: `ATTRIBUTION.md` 11-band, `docs/research/hand-assets.md`.

## Raqamlar (headless, `node scripts/shot-hands3d.mjs`)

- Barmoq–asbob: xom skelet mesh'ida yostiq asbobga 0.29–0.86 mm (siqilgan pinset 1.05 mm) "botadi" — bu yumshoq to'qima
  ezilishi; shader uni asbob yuzasiga chiqaradi. **Yassilashdan keyin ichkarida 0 vertex.** Bu tekshiruv shaderning TS
  nusxasida, GPU'dan o'qib olinmagan; kontakt shakli — kapsulalar, chizilgan mesh'ning aynan o'zi emas.
- Qo'l–bosh terisi: 0 vertex. Qo'llar o'zaro va xona jihozlari bilan to'qnashuv **tekshirilmaydi**.
- Uchburchaklar (ikki qo'l + yeng + asbob): 35–44 ming (chegara 60 ming).
- CPU: asbobning bir harakati (`ToolEngine.setInput`) qo'llar bilan 2.3–2.4 ms, qo'llarsiz 0.12–0.15 ms
  (headless). GPU/kadr tezligi o'lchanmagan. (Aylanishni to'liq qidirish 13 ms edi — endi faqat katta siljishda qilinadi.)

## Regressiya (`NA_URL=http://localhost:3023/`)

`shot-tools`, `shot-drill-ui`, `shot-evd-ui`, `shot-dbs-ui`, `shot-or` — hammasi o'tdi; `audit-pick` diff 0 (418 bir xil).
`tsc` va `npm run build` o'tdi. Regressiyadan keyin yana ikki tuzatish kirdi (aylanish qidiruvi va qo'l almashganda
eski asbob sahnada qolishi) — ular `shot-hands3d` bilan tekshirildi, qolgan skriptlar qayta yurgizilmadi.
Headless Chrome bir marta "Target closed" bilan quladi, qayta yurgizilganda o'tdi.

## Haqiqiy operatsiya suratlari bilan farqlar (tanqidiy)

Solishtirish veb-qidiruvdagi qalamdek ushlash va bipolyar suratlariga qarab, ko'z bilan qilindi.

1. Haqiqiy qalamdek ushlashda ko'rsatkich barmoq dasta ustida deyarli to'g'ri yotadi; bizda ko'proq bukilgan, uchi bilan tegadi.
2. Jarroh jimjiloq yoki bilagini boshga tirab turadi; bizda qo'l havoda.
3. Haqiqiy qo'lqop ho'l, yaltiroqroq, tirnoq biroz seziladi; bizniki bir tekis va quruq (qon va ho'llik — A-6).
4. Bo'g'imlarda teri hajmi saqlanmaydi (oddiy skinning) — bosh barmoq asosi yaqindan biroz "sun'iy".
5. Asboblar soddalashtirilgan (bipolyarning prujinali qismi, kabellar, drel shlangi).
6. Haqiqiy mikroskop maydonida odatda faqat asbob uchlari ko'rinadi; bizda qisqa asboblarda qo'lning xira soyasi bor.
7. Barmoqlar ish paytida o'zi qimirlamaydi (faqat pinset siqish va so'rg'ich teshigi).

## Tekshirilmagan

- Neyroxirurg baholashi (qabul mezoni) — **yo'q**.
- Mac'da FPS; telefon.
- Kamera orqali qo'l kuzatuvi bilan birga ishlashi (`src/hands/` to'xtatilgan, tegilmagan).
- Erkin kamera va boshqa kirish joylarida (Kocher'dan tashqari) qo'l holati.

## PhD / neyroxirurg darajasidagi taklif

`handMetrics.ts` hozir panelda beradi: uch yo'li uzunligi, LDJ silliqligi (`src/or/skill.ts`), 4–12 Hz titrash RMS
(`src/or/evd/score.ts`), yordamchi qo'l tinch turgan vaqt ulushi, ikki uch orasidagi masofa, bilak bukilishi.
Keyingi qadam: shu vektorni mashq natijasi bilan saqlash va LC-CUSUM bilan o'rganish egri chizig'ini chiqarish;
tajribali va boshlovchi guruhlar bilan konstrukt validligini tekshirish. Sichqoncha bilan titrash ≈ 0 bo'ladi —
ma'noli bo'lishi uchun qalam planshet yoki kamera kuzatuvi kerak.
