-- «Nazorat yubora oladi» galochkasi: INSULT NAZORAT botiga bemor yuborish faqat super admin
-- ruxsat bergan shifokorlarga (role = 'user'). Super admin va viloyat admini avvalgidek.
-- Ruxsatni faqat super admin (rahbar ko'rinishida emas) Admin panel → Foydalanuvchilar ro'yxatidan beradi.

create table if not exists public.insult_nazorat_shifokor (
  profil_id  uuid primary key references public.profiles(id) on delete cascade,
  bergan_id  uuid,
  created_at timestamptz not null default now()
);
alter table public.insult_nazorat_shifokor enable row level security;
revoke all on public.insult_nazorat_shifokor from anon, authenticated;

-- Hozir botga bemor yuborgan shifokorlar ruxsatsiz qolmasin
insert into public.insult_nazorat_shifokor (profil_id)
select distinct y.yuboruvchi_id from public.insult_bot_yuborish y
  join public.profiles p on p.id = y.yuboruvchi_id and p.role = 'user'
on conflict (profil_id) do nothing;

-- Chaqiruvchi super admin (rahbar ko'rinishida emas)mi
create or replace function public._insult_nazorat_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'super_admin'
                    and coalesce(to_jsonb(p) ->> 'real_role', '') <> 'rahbar');
$$;

-- Joriy foydalanuvchi bemorni botga yubora oladimi (tugmani ko'rsatish uchun; bemorga bog'liq emas)
create or replace function public.insult_nazorat_ruxsatim()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role in ('super_admin', 'admin') then return true; end if;
  if v_role = 'user' then
    return exists (select 1 from public.insult_nazorat_shifokor s where s.profil_id = auth.uid());
  end if;
  return false;
end $$;

-- Admin panel: ruxsat berilgan shifokorlar ro'yxati (faqat super admin)
create or replace function public.insult_nazorat_shifokorlar()
returns setof uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not public._insult_nazorat_super_admin() then
    raise exception 'Ruxsat yo''q: faqat super administrator' using errcode = '42501';
  end if;
  return query select s.profil_id from public.insult_nazorat_shifokor s;
end $$;

-- Admin panel: galochka (faqat super admin, faqat shifokorlarga)
create or replace function public.insult_nazorat_ruxsat_saqla(p_profil uuid, p_ruxsat boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public._insult_nazorat_super_admin() then
    raise exception 'Ruxsat yo''q: faqat super administrator' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_profil and p.role = 'user') then
    raise exception 'Bu ruxsat faqat shifokorga beriladi' using errcode = '22023';
  end if;
  if coalesce(p_ruxsat, false) then
    insert into public.insult_nazorat_shifokor (profil_id, bergan_id) values (p_profil, auth.uid())
    on conflict (profil_id) do nothing;
  else
    delete from public.insult_nazorat_shifokor where profil_id = p_profil;
  end if;
  return coalesce(p_ruxsat, false);
end $$;

-- Botga yuborish ruxsati: shifokor uchun galochka ham kerak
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
       and (v_vil is null or r.viloyat = v_vil)
       and exists (select 1 from public.insult_nazorat_shifokor s where s.profil_id = auth.uid());
  end if;
  return false;
end $$;

revoke all on function public._insult_nazorat_super_admin() from public, anon;
revoke all on function public.insult_nazorat_ruxsatim() from public, anon;
revoke all on function public.insult_nazorat_shifokorlar() from public, anon;
revoke all on function public.insult_nazorat_ruxsat_saqla(uuid, boolean) from public, anon;
grant execute on function public._insult_nazorat_super_admin() to authenticated;
grant execute on function public.insult_nazorat_ruxsatim() to authenticated;
grant execute on function public.insult_nazorat_shifokorlar() to authenticated;
grant execute on function public.insult_nazorat_ruxsat_saqla(uuid, boolean) to authenticated;
