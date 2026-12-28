# AI ishini davom ettirish: yangi chat uchun (2026-12-28)

**AI ishining boshlanish hujjati.** Tafsilot: `docs/HISTORY.md`, "AI-7", "AI-8", "SEE-1" bo'limlari (`grep` bilan). Server: `supabase/README.md`.
Atlasning boshqa ishlari: `CONTINUE.md` (shu papkada; eng yangisi `neuro-atlas-sx` da).

## Holat

- **Kod:** `/Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro`, branch `atlas/ai-account`. Hammasi commit qilingan. `int/rl` ga birlashtirilmagan, GitHub'ga yuborilmagan, saytda yo'q.
- **Ko'rish:** shu papkada `npm run dev:ai` (fonda) → http://localhost:3026, haqiqiy server va haqiqiy pul. Soxta server, $0: `npx vite --port 3025`. Avval `curl` bilan tekshiring, ishlab turgan bo'lsa yangisini ochmang.
- `.env.ai.local` (gitignore) shu papkada bor: uchta ochiq qiymat. Maxfiy kalit faqat Supabase'da.

| Bosqich | Nima | Holat |
|---|---|---|
| 1 | Namuna: Google kirish, Axon / Nucleus / Cortex, kunlik limit | tayyor |
| 2 | Haqiqiy server va modellar | ishlaydi; modellar sinovi chala |
| 3 | 5-10 do'st bilan yopiq sinov | keyingi |
| 4 | Atlas egalari va OpenRouter'dan ruxsat xatlari | keyin, $0 |
| 5 | To'lov: YTT, Payme/Click yoki Polar/Paddle | keyin |

**Foydalanuvchi qarorlari:** bepul kunlik limit + oylik obuna; O'zbekiston va chet el, bittasidan boshlab; YTT hali yo'q; narx keyin hal bo'ladi; oddiy tugmalar; OpenRouter va o'z kalitlari "Qo'shimcha" ostida; sinov uchun ~$20 gacha.
**Nom:** AI hamma joyda "Quark Neuro AI" (2026-12-28, foydalanuvchi so'radi). "Neuro Atlas" (atlasning o'zi) vaqtinchalik. Tashqi narsalar `quark-neuro` / Quark Neuro deb nomlanadi. Ilova va repo ichida almashtirish alohida ish, hali so'ralmagan.

## Oxirgi qilinganlar

| Ish | Commit |
|---|---|
| Maxfiylik sahifasi va "Yopiq sinov" oynasi (HISTORY "AI-9") | shu hujjat bilan birga |
| Limit tugayotganda ham AI javobni yozib tugatadi | `038421d` |
| Google oynasida Supabase manzili o'rniga Quark Neuro | `4869d57` |
| Chuqur tuzilma tanlansa miya shaffoflashadi; eng yaqin qo'shnilar ro'yxati | `75c2e19` |
| Haqiqiy modellar: bo'sh javob va qidiruv tuzatildi | `fa843ad` |

## Modellar sinovi

| Model | Natija | Narx |
|---|---|---|
| Claude Haiku 5.5 | ishlaydi; VPL somatotopiyasida xato qildi (oyoq lateral, u medial dedi) | ~0.08-0.25 sent/savol |
| Claude Opus 5.6 | ishlaydi | ~4 sent |
| GPT-6 Luna | 3 savol, uchalasi to'g'ri | ~0.05 sent |
| Gemini Helium | asboblar ishladi, limit tugab javob bermadi; tuzatildi, **haqiqiy modelda qayta sinalmagan** | 2.8 sent (javobsiz) |
| Sonnet 5.6, Fable 5.2, GPT-6.2 Sol, GPT-6.3 Astra, Gemini 4 Neon, Gemini 4 Carbon | **sinalmagan** | |

- Limit: odamga kuniga $0.12, hammaga birga $0.50, Toshkent vaqti bilan yarim tunda yangilanadi. 2026-12-28 dagisi sinovda deyarli tugadi. Limitni foydalanuvchi so'zisiz oshirmang.
- Bitta savolga oldindan ushlanadigan summa: Neon 3.75, Carbon va Opus 5, Astra va Fable 10 sent. Bir kunda hammasi sig'maydi.
- Sinovda modelni `atlasModel[env]` ga qo'ying (`choose('atlas', id)` uni o'zgartirmaydi) va server javobidagi `model` maydonidan tasdiqlang.

## Oldinda (tartib bilan)

1. **Maxfiylik sahifasi: tayyor, faqat "Aloqa" bo'sh.** Foydalanuvchi ism va ochiq email beradi (shaxsiy manzilini so'ramasdan yozmang) → `scripts/privacy.mjs` `CONTACT`. Bo'sh turganda `check-site.mjs` saytni chiqarmaydi. Keyin Google Cloud → Branding ga `https://quarkneuro.com/privacy/` yoziladi.
2. **Limit yangilangach:** Gemini Helium'ni qayta sinash, keyin qolgan modellar.
3. **Do'stlar bilan sinov** (qaror: quarkneuro.com da, "Yopiq sinov" oynasi bilan, alohida sayt emas): ilova internetda ochilishi kerak (hozir faqat shu Mac'da). Buning uchun birlashtirish, sayt build'ida AI'ni yoqish, Supabase `ALLOWED_ORIGINS` ga `https://quarkneuro.com`, do'stlar manzilini `ai_testers` ga va Google "Test users" ga qo'shish. Har biri rozilik bilan.
4. Safari, Firefox va haqiqiy telefonda sinash. Foydalanuvchi Safari'da ishlaydi.
5. Google brend tekshiruvi: jonli saytda oynada "quarkneuro.com" chiqadi, "Quark Neuro" nomi uchun kerak.
6. OpenRouter'dagi ishlatilmagan "Default key" ni ($100 chegara) foydalanuvchi o'chirsa bo'ladi.

**Ma'lum kamchilik:** Julich atlasida VPM ~1 mm bo'lakcha, shuning uchun VPL qo'shnilari orasida yo'q. Sahifa ochilganda konsolda bitta 403 bor: Geist shrifti. Bu worktree'da `node_modules` `neuro-atlas-sx` ga havola, Vite dev server papkadan tashqaridagi faylni bermaydi; build'da shrift joyida. `shot-account.mjs` shu sababli 2 ta FAIL yozadi.

Hisobni o'chirish va AI'ni hammaga ochish tartibi: `supabase/README.md`.

## Hisoblar

- **Supabase:** loyiha `quark-neuro` (`cuwcreoswqxilcqpgrjm`). `OPENROUTER_KEY` va Google provayderi yoqilgan, eski JWT tekshiruvi o'chiq.
- **Google Cloud:** loyiha `quark-neuro`, Testing rejimida (ko'pi bilan 100 odam). Qaytish manzillari: `http://localhost:3026/`, `https://quarkneuro.com/` va eski Supabase manzili.
- **OpenRouter:** $10 to'langan, avto-to'ldirish o'chiq. `quark-neuro` kaliti: jami $1 chegara, 2027-03-28 gacha.

## Qanday ishlanadi

- **Hisoblar bilan ishlash:** maxfiy bo'lmagan hamma qadamni Claude ichki brauzerda o'zi qiladi. Parol, maxfiy kalit, to'lov va kirish tasdig'i foydalanuvchida.
- **Tartib:** kichik namuna rasm bilan → ma'qullash → to'liq → testlar → branch'ga commit. Birlashtirish, GitHub'ga yuborish va saytga chiqarish faqat foydalanuvchi roziligi bilan, har safar.
- **AI testlari ($0):** `node scripts/audit-server-db.mjs`, `node scripts/audit-server.mjs`, `scripts/or-lock.sh node scripts/shot-server.mjs <papka>`, `NA_URL=http://localhost:3026/ scripts/or-lock.sh node scripts/audit-tutor.mjs`; faqat 3025 da: `audit-escape.mjs`. Ko'rinish: `audit-see.mjs`, `audit-shadow.mjs`, `audit-overlap.mjs`, `audit-pick.mjs`, `audit-turn.mjs`.
- **Commit oldidan:** `npx tsc -p tsconfig.app.json --noEmit` va `npx vite build --outDir $TMPDIR/acc-dist --emptyOutDir`. Xabar o'zbekcha: nima va NEGA. Fayllar nomi bilan qo'shiladi.
- **Commit qilinmaydi:** `data/raw`, `pipeline/.venv`, `scripts/_ap_vite.config.mjs`, `.env.ai.local`. Tegilmaydi: `master` papkasidagi `public/brand/`, `scripts/_x_tmp.mjs`.
- **Javoblar** oddiy o'zbekcha, kod izohlari inglizcha.

## Prompt

```text
Quark Neuro AI ishini davom ettiramiz. Avval shu hujjatni to'liq o'qing:
/Users/apple/Documents/Loyihalar/neuro-atlas/.claude/worktrees/atlas-pro/docs/handoff/AI-CONTINUE.md
Ish shu papkada, atlas/ai-account branchida davom etadi. Haqiqiy holatni tekshiring (git status, oxirgi commitlar, http://localhost:3026 ishlayaptimi; ishlamasa, yoqing).
Keyin menga qisqa ayting: qayerdamiz va "Oldinda" ro'yxatidan qaysi birini tavsiya qilasiz.
Har ishda avval kichik namunani rasm bilan ko'rsating, ma'qullasam to'liq qiling, tekshiring va branchga commit qiling.
Maxfiy bo'lmagan qadamlarni brauzerda o'zingiz qiling, menga faqat parol, maxfiy kalit va to'lov qolsin.
Hammasi professional darajada bo'lsin, qancha vaqt ketishidan qat'iy nazar. Javoblar oddiy o'zbekcha.
Birlashtirish, GitHub'ga yuborish va saytga chiqarish faqat mening roziligim bilan.
```
