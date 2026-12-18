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
