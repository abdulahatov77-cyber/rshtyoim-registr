# Insult bemorini INSULT NAZORAT botiga yuborish

## Qanday ishlaydi
1. Bemor kartasida (faqat INSULT) «🧠 INSULT NAZORAT BOTGA YUBORISH» tugmasi.
2. Tugma Edge Function `insult-bot-yuborish` ni chaqiradi. Funksiya: kirgan foydalanuvchini va ruxsatini tekshiradi
   (`insult_bot_ruxsat`: super_admin — hammasi, admin — o'z viloyati, shifokor (user) — o'z muassasasi; rahbar yubora olmaydi),
   bemorni `id` bo'yicha o'qiydi, bot bazasiga yozadi.
3. Takror yuborish yo'q: registrda `insult_bot_yuborish.qabul_id` (PK), bot bazasida `registr_id` UNIQUE.
4. Holat `insult_bot_yuborish` jadvalida: jarayonda / yuborilgan (+ vaqt) / xato (+ matn). Karta shuni ko'rsatadi.
5. Telegram avtomatik bog'lanmaydi: yuborilganda 8 belgili bir martalik kod beriladi (3 kun). Bemor/qarindosh
   botga `/start KOD` yuborganda bot `bogla_telegram(kod, chat_id)` ni chaqiradi.

## O'rnatish (bir marta)
Registr loyihasi (`udayvbywwnulbxrvxknm`) → Edge Functions → Secrets → ikkita sozlama qo'shing:

| Nomi | Qiymati |
|---|---|
| `BOT_SUPABASE_URL` | `https://ickdhwngnndnedxpdgbj.supabase.co` |
| `BOT_SUPABASE_SERVICE_KEY` | bot loyihasi (`insult-nazorat-bot`) → Project Settings → API Keys → `service_role` (secret) kaliti |

Kalitni hech qayerga (chat, kod, GitHub) yozmang. Edge Function `insult-bot-yuborish` allaqachon joylangan
(`verify_jwt: true`); sozlamalar qo'shilmaguncha tugma «Bot bazasi hali sozlanmagan» xabarini beradi.

## Botni bazaga ulash (keyingi bosqich)
Bot (`insult-nazorat-bot/bot.py`) hozircha bazaga ulanmagan. `/start KOD` ni qabul qilish uchun botga bot loyihasining
`service_role` kaliti (faqat bot serverida, muhit o'zgaruvchisi sifatida) va `supabase` kutubxonasi kerak:
`sb.rpc('bogla_telegram', {'p_kod': kod, 'p_chat_id': message.chat.id}).execute()`.
Kodni Telegram `https://t.me/INSULTNAZORAT?start=KOD` havolasi ham to'g'ridan yuboradi.

## Yuborilgan maydonlar
id (registr_id), kt_no, fio, tugilgan_sana/yil, jins, viloyat, muassasa, qabul_vaqt, insult_turi, status, muolaja_turi,
nihss_qabul, gcs_qabul, mskt, kt_vaqti, trombolizis_vaqti, trombektomiya_vaqti va `klinik` (JSON): aha_bali, qon_bosimi,
xavf omillari, puls, vazn, boy, simptom_vaqt, birlamchi/takroriy, murojaat yo'li, tez yordam vaqti, yutish testi,
ASPECTS, MSKT angiografiya, okklyuziya segmenti, tasvir turi, dinamika muolajasi, reperfuziya rad sababi,
o'tkazilgan muassasa, yashash joyi, fuqarolik.

## Cheklov
Bemor boshqa muassasaga o'tkazilsa, yangi muassasada yangi yozuv (boshqa id) ochiladi: uni ham alohida yuborish mumkin.
