-- INSULT NAZORAT bot bazasi (loyiha ickdhwngnndnedxpdgbj): dori tayinlash, eslatmalar, shifokor xabarlari, bemor javoblari.
-- Registr bu jadvallarga faqat registr_nazorat(p_kalit, ...) orqali (maxfiy kalit bilan) yozadi/o'qiydi.
-- Bot (service_role) faqat bot_navbat_ol / bot_xabar_natija / bot_dori_javob / bot_dorilarim / bot_savol_saqla funksiyalarini chaqiradi.

create or replace function public.vaqtlar_togri(v text[]) returns boolean
language sql immutable as $$
  select coalesce(bool_and(x ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), false) from unnest(v) x
$$;

create table if not exists public.dori_tayinlov (
  id uuid primary key default gen_random_uuid(),
  registr_id uuid not null references public.insult_bemorlar(registr_id) on delete cascade,
  dori_nomi text not null check (length(btrim(dori_nomi)) between 1 and 120),
  doza text not null check (length(btrim(doza)) between 1 and 60),
  vaqtlar text[] not null check (cardinality(vaqtlar) between 1 and 6 and public.vaqtlar_togri(vaqtlar)),
  boshlanish date not null,
  kunlar int not null check (kunlar between 1 and 365),
  izoh text check (izoh is null or length(izoh) <= 300),
  tayinlagan_id uuid not null,
  tayinlagan_fio text,
  faol boolean not null default true,
  bekor_vaqt timestamptz,
  bekor_qilgan_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists dori_tayinlov_registr_idx on public.dori_tayinlov (registr_id, created_at desc);

create table if not exists public.bot_xabar (
  id uuid primary key default gen_random_uuid(),
  registr_id uuid not null references public.insult_bemorlar(registr_id) on delete cascade,
  turi text not null check (turi in ('shifokor', 'dori')),
  matn text not null check (length(matn) between 1 and 1000),
  tayinlov_id uuid references public.dori_tayinlov(id) on delete cascade,
  reja_vaqt timestamptz not null default now(),
  holat text not null default 'kutilmoqda' check (holat in ('kutilmoqda', 'yuborilmoqda', 'yuborildi', 'xato', 'bekor')),
  urinish int not null default 0,
  olingan_vaqt timestamptz,
  yuborilgan_vaqt timestamptz,
  xato_matn text,
  javob text check (javob in ('ichdi', 'ichmadi')),
  javob_vaqt timestamptz,
  yaratgan_id uuid,
  yaratgan_fio text,
  created_at timestamptz not null default now(),
  unique (tayinlov_id, reja_vaqt)
);
create index if not exists bot_xabar_navbat_idx on public.bot_xabar (holat, reja_vaqt);
create index if not exists bot_xabar_registr_idx on public.bot_xabar (registr_id, reja_vaqt desc);

alter table public.dori_tayinlov enable row level security;
alter table public.bot_xabar enable row level security;
revoke all on public.dori_tayinlov, public.bot_xabar from anon, authenticated;

-- Registr kalitini tekshirish (qabul_registrdan bilan bir xil qoida)
create or replace function public._registr_kalit_tekshir(p_kalit text) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
declare h text;
begin
  select kalit_hash into h from public.registr_kalit where id = 1;
  if h is null or h = 'hali-sozlanmagan' or p_kalit is null
     or encode(extensions.digest(p_kalit, 'sha256'), 'hex') <> h then
    raise exception 'Ruxsat yo''q' using errcode = '42501';
  end if;
end $$;
revoke all on function public._registr_kalit_tekshir(text) from public, anon, authenticated;

-- Bemor savollari (bot «❓ Shifokorga savol») va shifokor javobi
create table if not exists public.bemor_savol (
  id uuid primary key default gen_random_uuid(),
  registr_id uuid not null references public.insult_bemorlar(registr_id) on delete cascade,
  matn text not null check (length(btrim(matn)) between 1 and 1000),
  chat_id bigint not null,
  created_at timestamptz not null default now(),
  javob_xabar_id uuid references public.bot_xabar(id) on delete set null,
  javob_vaqt timestamptz,
  javob_bergan_id uuid,
  javob_bergan_fio text
);
create index if not exists bemor_savol_registr_idx on public.bemor_savol (registr_id, created_at desc);
create index if not exists bemor_savol_ochiq_idx on public.bemor_savol (created_at desc) where javob_vaqt is null;
alter table public.bemor_savol enable row level security;
revoke all on public.bemor_savol from anon, authenticated;

-- Bot: bemor savolini saqlaydi (faqat bog'langan chat; sutkasiga 10 tagacha)
create or replace function public.bot_savol_saqla(p_chat_id bigint, p_matn text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.insult_bemorlar; n int; m text := btrim(coalesce(p_matn, ''));
begin
  select * into b from public.insult_bemorlar where telegram_chat_id = p_chat_id;
  if b.id is null then return jsonb_build_object('ok', false, 'sabab', 'bog_lanmagan'); end if;
  if length(m) < 1 then return jsonb_build_object('ok', false, 'sabab', 'bosh'); end if;
  if length(m) > 1000 then return jsonb_build_object('ok', false, 'sabab', 'uzun'); end if;
  select count(*) into n from public.bemor_savol where registr_id = b.registr_id and created_at > now() - interval '24 hours';
  if n >= 10 then return jsonb_build_object('ok', false, 'sabab', 'limit'); end if;
  insert into public.bemor_savol (registr_id, matn, chat_id) values (b.registr_id, m, p_chat_id);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.bot_savol_saqla(bigint, text) from public, anon, authenticated;
grant execute on function public.bot_savol_saqla(bigint, text) to service_role;

-- Registr kirish nuqtasi: savollar qo'shildi (holat ichida, savol_javob, savollar_ochiq)
create or replace function public.registr_nazorat(p_kalit text, p_amal text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_reg uuid := nullif(p_data->>'registr_id', '')::uuid;
  b public.insult_bemorlar;
  s public.bemor_savol;
  v_id uuid;
  v_vaqtlar text[];
begin
  perform public._registr_kalit_tekshir(p_kalit);

  if p_amal = 'savollar_ochiq' then
    return jsonb_build_object('savollar', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'registr_id', q.registr_id, 'matn', q.matn, 'created_at', q.created_at)
                       order by q.created_at desc)
        from (select * from public.bemor_savol where javob_vaqt is null order by created_at desc limit 500) q), '[]'::jsonb));
  end if;

  select * into b from public.insult_bemorlar where registr_id = v_reg;

  if p_amal = 'holat' then
    if b.id is null then return jsonb_build_object('bemor_bor', false); end if;
    return jsonb_build_object(
      'bemor_bor', true,
      'bog_langan', b.telegram_chat_id is not null,
      'bog_langan_vaqt', b.telegram_bog_langan,
      'tayinlovlar', coalesce((select jsonb_agg(to_jsonb(t) - 'tayinlagan_id' - 'bekor_qilgan_id' order by t.faol desc, t.created_at desc)
                               from public.dori_tayinlov t where t.registr_id = v_reg), '[]'::jsonb),
      'xabarlar', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'turi', x.turi, 'matn', x.matn, 'reja_vaqt', x.reja_vaqt,
                               'holat', x.holat, 'yuborilgan_vaqt', x.yuborilgan_vaqt, 'javob', x.javob, 'javob_vaqt', x.javob_vaqt,
                               'yaratgan_fio', x.yaratgan_fio) order by x.reja_vaqt desc)
                            from (select * from public.bot_xabar where registr_id = v_reg and holat <> 'bekor'
                                  order by reja_vaqt desc limit 60) x), '[]'::jsonb),
      'savollar', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'matn', q.matn, 'created_at', q.created_at,
                               'javob_vaqt', q.javob_vaqt, 'javob_bergan_fio', q.javob_bergan_fio) order by q.created_at desc)
                            from (select * from public.bemor_savol where registr_id = v_reg order by created_at desc limit 60) q), '[]'::jsonb));
  end if;

  if b.id is null then raise exception 'Bemor bot bazasida yo''q' using errcode = 'P0002'; end if;

  if p_amal = 'dori_qosh' then
    select array_agg(distinct v order by v) into v_vaqtlar from jsonb_array_elements_text(p_data->'vaqtlar') v;
    insert into public.dori_tayinlov (registr_id, dori_nomi, doza, vaqtlar, boshlanish, kunlar, izoh, tayinlagan_id, tayinlagan_fio)
    values (v_reg, btrim(p_data->>'dori_nomi'), btrim(p_data->>'doza'), v_vaqtlar,
            coalesce((p_data->>'boshlanish')::date, (now() at time zone 'Asia/Tashkent')::date),
            (p_data->>'kunlar')::int, nullif(btrim(coalesce(p_data->>'izoh', '')), ''),
            (p_data->>'yuboruvchi_id')::uuid, p_data->>'yuboruvchi_fio')
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  if p_amal = 'dori_bekor' then
    update public.dori_tayinlov set faol = false, bekor_vaqt = now(), bekor_qilgan_id = (p_data->>'yuboruvchi_id')::uuid
     where id = (p_data->>'tayinlov_id')::uuid and registr_id = v_reg and faol
    returning id into v_id;
    if v_id is null then return jsonb_build_object('ok', false, 'sabab', 'topilmadi'); end if;
    update public.bot_xabar set holat = 'bekor' where tayinlov_id = v_id and holat = 'kutilmoqda';
    return jsonb_build_object('ok', true);
  end if;

  if p_amal = 'xabar_yubor' then
    if b.telegram_chat_id is null then return jsonb_build_object('ok', false, 'sabab', 'bog_lanmagan'); end if;
    insert into public.bot_xabar (registr_id, turi, matn, yaratgan_id, yaratgan_fio)
    values (v_reg, 'shifokor', btrim(p_data->>'matn'), (p_data->>'yuboruvchi_id')::uuid, p_data->>'yuboruvchi_fio')
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  if p_amal = 'savol_javob' then
    if b.telegram_chat_id is null then return jsonb_build_object('ok', false, 'sabab', 'bog_lanmagan'); end if;
    select * into s from public.bemor_savol
     where id = (p_data->>'savol_id')::uuid and registr_id = v_reg for update;
    if s.id is null then return jsonb_build_object('ok', false, 'sabab', 'topilmadi'); end if;
    if s.javob_vaqt is not null then return jsonb_build_object('ok', false, 'sabab', 'javob_berilgan'); end if;
    insert into public.bot_xabar (registr_id, turi, matn, yaratgan_id, yaratgan_fio)
    values (v_reg, 'shifokor',
            left('❓ Savolingiz: ' || left(s.matn, 200) || case when length(s.matn) > 200 then '…' else '' end
                 || E'\n\n' || btrim(p_data->>'matn'), 1000),
            (p_data->>'yuboruvchi_id')::uuid, p_data->>'yuboruvchi_fio')
    returning id into v_id;
    update public.bemor_savol set javob_xabar_id = v_id, javob_vaqt = now(),
           javob_bergan_id = (p_data->>'yuboruvchi_id')::uuid, javob_bergan_fio = p_data->>'yuboruvchi_fio'
     where id = s.id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  raise exception 'Noma''lum amal' using errcode = '22023';
end $$;
revoke all on function public.registr_nazorat(text, text, jsonb) from public;
grant execute on function public.registr_nazorat(text, text, jsonb) to anon, authenticated, service_role;

-- Bot: vaqti kelgan eslatmalarni yaratadi va yuborish uchun navbatdan oladi
create or replace function public.bot_navbat_ol(p_limit int default 20)
returns table (id uuid, turi text, matn text, chat_id bigint)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare bugun date := (now() at time zone 'Asia/Tashkent')::date;
begin
  insert into public.bot_xabar (registr_id, turi, matn, tayinlov_id, reja_vaqt)
  select t.registr_id, 'dori',
         '💊 Dori ichish vaqti (' || v || '): ' || t.dori_nomi || ' — ' || t.doza || coalesce(E'\n' || t.izoh, ''),
         t.id, r.reja
    from public.dori_tayinlov t
    join public.insult_bemorlar b on b.registr_id = t.registr_id and b.telegram_chat_id is not null
    cross join lateral unnest(t.vaqtlar) v
    cross join lateral (values (bugun - 1), (bugun)) d(kun)
    cross join lateral (select ((d.kun + v::time) at time zone 'Asia/Tashkent') as reja) r
   where t.faol
     and d.kun >= t.boshlanish and d.kun < t.boshlanish + t.kunlar
     and r.reja <= now() and r.reja > now() - interval '2 hours'
     and r.reja >= t.created_at
  on conflict (tayinlov_id, reja_vaqt) do nothing;

  return query
  update public.bot_xabar x set holat = 'yuborilmoqda', urinish = x.urinish + 1, olingan_vaqt = now()
    from public.insult_bemorlar b
   where b.registr_id = x.registr_id and b.telegram_chat_id is not null
     and x.id in (select y.id from public.bot_xabar y
                   where y.reja_vaqt <= now() and y.urinish < 3
                     and (y.holat = 'kutilmoqda'
                          or (y.holat = 'yuborilmoqda' and y.olingan_vaqt < now() - interval '5 minutes'))
                   order by y.reja_vaqt limit greatest(1, least(p_limit, 50))
                   for update skip locked)
  returning x.id, x.turi, x.matn, b.telegram_chat_id;
end $$;

create or replace function public.bot_xabar_natija(p_id uuid, p_ok boolean, p_xato text default null)
returns void language sql security definer set search_path = public as $$
  update public.bot_xabar
     set holat = case when p_ok then 'yuborildi' when urinish >= 3 then 'xato' else 'kutilmoqda' end,
         yuborilgan_vaqt = case when p_ok then now() end,
         xato_matn = case when p_ok then null else left(p_xato, 300) end
   where id = p_id and holat = 'yuborilmoqda'
$$;

create or replace function public.bot_dori_javob(p_xabar_id uuid, p_chat_id bigint, p_javob text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_javob not in ('ichdi', 'ichmadi') then return jsonb_build_object('ok', false, 'sabab', 'javob_notogri'); end if;
  update public.bot_xabar x set javob = p_javob, javob_vaqt = now()
    from public.insult_bemorlar b
   where x.id = p_xabar_id and x.turi = 'dori' and x.javob is null
     and b.registr_id = x.registr_id and b.telegram_chat_id = p_chat_id;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end $$;

revoke all on function public.bot_navbat_ol(int) from public, anon, authenticated;
revoke all on function public.bot_xabar_natija(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.bot_dori_javob(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.bot_navbat_ol(int), public.bot_xabar_natija(uuid, boolean, text),
  public.bot_dori_javob(uuid, bigint, text) to service_role;

-- Bot «Dorilar» tugmasi: shu Telegram chatiga bog'langan bemorning faol (tugamagan) dorilari
create or replace function public.bot_dorilarim(p_chat_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b public.insult_bemorlar; bugun date := (now() at time zone 'Asia/Tashkent')::date;
begin
  select * into b from public.insult_bemorlar where telegram_chat_id = p_chat_id;
  if b.id is null then return jsonb_build_object('bog_langan', false); end if;
  return jsonb_build_object('bog_langan', true, 'dorilar', coalesce((
    select jsonb_agg(jsonb_build_object('dori_nomi', t.dori_nomi, 'doza', t.doza, 'vaqtlar', t.vaqtlar, 'izoh', t.izoh,
             'oxirgi_kun', t.boshlanish + t.kunlar - 1, 'boshlanish', t.boshlanish) order by t.boshlanish, t.created_at)
      from public.dori_tayinlov t
     where t.registr_id = b.registr_id and t.faol and bugun < t.boshlanish + t.kunlar), '[]'::jsonb));
end $$;
revoke all on function public.bot_dorilarim(bigint) from public, anon, authenticated;
grant execute on function public.bot_dorilarim(bigint) to service_role;

-- ===== Shifokor Telegrami: bemor savoli xabarnomasi va Telegramdan javob =====
create table if not exists public.shifokor_telegram (
  profil_id uuid primary key,                      -- registrdagi profiles.id
  telegram_chat_id bigint not null unique,
  fio text,
  bog_langan timestamptz not null default now()
);
create table if not exists public.shifokor_kod (
  profil_id uuid primary key,
  kod_hash text not null unique,                   -- sha256(kod); kodning o'zi saqlanmaydi
  fio text,
  muddat timestamptz not null
);
alter table public.shifokor_telegram enable row level security;
alter table public.shifokor_kod enable row level security;
revoke all on public.shifokor_telegram, public.shifokor_kod from anon, authenticated;

alter table public.bemor_savol
  add column if not exists bildirish_holat text check (bildirish_holat in ('yuborilmoqda', 'yuborildi', 'xato')),
  add column if not exists bildirish_urinish int not null default 0,
  add column if not exists bildirish_olingan timestamptz,
  add column if not exists bildirish_chat bigint,
  add column if not exists bildirish_msg_id bigint;
create index if not exists bemor_savol_bildirish_idx on public.bemor_savol (bildirish_chat, bildirish_msg_id);

-- Savolga javob: bemorga shifokor xabari + savolni «javob berildi» qilish (registr va Telegram uchun umumiy)
create or replace function public._savol_javob_yoz(s public.bemor_savol, p_matn text, p_profil uuid, p_fio text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.bot_xabar (registr_id, turi, matn, yaratgan_id, yaratgan_fio)
  values (s.registr_id, 'shifokor',
          left('❓ Savolingiz: ' || left(s.matn, 200) || case when length(s.matn) > 200 then '…' else '' end
               || E'\n\n' || p_matn, 1000),
          p_profil, p_fio)
  returning id into v_id;
  update public.bemor_savol set javob_xabar_id = v_id, javob_vaqt = now(), javob_bergan_id = p_profil, javob_bergan_fio = p_fio
   where id = s.id;
  return v_id;
end $$;
revoke all on function public._savol_javob_yoz(public.bemor_savol, text, uuid, text) from public, anon, authenticated;

create or replace function public.registr_nazorat(p_kalit text, p_amal text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_reg uuid := nullif(p_data->>'registr_id', '')::uuid;
  b public.insult_bemorlar;
  s public.bemor_savol;
  v_id uuid;
  v_vaqtlar text[];
  v_profil uuid;
begin
  perform public._registr_kalit_tekshir(p_kalit);

  -- Shifokorning o'z Telegrami (bemor savollari xabarnomasi). yuboruvchi_id — registrdagi profil (JWT dan).
  if p_amal in ('shifokor_holat', 'shifokor_kod', 'shifokor_uz') then
    v_profil := nullif(p_data->>'yuboruvchi_id', '')::uuid;
    if v_profil is null then raise exception 'Profil yo''q' using errcode = '22023'; end if;
    if p_amal = 'shifokor_kod' then
      if coalesce(p_data->>'kod_hash', '') !~ '^[0-9a-f]{64}$' then raise exception 'Kod xesh noto''g''ri' using errcode = '22023'; end if;
      insert into public.shifokor_kod (profil_id, kod_hash, fio, muddat)
      values (v_profil, p_data->>'kod_hash', p_data->>'yuboruvchi_fio', (p_data->>'muddat')::timestamptz)
      on conflict (profil_id) do update set kod_hash = excluded.kod_hash, fio = excluded.fio, muddat = excluded.muddat;
      return jsonb_build_object('ok', true);
    end if;
    if p_amal = 'shifokor_uz' then
      delete from public.shifokor_telegram where profil_id = v_profil;
      delete from public.shifokor_kod where profil_id = v_profil;
      return jsonb_build_object('ok', true);
    end if;
    return coalesce((select jsonb_build_object('ulangan', true, 'vaqt', st.bog_langan)
                       from public.shifokor_telegram st where st.profil_id = v_profil),
                    jsonb_build_object('ulangan', false));
  end if;

  if p_amal = 'savollar_ochiq' then
    return jsonb_build_object('savollar', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'registr_id', q.registr_id, 'matn', q.matn, 'created_at', q.created_at)
                       order by q.created_at desc)
        from (select * from public.bemor_savol where javob_vaqt is null order by created_at desc limit 500) q), '[]'::jsonb));
  end if;

  select * into b from public.insult_bemorlar where registr_id = v_reg;

  if p_amal = 'holat' then
    if b.id is null then return jsonb_build_object('bemor_bor', false); end if;
    return jsonb_build_object(
      'bemor_bor', true,
      'bog_langan', b.telegram_chat_id is not null,
      'bog_langan_vaqt', b.telegram_bog_langan,
      'tayinlovlar', coalesce((select jsonb_agg(to_jsonb(t) - 'tayinlagan_id' - 'bekor_qilgan_id' order by t.faol desc, t.created_at desc)
                               from public.dori_tayinlov t where t.registr_id = v_reg), '[]'::jsonb),
      'xabarlar', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'turi', x.turi, 'matn', x.matn, 'reja_vaqt', x.reja_vaqt,
                               'holat', x.holat, 'yuborilgan_vaqt', x.yuborilgan_vaqt, 'javob', x.javob, 'javob_vaqt', x.javob_vaqt,
                               'yaratgan_fio', x.yaratgan_fio) order by x.reja_vaqt desc)
                            from (select * from public.bot_xabar where registr_id = v_reg and holat <> 'bekor'
                                  order by reja_vaqt desc limit 60) x), '[]'::jsonb),
      'savollar', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'matn', q.matn, 'created_at', q.created_at,
                               'javob_vaqt', q.javob_vaqt, 'javob_bergan_fio', q.javob_bergan_fio) order by q.created_at desc)
                            from (select * from public.bemor_savol where registr_id = v_reg order by created_at desc limit 60) q), '[]'::jsonb));
  end if;

  if b.id is null then raise exception 'Bemor bot bazasida yo''q' using errcode = 'P0002'; end if;

  if p_amal = 'dori_qosh' then
    select array_agg(distinct v order by v) into v_vaqtlar from jsonb_array_elements_text(p_data->'vaqtlar') v;
    insert into public.dori_tayinlov (registr_id, dori_nomi, doza, vaqtlar, boshlanish, kunlar, izoh, tayinlagan_id, tayinlagan_fio)
    values (v_reg, btrim(p_data->>'dori_nomi'), btrim(p_data->>'doza'), v_vaqtlar,
            coalesce((p_data->>'boshlanish')::date, (now() at time zone 'Asia/Tashkent')::date),
            (p_data->>'kunlar')::int, nullif(btrim(coalesce(p_data->>'izoh', '')), ''),
            (p_data->>'yuboruvchi_id')::uuid, p_data->>'yuboruvchi_fio')
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  if p_amal = 'dori_bekor' then
    update public.dori_tayinlov set faol = false, bekor_vaqt = now(), bekor_qilgan_id = (p_data->>'yuboruvchi_id')::uuid
     where id = (p_data->>'tayinlov_id')::uuid and registr_id = v_reg and faol
    returning id into v_id;
    if v_id is null then return jsonb_build_object('ok', false, 'sabab', 'topilmadi'); end if;
    update public.bot_xabar set holat = 'bekor' where tayinlov_id = v_id and holat = 'kutilmoqda';
    return jsonb_build_object('ok', true);
  end if;

  if p_amal = 'xabar_yubor' then
    if b.telegram_chat_id is null then return jsonb_build_object('ok', false, 'sabab', 'bog_lanmagan'); end if;
    insert into public.bot_xabar (registr_id, turi, matn, yaratgan_id, yaratgan_fio)
    values (v_reg, 'shifokor', btrim(p_data->>'matn'), (p_data->>'yuboruvchi_id')::uuid, p_data->>'yuboruvchi_fio')
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  if p_amal = 'savol_javob' then
    if b.telegram_chat_id is null then return jsonb_build_object('ok', false, 'sabab', 'bog_lanmagan'); end if;
    select * into s from public.bemor_savol
     where id = (p_data->>'savol_id')::uuid and registr_id = v_reg for update;
    if s.id is null then return jsonb_build_object('ok', false, 'sabab', 'topilmadi'); end if;
    if s.javob_vaqt is not null then return jsonb_build_object('ok', false, 'sabab', 'javob_berilgan'); end if;
    v_id := public._savol_javob_yoz(s, btrim(p_data->>'matn'), (p_data->>'yuboruvchi_id')::uuid, p_data->>'yuboruvchi_fio');
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  raise exception 'Noma''lum amal' using errcode = '22023';
end $$;
revoke all on function public.registr_nazorat(text, text, jsonb) from public;
grant execute on function public.registr_nazorat(text, text, jsonb) to anon, authenticated, service_role;

-- Bot: shifokor QR/kod orqali o'z Telegramini ulaydi (kod 15 daqiqa, bir marta)
create or replace function public.bot_shifokor_bogla(p_kod text, p_chat_id bigint)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare k public.shifokor_kod;
begin
  delete from public.shifokor_kod
   where kod_hash = encode(extensions.digest(upper(btrim(coalesce(p_kod, ''))), 'sha256'), 'hex') and muddat > now()
  returning * into k;
  if k.profil_id is null then return jsonb_build_object('ok', false, 'sabab', 'kod_notogri_yoki_muddati_otgan'); end if;
  delete from public.shifokor_telegram where telegram_chat_id = p_chat_id and profil_id <> k.profil_id;
  insert into public.shifokor_telegram (profil_id, telegram_chat_id, fio, bog_langan)
  values (k.profil_id, p_chat_id, k.fio, now())
  on conflict (profil_id) do update set telegram_chat_id = excluded.telegram_chat_id, fio = excluded.fio, bog_langan = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.bot_shifokor_bogla(text, bigint) from public, anon, authenticated;
grant execute on function public.bot_shifokor_bogla(text, bigint) to service_role;

-- Bot: javob kutayotgan yangi savollarni bemorni botga yuborgan shifokorning Telegramiga yuborish uchun oladi
create or replace function public.bot_shifokor_navbat(p_limit int default 20)
returns table (savol_id uuid, chat_id bigint, matn text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with c as (
    select s.id, st.telegram_chat_id as chat,
           '❓ Bemor savoli' || E'\n👤 ' || coalesce(b.fio, '—') || ' · KT ' || coalesce(b.kt_no, '—')
           || coalesce(E'\n🏥 ' || b.muassasa, '') || E'\n\n«' || s.matn || '»'
           || E'\n\n↩️ Javob berish uchun shu xabarga «Javob» (Reply) qiling.' as m
      from public.bemor_savol s
      join public.insult_bemorlar b on b.registr_id = s.registr_id
      join public.shifokor_telegram st on st.profil_id = b.yuboruvchi_id
     where s.javob_vaqt is null and s.created_at > now() - interval '24 hours'
       and (s.bildirish_holat is null
            or (s.bildirish_holat = 'yuborilmoqda' and s.bildirish_olingan < now() - interval '5 minutes' and s.bildirish_urinish < 3))
     order by s.created_at
     limit greatest(1, least(coalesce(p_limit, 20), 100))
     for update of s skip locked),
  u as (
    update public.bemor_savol s
       set bildirish_holat = 'yuborilmoqda', bildirish_olingan = now(), bildirish_urinish = s.bildirish_urinish + 1
      from c where s.id = c.id
    returning s.id, c.chat, c.m)
  select u.id, u.chat, u.m from u;
end $$;
revoke all on function public.bot_shifokor_navbat(int) from public, anon, authenticated;
grant execute on function public.bot_shifokor_navbat(int) to service_role;

-- Bot: xabarnoma natijasi (Telegram message_id — shifokor shu xabarga Reply qilganda savolni topish uchun)
create or replace function public.bot_shifokor_natija(p_savol_id uuid, p_chat_id bigint, p_msg_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.bemor_savol
     set bildirish_holat = case when p_msg_id is not null then 'yuborildi'
                                when bildirish_urinish >= 3 then 'xato' else 'yuborilmoqda' end,
         bildirish_chat = case when p_msg_id is not null then p_chat_id else bildirish_chat end,
         bildirish_msg_id = coalesce(p_msg_id, bildirish_msg_id)
   where id = p_savol_id and bildirish_holat = 'yuborilmoqda';
end $$;
revoke all on function public.bot_shifokor_natija(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.bot_shifokor_natija(uuid, bigint, bigint) to service_role;

-- Bot: shifokor Telegramda savol xabariga Reply qildi -> javob bemorga
create or replace function public.bot_shifokor_javob(p_chat_id bigint, p_reply_msg_id bigint, p_matn text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.bemor_savol; b public.insult_bemorlar; st public.shifokor_telegram; m text := btrim(coalesce(p_matn, ''));
begin
  select * into s from public.bemor_savol
   where bildirish_chat = p_chat_id and bildirish_msg_id = p_reply_msg_id for update;
  if s.id is null then return jsonb_build_object('ok', false, 'sabab', 'topilmadi'); end if;
  select * into st from public.shifokor_telegram where telegram_chat_id = p_chat_id;
  select * into b from public.insult_bemorlar where registr_id = s.registr_id;
  if st.profil_id is null or st.profil_id is distinct from b.yuboruvchi_id then
    return jsonb_build_object('ok', false, 'sabab', 'ruxsat_yoq');
  end if;
  if s.javob_vaqt is not null then return jsonb_build_object('ok', false, 'sabab', 'javob_berilgan'); end if;
  if length(m) < 1 then return jsonb_build_object('ok', false, 'sabab', 'bosh'); end if;
  if length(m) > 750 then return jsonb_build_object('ok', false, 'sabab', 'uzun'); end if;
  if b.telegram_chat_id is null then return jsonb_build_object('ok', false, 'sabab', 'bog_lanmagan'); end if;
  perform public._savol_javob_yoz(s, m, st.profil_id, st.fio);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.bot_shifokor_javob(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.bot_shifokor_javob(bigint, bigint, text) to service_role;

-- ===== Bot o'z @nomini yozib qo'yadi (registr QR havolasi uchun ma'lumot) =====
create table if not exists public.bot_info (
  id int primary key default 1 check (id = 1),
  username text not null,
  yangilangan timestamptz not null default now()
);
alter table public.bot_info enable row level security;
revoke all on public.bot_info from anon, authenticated;

create or replace function public.bot_nom_saqla(p_nom text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_nom is null or p_nom !~ '^[A-Za-z0-9_]{5,32}$' then raise exception 'noto''g''ri nom'; end if;
  insert into public.bot_info (id, username, yangilangan) values (1, p_nom, now())
  on conflict (id) do update set username = excluded.username, yangilangan = now();
end $$;
revoke all on function public.bot_nom_saqla(text) from public, anon, authenticated;
grant execute on function public.bot_nom_saqla(text) to service_role;
