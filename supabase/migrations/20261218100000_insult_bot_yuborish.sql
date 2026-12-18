-- Insult bemorini INSULT NAZORAT botiga yuborish: holat jadvali va ruxsat tekshiruvi.
-- Yozishni faqat Edge Function (service_role) bajaradi; brauzer jadvalga to'g'ridan-to'g'ri kirmaydi.
create table if not exists public.insult_bot_yuborish (
  qabul_id uuid primary key references public.insult_qabul(id) on delete cascade,
  status text not null check (status in ('jarayonda', 'yuborilgan', 'xato')),
  yuborilgan_vaqt timestamptz,
  yuboruvchi_id uuid,
  xato_matn text,
  urinishlar integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.insult_bot_yuborish enable row level security;
revoke all on public.insult_bot_yuborish from anon, authenticated;

-- Chaqiruvchi shu insult yozuvini botga yubora oladimi?
-- super_admin: hammasi; admin: o'z viloyati; user (shifokor): o'z muassasasi. rahbar/pending: yo'q.
create or replace function public.insult_bot_ruxsat(p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_vil text; v_mua text; r record;
begin
  select p.role, p.viloyat, p.muassasa into v_role, v_vil, v_mua from public.profiles p where p.id = auth.uid();
  if v_role is null then return false; end if;
  select x.viloyat, x.muassasa into r from public.insult_qabul x where x.id = p_id;
  if not found then return false; end if;
  if v_role = 'super_admin' then return true; end if;
  if v_role = 'admin' then
    return v_vil is not null and r.viloyat = v_vil;
  end if;
  if v_role = 'user' then
    return v_mua is not null and btrim(v_mua) <> ''
       and lower(btrim(coalesce(r.muassasa, ''))) = lower(btrim(v_mua))
       and (v_vil is null or r.viloyat = v_vil);
  end if;
  return false;
end $$;

-- Karta uchun: yuborilganlik holati (faqat ruxsati bor foydalanuvchiga)
create or replace function public.get_insult_bot_holat(p_id uuid)
returns table(status text, yuborilgan_vaqt timestamptz, xato_matn text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.insult_bot_ruxsat(p_id) then
    raise exception 'Ruxsat yo''q' using errcode = '42501';
  end if;
  return query select b.status, b.yuborilgan_vaqt, b.xato_matn from public.insult_bot_yuborish b where b.qabul_id = p_id;
end $$;

revoke all on function public.insult_bot_ruxsat(uuid) from public, anon;
revoke all on function public.get_insult_bot_holat(uuid) from public, anon;
grant execute on function public.insult_bot_ruxsat(uuid) to authenticated, service_role;
grant execute on function public.get_insult_bot_holat(uuid) to authenticated;
