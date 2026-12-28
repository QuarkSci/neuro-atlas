// The privacy policy, in both languages. Every sentence describes what the code does: when the server
// (supabase/), the sign-in (src/ai/atlas/session.ts) or the stored preferences change, change it here and in DATE.
import { PRIVACY, esc } from './page-shell.mjs'

/** Who answers for the data, shown to everyone: { name, email }. scripts/check-site.mjs stops the site while it is empty. */
const CONTACT = { name: 'Quark Neuro', email: 'contact@quarkneuro.com' }
const contact = (missing) =>
  CONTACT ? `${esc(CONTACT.name)}, <a href="mailto:${esc(CONTACT.email)}">${esc(CONTACT.email)}</a>` : `<span class="todo" data-missing="contact">${missing}</span>`

const CSS = `.short{list-style:none;margin:20px 0 8px;padding:0;border-top:1px solid var(--ln)}.short li{padding:11px 0;border-bottom:1px solid var(--ln)}
dl{margin:6px 0 12px;display:grid;grid-template-columns:minmax(130px,190px) 1fr}dt,dd{margin:0;padding:11px 0;border-top:1px solid var(--ln)}dt{font-weight:600;padding-right:18px}
@media(max-width:560px){dl{display:block}dd{border:0;padding-top:0}dt{padding-bottom:2px}}
@media(max-width:560px){header .w{gap:8px 14px;font-size:15px}}li{margin-bottom:5px}.todo{border:1px dashed var(--ac);border-radius:6px;padding:0 7px}`

const T = {
  uz: {
    title: 'Maxfiylik siyosati',
    date: 'Yangilangan: 2026-yil 28-dekabr',
    lead: "Quark Neuro bepul 3D miya atlasi. Bu sahifa atlas va undagi AI yordamchi qaysi ma'lumotni olishini, uni kimga yuborishini va qanday o'chirtirishni tushuntiradi.",
    short: [
      "<b>Atlas uchun hisob kerak emas.</b> Reklama va kuzatuv vositalari yo'q.",
      '<b>AI savollaringiz va javoblar bazamizda saqlanmaydi.</b> Ular javob olish uchun AI kompaniyasiga yuboriladi.',
      "<b>Ma'lumotingizni sotmaymiz</b> va undan AI o'rgatish uchun foydalanmaymiz.",
      "<b>Bemor ma'lumotini yozmang.</b> Xizmat buning uchun mo'ljallanmagan.",
    ],
    body: `
<h2>Atlasni ochganingizda</h2>
<p>Til, mavzu va test natijalari kabi sozlamalar faqat brauzeringizda saqlanadi. Sayt GitHub Pages'da turadi: GitHub xavfsizlik uchun tashrif buyurganlarning IP manzilini yozib boradi.</p>
<h2>Google bilan kirganingizda</h2>
<p>AI yordamchi uchun Google hisobi kerak. Google bizga ismingiz, email manzilingiz, profil rasmingiz va Google hisobingizning ID raqamini beradi. Pochtangiz, fayllaringiz va kontaktlaringizni ko'ra olmaymiz, bunga ruxsat ham so'ramaymiz.</p>
<p>Bu ma'lumot faqat sizni tanish, sinovga taklif qilinganingizni tekshirish va kunlik limitni hisoblash uchun ishlatiladi.</p>
<h2>AI'ga savol berganingizda</h2>
<p>Yuboriladi: savolingiz, shu suhbatdagi oldingi xabarlar, o'zingiz qo'shgan rasmlar va ekranda nima ochiqligi (masalan, tanlangan tuzilma). Ismingiz va emailingizni AI kompaniyasiga yubormaymiz.</p>
<p>Yo'li: brauzeringiz → serverimiz → OpenRouter → tanlangan model kompaniyasi yoki uni ishlatib beruvchi bulut xizmati. Suhbat faqat ochiq sahifada turadi, sahifani yangilasangiz yo'qoladi.</p>
<h2>Kim nimani oladi</h2>
<dl>
<dt>Supabase</dt><dd>Hisobingiz va limit bazasi, Germaniyada (Frankfurt). AI savollari Supabase'dagi server funksiyamizdan o'tadi, lekin bazaga yozilmaydi.</dd>
<dt>OpenRouter</dt><dd>Savolni modelga yetkazadi. O'z qoidasiga ko'ra savol matnini odatda saqlamaydi, token soni kabi texnik ma'lumotni saqlaydi.</dd>
<dt>Anthropic, OpenAI, Google</dt><dd>Siz tanlagan model javob yozadi. OpenRouter'dan faqat foydalanuvchi ma'lumotini yig'maydigan xizmatlarni ishlatishni so'raymiz.</dd>
<dt>PubMed, Crossref</dt><dd>AI maqola qidirsa yoki tekshirsa, qidiruv so'zi yoki maqola raqami brauzeringizdan to'g'ridan-to'g'ri ularga boradi.</dd>
</dl>
<p>Istisno: suiiste'mol yoki noqonuniy kontent deb belgilangan savolni bu kompaniyalar tekshirish uchun saqlab qolishi mumkin. Ularning serverlari boshqa davlatlarda bo'lishi mumkin.</p>
<h2>Nima saqlanadi va qancha</h2>
<dl>
<dt>Hisobingiz</dt><dd>Ism, email, profil rasmi manzili, Google ID. Siz o'chirishni so'raguningizcha. Taklif ro'yxatida bo'lmasangiz ham, kirganingizda hisob yaratiladi.</dd>
<dt>Sarf</dt><dd>Har so'rovning vaqti, modeli, token soni, narxi va holati. Hisob o'chirilgach, sizga bog'lanmagan holda qoladi.</dd>
<dt>Texnik jurnal</dt><dd>Xatolarni topish uchun xizmatlarimizda qisqa muddat turadi.</dd>
</dl>
<h2>O'z API kalitingiz bilan</h2>
<p>Kalit brauzeringizda saqlanadi va savollar to'g'ridan-to'g'ri o'sha kompaniyaga boradi, serverimizdan o'tmaydi. Bunda o'sha kompaniyaning qoidalari amal qiladi.</p>
<h2>Shifokorlar va tadqiqotchilar uchun</h2>
<ul>
<li>Ism, tug'ilgan sana, kasallik tarixi raqami yoki odamni tanitadigan boshqa ma'lumotni yozmang.</li>
<li>Rasm qo'shishdan oldin undagi yozuvlarni tekshiring: MRI va KT kadrlarida bemor ismi bo'lishi mumkin. Yuzni ko'rsatadigan 3D tasvir ham odamni tanitadi.</li>
<li>Ismni kod bilan almashtirish yetarli emas: noyob holat, sana va shifoxona birga odamni tanitishi mumkin.</li>
<li>Chop etilmagan yoki etika qo'mitasi cheklagan ma'lumotni yubormang.</li>
<li>Bemor ma'lumotini qayta ishlash bo'yicha shartnoma (HIPAA BAA, GDPR DPA) taklif qilmaymiz.</li>
</ul>
<p>AI xato qilishi mumkin. U ta'lim uchun, tashxis va davolash uchun emas.</p>
<h2>Huquqlaringiz</h2>
<p>Siz haqingizda nima saqlanganini so'rashingiz, uni tuzattirishingiz yoki hisobingizni o'chirtirishingiz mumkin. Hisobingiz ulangan emaildan yozing: hisob, kunlik sarf va taklif ro'yxatidagi manzilingiz o'chiriladi. Google ruxsatini <a href="https://myaccount.google.com/connections">Google hisobingizdan</a> ham bekor qilsa bo'ladi.</p>
<h2>Aloqa</h2>
<p>${contact("Mas'ul shaxs va email hali kiritilmagan")}</p>
<p class="m">Qoida o'zgarsa, shu sahifa va yuqoridagi sana yangilanadi.</p>`,
  },
  en: {
    title: 'Privacy policy',
    date: 'Updated: 28 December 2026',
    lead: 'Quark Neuro is a free 3D brain atlas. This page explains what the atlas and its AI tutor receive, who it is sent to, and how to have it deleted.',
    short: [
      '<b>The atlas needs no account.</b> There are no ads and no tracking tools.',
      '<b>Your AI questions and the answers are not stored in our database.</b> They are sent to an AI company to get the answer.',
      '<b>We do not sell your data</b> or use it to train AI.',
      '<b>Do not enter patient data.</b> The service is not meant for it.',
    ],
    body: `
<h2>When you open the atlas</h2>
<p>Settings such as language, theme and quiz results are kept only in your browser. The site is hosted on GitHub Pages: GitHub logs visitors' IP addresses for security.</p>
<h2>When you sign in with Google</h2>
<p>The AI tutor needs a Google account. Google gives us your name, email address, profile picture and Google account ID. We cannot see your mail, files or contacts, and we do not ask for that access.</p>
<p>We use this only to recognise you, check that you are invited to the test, and count your daily limit.</p>
<h2>When you ask the AI</h2>
<p>What is sent: your question, the earlier messages of the same chat, any pictures you attach, and what is open on your screen (for example, the selected structure). We do not send your name or email to the AI company.</p>
<p>The route: your browser → our server → OpenRouter → the company behind the chosen model, or a cloud service that runs it. The chat lives only in the open page and is gone when you reload it.</p>
<h2>Who receives what</h2>
<dl>
<dt>Supabase</dt><dd>Your account and the limit database, in Germany (Frankfurt). AI questions pass through our server function on Supabase but are not written to the database.</dd>
<dt>OpenRouter</dt><dd>Passes the question to the model. By its own policy it does not normally store the text, but keeps technical data such as token counts.</dd>
<dt>Anthropic, OpenAI, Google</dt><dd>The model you chose writes the answer. We ask OpenRouter to use only services that do not collect user data.</dd>
<dt>PubMed, Crossref</dt><dd>When the AI searches for or checks a paper, the search words or paper ID go to them directly from your browser.</dd>
</dl>
<p>Exception: these companies may keep a question flagged as abuse or illegal content so they can review it. Their servers may be in other countries.</p>
<h2>What is stored, and for how long</h2>
<dl>
<dt>Your account</dt><dd>Name, email, profile picture address, Google ID. Until you ask us to delete it. Signing in creates an account even if you are not on the invitation list.</dd>
<dt>Usage</dt><dd>The time, model, token count, cost and status of each request. After your account is deleted it stays without a link to you.</dd>
<dt>Technical logs</dt><dd>Kept by our service providers for a short time to find faults.</dd>
</dl>
<h2>With your own API key</h2>
<p>The key is kept in your browser and questions go straight to that company, not through our server. That company's rules apply.</p>
<h2>For clinicians and researchers</h2>
<ul>
<li>Do not enter names, birth dates, record numbers or anything else that identifies a person.</li>
<li>Check a picture for text before attaching it: MRI and CT frames can carry the patient's name. A 3D view that shows the face also identifies a person.</li>
<li>Replacing the name with a code is not enough: a rare case, a date and a hospital together can identify someone.</li>
<li>Do not send unpublished data or data restricted by an ethics committee.</li>
<li>We do not offer agreements for processing patient data (HIPAA BAA, GDPR DPA).</li>
</ul>
<p>The AI can be wrong. It is for education, not for diagnosis or treatment.</p>
<h2>Your rights</h2>
<p>You can ask what is stored about you, have it corrected, or have your account deleted. Write from the email of your account: the account, your daily usage and your address on the invitation list are deleted. You can also withdraw access in <a href="https://myaccount.google.com/connections">your Google account</a>.</p>
<h2>Contact</h2>
<p>${contact('Responsible person and email not filled in yet')}</p>
<p class="m">If the policy changes, this page and the date above are updated.</p>`,
  },
}

export function privacyPage(lang) {
  const t = T[lang]
  return {
    lang,
    url: PRIVACY[lang],
    alt: PRIVACY[lang === 'en' ? 'uz' : 'en'],
    title: `${t.title} | Quark Neuro`,
    description: t.lead,
    note: 'Quark Neuro',
    css: CSS,
    type: 'website',
    body: `<h1>${t.title}</h1>\n<p class="m">${t.date}</p>\n<p>${t.lead}</p>\n<ul class="short">${t.short.map((s) => `<li>${s}</li>`).join('')}</ul>${t.body}`,
  }
}
