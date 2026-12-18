-- INSULT NAZORAT bot bazasi (Supabase loyiha: insult-nazorat-bot, ref ickdhwngnndnedxpdgbj)
-- Bu fayl ma'lumot uchun nusxa: migratsiya bot loyihasiga allaqachon qo'llangan (insult_bemorlar_asos).
-- Registr bazasiga QO'LLANMANG.
create table public.insult_bemorlar (
  id uuid primary key default gen_random_uuid(),
  registr_id uuid not null unique,
  kt_no text, fio text, tugilgan_sana text, tugilgan_yil text, jins text,
  viloyat text, muassasa text, qabul_vaqt timestamptz, insult_turi text, status text,
  muolaja_turi text, nihss_qabul integer, gcs_qabul integer, mskt text,
  kt_vaqti timestamptz, trombolizis_vaqti timestamptz, trombektomiya_vaqti timestamptz,
  klinik jsonb not null default '{}'::jsonb,
  yuboruvchi_id uuid,
  yuborilgan_vaqt timestamptz not null default now(),
  bog_lash_kodi_hash text unique,
  bog_lash_muddati timestamptz,
  telegram_chat_id bigint unique,
  telegram_bog_langan timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.insult_bemorlar enable row level security;           -- siyosat yo'q: faqat service_role
revoke all on public.insult_bemorlar from anon, authenticated;

-- Bot /start KOD kelganda chaqiradi (service_role kaliti bilan): kod bir marta va 3 kun amal qiladi.
-- bogla_telegram(kod, chat_id) -> {"ok":true,"registr_id":...} yoki {"ok":false,"sabab":...}
