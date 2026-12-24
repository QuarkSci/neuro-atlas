# RL-G1 — miya yuzasidagi uzluksiz tomirlar (AG-25 asosida)

Branch: `rl/vessels` (asos: `int/rl` 1d5f930, ichida `ag/AG-25` 610e2b6) · port 3024

## Oddiy tilda

Operatsiya oynasida miya tomirlari endi uzuq chiziqchalar emas, egatlar bo'ylab ketadigan yaxlit daraxt. Arteriyalar qizil, venalar ko'k-binafsha.
Chapda eskisi, o'ngda yangisi:

![Travma](RL-G1/trauma.jpg)
![Pterional](RL-G1/pterional.jpg)
![Jarroh nigohi](RL-G1/surgeon.jpg)

## Nima qilindi

- **AG-25 dan olindi:** tomirlarni bitta daraxtga tikish, arteriya va venani ajratish, puls uchun ildizdan masofa.
- **Qo'shildi (`pial_vessels_smooth.py`):** AG-25 nuqtalarni to'r uchlariga yopishtirgani uchun chiziq zigzag edi. Endi daraxt butunicha silliqlanadi va
  balandligi aniq yuzadan olinadi; 4 mm dan kalta shoxchalar olib tashlanadi; kortikal tomirlar yo'g'onroq (arteriya 1,5, vena 2 marta) va to'qroq.
- **Miya pardasi tomirlari alohida mesh** (`dural-*`): ilgari ularning kesik bo'laklari miya ustida qolardi.
- Yangi mesh bo'lmasa, xona eski `vessels-snapped.glb` ni oladi (`shot-vessels.mjs --old` shuni sinaydi).

## Raqamlar

| O'lchov | Eski (AG-20) | AG-25 | Yangi |
|---|---|---|---|
| Ko'rinadigan alohida bo'laklar | 791 (ko'tarilganda 472) | 150 | 224 |
| Devorning yarmi shundan uzun bo'laklarda | 43 mm (76) | 282 mm | 281 mm |
| Havoda boshlangan uchlar | 1676 | 492 | 6 |
| 0,5 mm dan ko'p ko'tarilgan (aniq uchburchakkacha) | - | arteriya 1,5 %, vena 4,6 % | 2,9 % va 2,4 % |
| Uchburchak | 272 ming | 619 ming | 624 ming |

- AG-25 hujjatidagi "0 uzilish" o'lchanmagan: skript uni faraz qiladi. `audit-vessel-breaks.py` tayyor mesh'ning o'zini o'lchaydi.
- AG ning `audit-vessels.py` mezonida yangi mesh **o'tmaydi** (13,4 %, chegara 5 %): u masofani to'r uchigacha oladi, AG-25 esa aynan shu uchlarga yopishtirilgan;
  parda tomirlarini ham sanaydi. Shuning uchun `audit-vessel-gap.py` uchburchakkacha o'lchaydi.

## Testlar

- To'liq ro'yxat, 27 skript (yangi: `shot-vessels`), xatosiz. 24 tasi bir yurishda, oxirgi 3 tasi (audit-wet, audit-pick, audit-lesions) sessiya
  uzilgani uchun keyin, o'sha kodda.
- Kadr vaqti (headless, Mac GPU, median): travma oynasi 13,9 ms, mikroskop 15,4 ms. Eski tomirlar boshqa yurishda 20,0 va 23,2 ms; o'lchov
  yurishdan yurishga shunchalik o'zgaradi, ya'ni sekinlashish sezilmadi, lekin tezlashdi ham deyilmaydi.

## Qolgan kamchiliklar

- Yo'g'onlik, rang va silliqlash chegaralari ko'z bilan tanlangan. Tomirlar joyi o'rtacha atlas va protsedural o'stirishdan, aniq bemorniki emas.
- Oynada yirik yuza venalari (Labbé, Trolard) alohida ajralib turmaydi; mayda kapillyar to'r yo'q.
- Puls hali yo'q, lekin har nuqtada `_pulse_dist` va `_vessel_radius` tayyor.
- Mesh 23 MB (eskisi 8 MB).
