# Neuro Atlas AI serveri

Panel → Supabase funksiyasi (`functions/atlas-ai/index.ts`) → OpenRouter → model. Limit bazada (`migrations/0001_atlas_ai.sql`).
Savol va javob matni saqlanmaydi; har so'rovning faqat modeli, token soni va narxi yoziladi.

## Ishga tushirish

Maxfiy kalitlar faqat Supabase sahifasiga yoziladi: chatga ham, repoga ham emas.

**1. Supabase** (supabase.com, bepul tarif)
1. New project: nomi `quark-neuro`, region Central EU (Frankfurt). Baza paroli o'zingizda qoladi.
2. SQL Editor → `migrations/0001_atlas_ai.sql` matnini to'liq qo'ying → Run. Keyin o'z manzilingizni qo'shing:
   `insert into public.ai_testers values ('manzil@gmail.com');` (kichik harflarda)
3. Edge Functions → Deploy a new function → Via Editor. Nomi aniq `atlas-ai`, ichiga `functions/atlas-ai/index.ts` matni → Deploy.
   Funksiya → Settings → **Verify JWT with legacy secret** o'chiq bo'lsin: u faqat eski kalit bilan imzolangan tokenni qabul qiladi, yangi loyihalar esa ES256 bilan imzolaydi. Kim so'rayotganini funksiyaning o'zi (`who()`) Supabase'dan tekshiradi.
4. Edge Functions → Secrets: `ALLOWED_ORIGINS` = `http://localhost:3026`.
5. Authentication → URL Configuration: Site URL `http://localhost:3026`, Redirect URLs ga `http://localhost:3026/**`.

**2. Google** (console.cloud.google.com, bepul)
0. Google hisobida ikki bosqichli tekshiruv (2-Step Verification) yoqilgan bo'lishi shart, aks holda Google Cloud ochilmaydi.
1. Yangi loyiha → Google Auth Platform: nomi Quark Neuro, Audience: External, Test users ga o'z manzilingiz.
2. Clients → Create client → Web application. Authorized redirect URIs: `http://localhost:3026/` va `https://quarkneuro.com/` (oxiridagi `/` bilan, Google harfma-harf solishtiradi).
   Ilova Google'ga o'zi o'tadi va imzolangan ID token'ni Supabase'ga beradi (`session.ts`). Supabase orqali o'tilsa, Google oynasi "….supabase.co" ga kirishni so'raydi.
3. Client ID va Client Secret ni o'sha Supabase sahifasiga yozing va Google'ni yoqing.

**3. Ilova:** repo ildizida `.env.ai.local` (gitignore). Bu uch qiymat ochiq, brauzerga baribir boradi:
```
VITE_ATLAS_URL=https://<loyiha>.supabase.co
VITE_ATLAS_KEY=sb_publishable_…
VITE_GOOGLE_CLIENT=….apps.googleusercontent.com
```
`npm run dev:ai` → http://localhost:3026. Oddiy `npm run dev` soxta server bilan qoladi.
Shu joyda Google bilan kirish va limit ko'rinishi kerak (hali $0).

**4. OpenRouter** (openrouter.ai, pul faqat shu yerda)
1. Hisob oching, Credits → $5 (komissiya bilan $5.80). Avto-to'ldirish (auto top-up) o'chiq tursin.
2. Keys → Create Key: nomi `quark-neuro`, **Credit limit: 1**. Kalitni (`sk-or-…`) to'g'ridan-to'g'ri Supabase → Edge Functions → Secrets ga `OPENROUTER_KEY` nomi bilan qo'ying.

## Boshqarish (SQL Editor)

- Haqiqiy narx, model bo'yicha: `select * from public.ai_costs;`
- Darhol to'xtatish: `update public.ai_settings set enabled = false;`
- Limitlar (dollarning milliondan biri): `update public.ai_settings set daily_free = 120000, daily_total = 500000;`
  (odamga kuniga $0.12, hammaga birga $0.50)

## Hisobni o'chirish

Maxfiylik sahifasi (`scripts/privacy.mjs`) buni so'ragan odamga va'da qiladi. So'rov hisobning o'z emailidan kelgan bo'lsin.
SQL Editor'da `manzil@gmail.com` ni almashtiring (kichik harflarda):

```sql
begin;
delete from auth.users where email = 'manzil@gmail.com';
delete from public.ai_testers where email = 'manzil@gmail.com';
commit;
```

Hisob, kunlik sarf va taklif o'chadi; so'rovlarning narxi odamga bog'lanmagan holda qoladi. Ikkinchi qator shart: taklif ro'yxati hisobga
bog'lanmagan, o'zi o'chmaydi. Google "Test users" ro'yxatidan ham olib tashlang. Odam haqida nima saqlanganini ko'rish:
`select email, raw_user_meta_data, created_at from auth.users where email = 'manzil@gmail.com';`

## Hammaga ochish

Ikkala joy birga: serverda `update public.ai_settings set invite_only = false;`, ilovada `CLOSED_TEST = false` (`src/ui/AtlasAccount.tsx`).

## Tekshirish (hisobsiz, $0)

- `node scripts/audit-server-db.mjs`: limit qoidalari, vaqtinchalik Postgres'da.
- `node scripts/audit-server.mjs`: funksiya, soxta Google va OpenRouter bilan.
- `scripts/or-lock.sh node scripts/shot-server.mjs <papka>`: brauzerda to'liq yo'l.

Model yoki narx o'zgarsa: `src/ai/atlas/levels.ts` va `index.ts` dagi `PRICES` birga (audit solishtiradi).
