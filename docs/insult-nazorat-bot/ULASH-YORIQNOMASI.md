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

## O'rnatish
Registr tomonida qo'lda sozlama kerak emas: bot bazasining manzili va yozish kaliti registr bazasidagi yopiq
`bot_ulanish` jadvalida (faqat server o'qiydi), bot bazasi esa faqat shu kalit bilan `qabul_registrdan()` orqali yozishga
ruxsat beradi. Bot bazasining `service_role` kaliti registrda saqlanmaydi. Edge Function `insult-bot-yuborish`
joylangan (`verify_jwt: true`).

## Botni bazaga ulash (keyingi bosqich)
Bot (`insult-nazorat-bot/bot.py`) hozircha bazaga ulanmagan. `/start KOD` ni qabul qilish uchun botga bot loyihasining
`service_role` kaliti (faqat bot serverida, muhit o'zgaruvchisi sifatida) va `supabase` kutubxonasi kerak:
`sb.rpc('bogla_telegram', {'p_kod': kod, 'p_chat_id': message.chat.id}).execute()`.
Kodni Telegram `https://t.me/InsultNazoratUzBot?start=KOD` havolasi ham to'g'ridan yuboradi.

## Yuborilgan maydonlar
id (registr_id), kt_no, fio, tugilgan_sana/yil, jins, viloyat, muassasa, qabul_vaqt, insult_turi, status, muolaja_turi,
nihss_qabul, gcs_qabul, mskt, kt_vaqti, trombolizis_vaqti, trombektomiya_vaqti va `klinik` (JSON): aha_bali, qon_bosimi,
xavf omillari, puls, vazn, boy, simptom_vaqt, birlamchi/takroriy, murojaat yo'li, tez yordam vaqti, yutish testi,
ASPECTS, MSKT angiografiya, okklyuziya segmenti, tasvir turi, dinamika muolajasi, reperfuziya rad sababi,
o'tkazilgan muassasa, yashash joyi, fuqarolik.

## Cheklov
Bemor boshqa muassasaga o'tkazilsa, yangi muassasada yangi yozuv (boshqa id) ochiladi: uni ham alohida yuborish mumkin.

## Bemor nazorati («Nazorat» tabi)
- Insult bemori kartasida «💊 Nazorat» tabi: dori tayinlash/bekor qilish, bemorga xabar, xabarlar va «Ichdi/Ichmadi» javoblari.
- Yozish: faqat Shifokor (bazada `role='user'`, o'z muassasasi bemori) va super admin — `insult_nazorat_yozish_ruxsat()`.
  Ko'rish: bemorni RLS bo'yicha ko'ra oladigan har kim (admin, rahbar ham) — faqat o'qish.
- Edge Function `insult-bot-nazorat` → bot bazasidagi `registr_nazorat(p_kalit, p_amal, p_data)` (sxema: `bot-db-nazorat.sql`).
- Bot (Render) har 30 soniyada `bot_navbat_ol()` ni chaqiradi: vaqti kelgan dori eslatmalarini yaratadi (Toshkent vaqti,
  2 soatdan eski eslatma yuborilmaydi) va yuboradi; tugma bosilganda `bot_dori_javob()`. Bot o'zidan dori tavsiya qilmaydi.

## Bemor savoli («❓ Shifokorga savol»)
- Botda «❓ Shifokorga savol» tugmasi: bemor savolini bitta xabarda yozadi (15 daqiqa kutiladi, faqat matn,
  1000 belgigacha, sutkasiga 10 tagacha). Savol bot bazasidagi `bemor_savol` jadvaliga `bot_savol_saqla()` orqali tushadi.
  Bot tibbiy savolga o'zi javob bermaydi; shoshilinch holatda 103 ga qo'ng'iroq qilishni eslatadi.
- Registrda: menyuda «Savollar» (javob kutayotganlar soni bilan) — `insult-bot-nazorat` amal `savollar`; ro'yxat
  foydalanuvchi RLS bo'yicha ko'ra oladigan bemorlar bilan cheklanadi. «Kartani ochish» → kartaning «💊 Nazorat» tabi.
- Kartada savollar sariq qatorda; «Javob yozish» → amal `savol_javob` (750 belgigacha). Javob bemorga
  «👨‍⚕️ Shifokoringizdan xabar: ❓ Savolingiz: … + javob» ko'rinishida boradi; savol «Javob berildi» bo'ladi.
  Javob yozish huquqi dori tayinlash bilan bir xil (Shifokor — o'z muassasasi, super admin).
- Yangi menyu tugmasi bemorga `/start` bosilgandan keyin ko'rinadi.

## Shifokor Telegrami (bemor savoli xabarnomasi)
- Saytda: «Sozlamalar» → «🔔 Bemor savollari Telegramga» → «Telegramni ulash». `insult-bot-nazorat` amal `tg_kod`
  10 belgili bir martalik kod beradi (15 daqiqa amal qiladi; bot bazasida faqat sha256 saqlanadi) va QR chiqadi.
  Shifokor QR ni skanerlab Telegram'da «START» bosadi → bot `bot_shifokor_bogla()` orqali chat'ni profilga bog'laydi.
  Holat — `tg_holat`, uzish — `tg_uz`. Profil faqat JWT dan olinadi (boshqa shifokor nomidan ulab bo'lmaydi).
- Bemor savol yozganda xabar FAQAT shu bemorni botga yuborgan shifokorga (`insult_bemorlar.yuboruvchi_id`) boradi:
  bot har 30 soniyada `bot_shifokor_navbat()` ni o'qiydi, yuboradi va `bot_shifokor_natija()` bilan belgilaydi
  (xato bo'lsa 5 daqiqadan keyin qayta, ko'pi bilan 3 marta; 24 soatdan eski savol yuborilmaydi).
- Shifokor shu xabarga Telegram'da «Javob» (Reply) qiladi → `bot_shifokor_javob()`: javob bemorga boradi va savol
  saytda ham «Javob berildi» bo'ladi. Boshqa shifokorning yoki begona chat'ning javobi qabul qilinmaydi; javob 750 belgigacha.
