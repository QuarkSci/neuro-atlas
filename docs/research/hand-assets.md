# Jarroh qo'li uchun ochiq assetlar (RL-C1)

> Sana: 2026-12-03 (tekshirilgan), vazifa: `docs/REALISM.md` 6-bo'lim, C-yo'lak. Qat'iy qoida: faqat CC0 / CC BY / CC BY-SA, NC mumkin, **CC BY-ND, Mixamo/Adobe, noaniq "royalty-free" — taqiq**.

## Tanlangan: MakeHuman bazaviy mesh (CC0 1.0)

- Repo: https://github.com/makehumancommunity/makehuman (fayllar: `makehuman/data/3dobjs/base.obj`, `makehuman/data/rigs/default.mhskel`, `makehuman/data/rigs/default_weights.mhw`, `LICENSE.md`, `LICENSE.ASSETS.md`).
- Litsenziya matni (`LICENSE.md`, C bo'limi, so'zma-so'z): *"These assets have been released under CC0 1.0 Universal. In summary this means that to the fullest extent possible, it is the intention of the MakeHuman project that anyone can do whatever they want with it."* Ro'yxatda: "The base mesh and proxies, Targets and modifiers, Textures, Clothes, Poses and expressions".
- `base.obj` sarlavhasida: *"This asset was explicitly released as CC0 in september 2020."* `LICENSE.ASSETS.md` — to'liq CC0 1.0 yuridik matni.
- Dastur kodi AGPL, lekin biz faqat CC0 assetlarni ishlatamiz; MakeHuman dasturining o'zi o'rnatilmagan.
- Nega bu: (1) litsenziya ro'yxatingizga aniq mos (CC0), (2) haqiqiy odam qo'li proporsiyalari, barmoq bo'g'imlari, tirnoq va kaft burmalari mesh'da bor (≈1700 to'rtburchak qo'l + bilak uchun), (3) tayyor 160+ suyakli skelet va vaznlar — qo'l qismini kesib olish mumkin, (4) skeletni o'zim qo'shishim shart emas, Blender o'rnatilmadi.

## Ko'rib chiqilgan va rad etilgan

| Nomzod | Litsenziya | Qaror |
|---|---|---|
| WebXR `generic-hand` (`@webxr-input-profiles/assets`, `left.glb` / `right.glb`, 2314 uchburchak, 25 bo'g'im) | MIT (Copyright 2019 Amazon; `LICENSE.md` ni o'qidim) | Rad: MIT sizning ruxsat ro'yxatingizda yo'q (CC0 / CC BY / CC BY-SA); mesh ham ancha qo'pol, bilak va yeng yo'q. Zarur bo'lsa — ro'yxatga qo'shish haqida foydalanuvchi qaror qiladi. |
| Mixamo (Adobe) | Adobe shartlari | Taqiq. |
| Sketchfab CC0 / CC BY qo'llar | — | Tekshirilmadi: API token talab qiladi (foydalanuvchidan so'ralmadi, akkaunt ochilmadi). |
| Blender Studio / Open Movie qo'llari | CC BY | Qidirilmadi: bu yo'l Blender CLI'ni (foydalanuvchi ruxsati bilan) talab qiladi, MakeHuman yetarli bo'ldi. |

## Retsept (data/raw gitignore'da, chiqish commit qilinadi)

```bash
mkdir -p data/raw/makehuman
B=https://raw.githubusercontent.com/makehumancommunity/makehuman/master
for f in LICENSE.md LICENSE.ASSETS.md makehuman/data/3dobjs/base.obj makehuman/data/rigs/default.mhskel makehuman/data/rigs/default_weights.mhw; do
  curl -sL -o data/raw/makehuman/$(basename $f) $B/$f; done
pipeline/.venv/bin/python pipeline/tools/surgeon_hand.py data/raw/makehuman public/or/hands   # 300 KB, ≈ 2 s
pipeline/.venv/bin/python pipeline/tools/hand_grips.py                                        # src/or/hands3d/grips.json, ≈ 15 min
```

## Qo'lqop va yeng

- Material butunlay protsedurali (`src/or/hands3d/glove.ts`), tashqi tekstura yo'q.
- Rang: **krem steril jarrohlik qo'lqopi** (poliizopren / lateks). Sabab: ko'k nitril — tekshiruv (exam) qo'lqopi; operatsiyada steril jarrohlik qo'lqopi deyarli har doim kashtan-oq / krem rangda (ba'zan ostidan yashil indikator juft). Yarim mat (roughness 0.44), yumshoq sheen, `clearcoat: 0`.
- Bo'g'imlardagi ko'ndalang burmalar: `surgeon_hand.py` har bir uchun bo'g'imgacha masofa va kuchni pishiradi (`crease` atributi), shader ularni normal-bump qiladi (piksel o'lchamiga qarab o'chadi — miltillamaydi).
- Barmoq uchi biroz yengilroq va iliqroq (lateks cho'zilgan joyda yupqa); `uWet` / `uBlood` — A-6 uchun (ho'llanish, qon dog'i).
- Yeng: ko'k-yashil steril xalat (`gownMaterial`), qo'lqop manjeti ustidan (bead) chiqib turadi.
