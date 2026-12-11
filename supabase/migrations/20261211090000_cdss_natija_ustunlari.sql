-- Klinik qaror yordamchisi (cdss.js) natijasini qabul yozuvi bilan saqlash (reja 4.3).
-- Faqat yangi, bo'sh (NULL) ustunlar qo'shiladi; mavjud yozuvlar o'zgarmaydi.
-- Natija forma saqlangan paytdagi holat bo'yicha yoziladi (js/pages/*-yangi.js _cdssSaqlash).
begin;

alter table public.insult_qabul
  add column if not exists cdss_versiya      text,
  add column if not exists cdss_vaqt         timestamptz,
  add column if not exists cdss_daraja       text,
  add column if not exists cdss_kodlar       text[],
  add column if not exists cdss_xulosa       text,
  add column if not exists cdss_tavsiya      text[],
  add column if not exists cdss_profilaktika text[];

alter table public.infarkt_qabul
  add column if not exists cdss_versiya      text,
  add column if not exists cdss_vaqt         timestamptz,
  add column if not exists cdss_daraja       text,
  add column if not exists cdss_kodlar       text[],
  add column if not exists cdss_xulosa       text,
  add column if not exists cdss_tavsiya      text[],
  add column if not exists cdss_profilaktika text[];

comment on column public.insult_qabul.cdss_daraja  is 'Klinik qaror yordamchisi: xavf darajasi (saqlash paytida)';
comment on column public.infarkt_qabul.cdss_daraja is 'Klinik qaror yordamchisi: xavf darajasi (saqlash paytida)';
comment on column public.insult_qabul.cdss_kodlar  is 'Klinik qaror yordamchisi: tavsiya kodlari (hisobot uchun)';
comment on column public.infarkt_qabul.cdss_kodlar is 'Klinik qaror yordamchisi: tavsiya kodlari (hisobot uchun)';

commit;

-- Orqaga qaytarish (kerak bo'lsa):
-- alter table public.insult_qabul  drop column if exists cdss_versiya, drop column if exists cdss_vaqt, drop column if exists cdss_daraja,
--   drop column if exists cdss_kodlar, drop column if exists cdss_xulosa, drop column if exists cdss_tavsiya, drop column if exists cdss_profilaktika;
-- alter table public.infarkt_qabul drop column if exists cdss_versiya, drop column if exists cdss_vaqt, drop column if exists cdss_daraja,
--   drop column if exists cdss_kodlar, drop column if exists cdss_xulosa, drop column if exists cdss_tavsiya, drop column if exists cdss_profilaktika;
