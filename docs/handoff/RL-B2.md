# RL-B B-2 — operatsiya xonasidagi real bemor boshi

Branch: `claude/rl-head-fab10b` (asos: `review/AG-19` 4fb6bda) · 2026-12-12 · `sx/main`/`master` ga birlashtirilmagan.

## Qaysi bosh tanlandi va nega
AG-22 (`origin/ag/AG-22`) ko'rildi. **Asos bir xil (MakeHuman CC0), lekin uning head.glb si ishlatilmadi; moslash qayta yozildi.**
- Uning auditini qayta yugurdim: o'z mezonlarida o'tadi (kirish 0), lekin gumbazda teri–suyak median **13.09 mm** (talab 7.25 ± 1.5; uning auditida yuqori chegara yo'q).
- Operatsiya xonasida (teksturalarisiz, faqat geometriya) ko'rinishi: gumbaz qalin, ko'zlar ochiq teshik, bo'yin kesilgan va tomirlar ochiq — `RL-B2/ag22-threeq.png`.
- Uning tadqiqot hujjati asos qilindi. **AG-22 ni qayta ishlash shart emas**, branch birlashtirilmasin (ikki parallel bosh bo'lmasin).

## Nima qilindi
- `pipeline/tools/head_fit.py`: MakeHuman bosh+bo'yin+yelka → qovoqlar yopildi → landmark affine (pitch + o'q masshtabi) + RBF → gumbaz = tashqi plastinka + 7.25 mm → Laplas deformatsiya (suyak teshib chiqmasligi) → bo'yin atlas tomirlarini yopadi → Catmull-Clark ×2 → niqoblar (soch, qosh, lab, yog'lilik, qizarish, soqol soyasi, kiprik chizig'i).
- `pipeline/tools/head_ao.mjs`: vertex AO (64 nur).
- `public/or/head/head.{bin,json}`: 71 926 uch, 143 040 uchburchak, 2.7 MB; json'da teri landmarklari.
- `src/or/head/headAsset.ts` (yuklash, `Scalp` shartnomasi: `surfaceAt` real teridan), `skin.ts` (protsedural teri: g'ovak, ajin, soch, qirilgan Kocher maydoni, subsurface'ga o'xshash yorug'lik).
- `room.ts`: real bosh + lampa soyasi (bir marta hisoblanadi); `orMode.ts`: boshni oldindan yuklash, shadow map yoq/o'chir. Fayllar yuklanmasa eski protsedural bosh qoladi.
- `scripts/shot-face.mjs`, `scripts/audit-head.py` (+ `head-rays.mjs`).
- `scripts/shot-or.mjs`: real bosh uchun ikki chegara yumshatildi (suyak teri ichida ≥ −0.5 mm; normallar tashqariga > 82 %) — quloq, burun, ko'z chuqurchasi bor bosh "yulduzsimon qobiq" emas.

## Raqamlar (`RL-B2/audit-head.json`)
Suyak teridan chiqishi **0** (8000 nuqta) · gumbaz median **8.45 mm** (p5 7.19, p95 9.70; talab 7.25 ± 1.5, o'rtacha yuqori chegaraga yaqin) · ≤ 300k yuz ✅ · tekstura yo'q.

## Tekshiruv
tsc, build ✓ · shot-or, shot-head, shot-evd, shot-evd-ui, shot-dbs-ui, shot-tools, shot-real ✓ · audit-pick diff 0. Regressiyadan keyin faqat lampa soyasini bir marta hisoblash qo'shildi (tsc, build, bitta screenshot bilan tekshirildi). Headless Chrome ba'zan `captureScreenshot` da yiqildi/sekinlashdi (dasturiy GL + soya) — qayta yugurishda o'tdi. Konsoldagi 403 — worktree'da `node_modules` symlink bo'lgani uchun.

## Qolgan kamchiliklar (screenshotda ko'rinadi)
1. Bo'yinda ko'k tomir chiziqlari hali ayrim joyda chiqib turibdi; bo'yin yuzasi biroz g'adir-budir.
2. Teri ustida mayda och chiziqchalar/nuqtalar (ichki meshlar yoki soya akni — aniqlanmagan).
3. Soch — tekis qoplama, hajmi yo'q (shell/kartalar kerak); qoshlar nuqtali.
4. Lablar sun'iyroq; burchagida kichik tirqish.
5. Yuz qalinligi manbadan farq qiladi: glabella 18.7 (≈5.6), nasion 14.5 (≈6.5), rhinion 10.4 (≈3), zygion 3.2 (≈7) mm. Yuz sonlari taxminiy, to'liq matn bilan solishtirilmagan.
6. Real foto bilan yonma-yon solishtirish qilinmadi.

## Sinalmagan
Mac Chrome'da FPS (skin shaderi + 2048 soya) — headless'da o'lchab bo'lmaydi. Teri kesmasi (`HeadLayers`) yangi boshda faqat `shot-head` sonli testi bilan tekshirildi, ko'z bilan emas. Telefon.

## Oddiy tilda
Endi operatsiya stolida uxlab yotgan odamga o'xshagan bosh bor: yuz, burun, quloq, yumilgan ko'zlar, qosh, qirilgan operatsiya joyi, soyalar. Avvalgi "qopdagi koptok" yo'q. Hali mukammal emas: soch yassi, bo'yinda tomir izlari ko'rinadi, lab sun'iyroq. Kompyuteringizda silliq aylanishini o'zingiz tekshirib bering.

## Keyingi taklif (PhD)
`head.json` dagi nasion, inion, tragus, kantus nuqtalaridan Kocher nuqtasi, Kemp chizig'i va pterion proyeksiyasini teriga chizish (mm o'lchovlari bilan).
