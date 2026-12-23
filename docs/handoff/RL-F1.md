# RL-F1 — bosh yonga burilgan holat (travma kraniotomiyasi)

Branch: `rl/head-turn` (asos: `int/rl` 25d3986) · port 3024

## Oddiy tilda

Travma kraniotomiyasi tanlansa, bemor boshi endi chapga 45° burilgan yotadi: o'ng chakka tepaga keladi, jarroh yondan emas, yuqoridan ishlaydi.
Miya va operatsiya maydoni atlasdagi joyida qoladi; xona, stol va tana teskari tomonga buriladi, bo'yin terisi orada silliq buraladi.
Birinchi qadamda burchakni tanlash mumkin: 0°, 30°, 45°, 60°. EVD, DBS va boshqa operatsiyalarda bosh to'g'ri turadi.

| Yotqizish | Qisqich, bosh tomondan |
|---|---|
| ![](RL-F1/prep-top.jpg) | ![](RL-F1/prep-head.jpg) |
| Miya ochiq, suyak qopqog'i choyshabda: ![](RL-F1/main.jpg) | Umumiy ko'rinish: ![](RL-F1/wide.jpg) |
| Perforator: ![](RL-F1/hand-perforator.jpg) | Dura kesish: ![](RL-F1/hand-scissors.jpg) |
| Kraniotom: ![](RL-F1/hand-craniotome.jpg) | |

## Nima qilindi

| Qism | Yechim |
|---|---|
| Xona | `room.ts` `setTurn(deg)`: xona guruhi bo'yin o'qi atrofida buriladi; tana choyshabi, qisqich va chiroq shu holatga qayta quriladi; `room.up` — xonaning tepasi |
| Bo'yin | `head/neck.ts`: jag' va ensa chizig'idan yuqorisi qimirlamaydi, yelka to'liq buriladi, orasi silliq |
| Bo'yin tomirlari | Atlas bo'yni to'g'ri qoladi, shuning uchun teri yopiq va bosh burilgan bo'lsa, chiziqdan pastdagi tomirlar chizilmaydi (`fieldMask` `uNeck`) |
| Choyshab | `drapeSheet` tana ustiga yotadi (`room.overBody`); avval tana choyshabi steril choyshabni teshib chiqardi |
| Suyak qopqog'i | `boneRest()`: ko'rinadigan, eng tekis joy qidiriladi, qopqoq choyshabga tekkuncha tushiriladi |
| Qo'l va kamera | Kamera "tepasi", yelkalar va tirsak yo'nalishi `room.up` dan olinadi |
| PhD | Burchak tanlovi, maydonning tikdan og'ishi (0° da 79°, 45° da 36°, 60° da 23°), bo'yinturuq vena va bosh ichi bosimi haqida manbali izoh |

## Raqamlar

Bilakning eng ko'p bukilishi (0° ustuni bosh to'g'ri turgan holat):

| Asbob | 0° | 30° | 45° (asosiy) | 60° |
|---|---|---|---|---|
| Skalpel | 101° | 88° | 83° | 107° |
| Klips qo'ygich | 83° | 105° | 109° | 106° |
| Perforator | 98° | 84° | 72° | 62° |
| Kraniotom | 79° | 61-66° | 59-72° (bir marta 107°) | 103° |
| Qaychi | 63° | 101° | 88° | 121° |
| Pinset | 69° | 45-61° | 49° | 60° |

- Suyak qopqog'i yotgan joy og'ishi: 0° da 22°, 30° da 15°, 45° da 13°, 60° da 14°.
- Burilgan bo'yinda teri ostidan ko'ringan piksel: 0 (9 ko'rinish).

## Testlar

- To'liq ro'yxat, 26 skript, 45° da: hammasi xatosiz (craniotomy 64, audit-turn 27, hands3d 25, audit-exposure 24).
- Shundan keyin 0°, 30° va 60° ham sinaldi (`shot-craniotomy.mjs --turn <burchak>`, yangi tanlov). 60° da xato chiqdi: kraniotom ushlagan
  barmoq maydonga 0,81 mm kirardi. Tuzatildi: yig'ilgan barmoq ham tegib tursa, qo'l sapni yuqoriroqdan ushlaydi (`SurgeonHands.placeSlot`).
- Tuzatishdan keyin `shot-craniotomy` 0, 30, 45, 60° da 64 tadan, xatosiz. 45° da eski va yangi kod 3 martadan solishtirildi:
  bilak eskisida 59, 72, 72°, yangisida 59, 60, 59°.
- Tuzatishdan keyin yana o'tganlari: shot-hands3d, shot-tools, shot-drill, shot-evd, shot-dbs, audit-turn. Qolgan skriptlar tuzatishdan oldin o'tgan, qayta yurgizilmagan.

## Qolgan kamchiliklar

- Klips qo'ygich va qaychida bilak ko'proq bukiladi; 60° da skalpel, kraniotom va qaychida ham 100° dan oshadi. Eng qulayi 45°.
- Kraniotom 45° da 8 yurgizishdan birida, harakat paytida 107° gacha bukildi. Sababi aniqlanmagan (poza qidirish vaqt bilan cheklangan).
- Teri olib qo'yilgan ko'rinishda bo'yin tomirlari to'g'ri (burilmagan) chiziladi.
- Bo'yin mushaklari (to'sh-o'mrov-so'rg'ichsimon) taranglashmaydi; yelka ostida yostiqcha yo'q; stol qiyshaymaydi.
- Pterional kraniotomiyada bosh hali to'g'ri (haqiqatda u ham buriladi).
- Bo'yin o'qi va burchaklar taxminiy.

Manba: Khawari S. va b. 2023, *ICP during head movement: significance of the venous system*, Acta Neurochir,
[doi:10.1007/s00701-023-05620-8](https://doi.org/10.1007/s00701-023-05620-8) (PubMed annotatsiyasi o'qilgan, sarlavha Crossref bilan mos).
