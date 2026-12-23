# RL-C2 — jarroh qo'llari, 2-bosqich (ushlash, yeng, og'riqsizlantirish)

Branch: `rl/hands-2` · kod commiti `92678f6` · `int/rl` va `sx/main` ga **birlashtirilmagan** · port 3023

## Oddiy tilda

Travma kraniotomiyasida jarroh qo'li asbobni endi odamdek ushlaydi.
Qaychi va klips qisqichida bosh va nomsiz barmoq halqaning ichida, ko'rsatkich barmoq dasta bo'ylab yotadi.
Kraniotom qalamdek ushlanadi va sizga qo'lning orqasi ko'rinadi; avval kaft ag'darilib, barmoqlar yoyilib turardi.
Qo'lqop bilan yeng orasidagi yalang'och bilakka o'xshagan joy yopildi.
Teri kesila boshlaganda shpris endi yo'q, igna qoldirgan do'mboqchalar ham kichik.
Haqiqiy neyroxirurg bu ushlashlarni hali ko'rmagan.

| Oldin | Hozir |
|---|---|
| ![](RL-C2/craniotome-oldin.jpg) | ![](RL-C2/craniotome-keyin.jpg) |
| ![](RL-C2/kesma-oldin.jpg) | ![](RL-C2/kesma-keyin.jpg) |

![kraniotom, yondan](RL-C2/craniotome-yaqin.jpg)
![qaychi: barmoqlar halqada](RL-C2/qaychi-halqa.jpg)
![klips qisqichi: barmoqlar halqada](RL-C2/klips-halqa.jpg)
![qo'lqop cheti va yeng](RL-C2/yeng.jpg)
![bipolyar, siqilgan](RL-C2/bipolyar.jpg)

"Yondan" suratlar test kamerasidan olingan: ilovada bunday ko'rinish yo'q.

## Uch qizil test

| Test | Edi | Hozir | Qanday tuzatildi |
|---|---|---|---|
| `cr-craniotome` qo'l–maydon | 2 nuqta ichkarida, 0.09 mm | 0 | Ushlash qayta yechildi; joy butun qo'l bilan tekshiriladi (`spare`), tiralgan ikki barmoqning maydon yaqinidagi har nuqtasi ham |
| `bipolar` o'ng | 9 nuqta, 0.116 mm | 0 | Ushlash qayta yechildi |
| `bipolar` chap | 9 nuqta, 0.116 mm | 0 | O'ngning ko'zgusi |

`bipolar` siqilgan holati ham qizil edi (6 nuqta), u ham 0. Test chegaralari va asbob shakli (`instruments.json`) o'zgarmagan.

**Asl sabab.** Hisobchi (`hand_grips.py`) faqat teri nuqtalari asbob ichiga tushganini tekshirardi. Ingichka tig' yoki halqa simi ikki nuqta
orasidan barmoq ichiga kirib ketsa, buni sezmasdi. Endi suyak va asbob bo'laklari orasidagi masofa ham hisobga olinadi.

## Nima qilindi

| Fayl | O'zgarish |
|---|---|
| `pipeline/tools/hand_grips.py`, `grips.json` | Suyak–asbob masofasi, halqa sharti, yo'g'on qalam ushlashi; `bipolar`, `cr-forceps`, `cr-scissors`, `cr-applier`, `cr-craniotome` yangi. Qolgan asboblar tegilmagan |
| `SurgeonHands.ts` | Aylana oladigan dastada qo'l orqasi jarrohga qaraydi (`FACING`); dasta bo'ylab siljish eng bo'sh joyni tanlaydi; tiralgan barmoqlar kamroq cho'ziladi |
| `craniotomy/surgeon.ts` | Kraniotom uchun topilgan holat butun qo'l bilan qayta tekshiriladi |
| `glove.ts`, `handRig.ts`, `arm.ts` | Qo'lqop bilakda tugaydi, cheti haqiqiy konturi bo'yicha; yeng 18 mm ichkaridan boshlanadi |
| `craniotomy/overlay.ts` | Shpris ish tugagach olinadi; do'mboqcha ≈ 5 mm (taxminiy), oralig'i 12 mm |
| `scripts/shot-craniotomy.mjs` | Har qo'l suratiga uchta yaqin surat (`--no-close` — o'chirish); tekshiruvlar o'zgarmagan |

## Raqamlar

- Kadr (median / p95): qo'llar bilan 11.5 / 17.9 ms, qo'llarsiz 11.4 / 17.5 ms (headless, GPU bilan). Farq shovqin ichida.
- Sichqonchaning bir harakati: median 3.1 → **4.5 ms**, p95 8.4 → **16.7 ms**. Bu to'liqroq tekshiruvning narxi.
- Drel/bipolyar sahnasida (`ToolEngine.setInput`): qo'llar bilan 1.67 ms, qo'llarsiz 0.18 ms.

## Regressiya (`scripts/or-verify.sh`, commit `92678f6`)

| Skript | O'tdi | Yiqildi |
|---|---|---|
| shot-hands3d | 25 | 0 |
| shot-craniotomy (to'liq) | 63 | 0 |
| shot-or | 18 | 0 |
| shot-tools | 19 | 0 |
| shot-drill | 21 | 0 |
| shot-drill-ui | 15 | 0 |
| shot-evd | 29 | 0 |
| shot-dbs | 19 | 0 |
| shot-skill | 12 | 0 |

`shot-craniotomy` o'z hisobida 63 deydi; `or-verify.sh` "✓" belgilarini sanab 64 yozadi. Qolganlari — `or-verify.sh` sanog'i.

## Hali to'g'ri emas yoki tekshirilmagan

1. Skalpelda bilak 101° gacha bukiladi — odam uchun haddan tashqari ko'p. Bu avval ham shunday edi, tegilmadi.
2. Kraniotom maydonning narigi chetida ishlaganda qo'l ish joyining bir qismini to'sadi; faqat uchga qaragan tor konus shaffof.
3. Kraniotomda barmoq boshga 20 holatdan 8 tasida tiraladi (avval 18). Qolganida qo'l havoda; panelda "qo'l tayanchsiz" deb yoziladi.
4. `grips.json` bir necha sinov hisobidan tanlangan. Skript qayta yurgizilsa o'xshash, lekin aynan shu ushlash chiqmaydi; oxirgi sinovda
   bipolyarda 1 nuqta ichkarida qoldi. Almashtirishdan oldin `flatInside` 0 ekanini va suratni tekshiring.
5. Bukilgan bilakda qo'lqop cheti bilan yeng orasida tor tirqish ko'rinadi.
6. Chap qo'l bilan kraniotomiya ko'z bilan ko'rilmagan. Telefon va foydalanuvchining o'z brauzeridagi tezlik o'lchanmagan.
7. Dura kesilayotganda pinset tutgan chap qo'l maydonning bir qismini to'sadi. Qaychi halqalari jarroh ko'rinishida ekrandan pastda qoladi:
   barmoqlar halqada ekanini faqat yondan ko'rish mumkin.
8. Perforatorda kaft tomoni ko'rinadi, bilak 98° gacha bukiladi — bu ushlash qayta yechilmagan.
9. Neyroxirurg baholashi — yo'q.
