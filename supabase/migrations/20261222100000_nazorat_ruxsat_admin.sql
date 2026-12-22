-- «Nazorat yubora oladi» galochkasi endi viloyat adminlariga ham majburiy (avval faqat shifokorlardan so'ralardi).
-- Saytdan dori tayinlash va xabar yozish uchun ham shifokorda galochka bo'lishi kerak.
-- Super admin har doim ruxsatli. Yuborilgan bemorlar va mavjud galochkalar o'zgarmaydi.

create or replace function public.insult_nazorat_ruxsatim()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role = 'super_admin' then return true; end if;
  if v_role in ('admin', 'user') then
    return exists (select 1 from public.insult_nazorat_shifokor s where s.profil_id = auth.uid());
  end if;
  return false;
end $$;

create or replace function public.insult_nazorat_ruxsat_saqla(p_profil uuid, p_ruxsat boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public._insult_nazorat_super_admin() then
    raise exception 'Ruxsat yo''q: faqat super administrator' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_profil and p.role in ('user', 'admin')) then
    raise exception 'Bu ruxsat faqat shifokor yoki viloyat adminiga beriladi' using errcode = '22023';
  end if;
  if coalesce(p_ruxsat, false) then
    insert into public.insult_nazorat_shifokor (profil_id, bergan_id) values (p_profil, auth.uid())
    on conflict (profil_id) do nothing;
  else
    delete from public.insult_nazorat_shifokor where profil_id = p_profil;
  end if;
  return coalesce(p_ruxsat, false);
end $$;

create or replace function public.insult_bot_ruxsat(p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_vil text; v_mua text; r record;
begin
  select p.role, p.viloyat, p.muassasa into v_role, v_vil, v_mua from public.profiles p where p.id = auth.uid();
  if v_role is null then return false; end if;
  select x.viloyat, x.muassasa into r from public.insult_qabul x where x.id = p_id;
  if not found then return false; end if;
  if v_role = 'super_admin' then return true; end if;
  if not exists (select 1 from public.insult_nazorat_shifokor s where s.profil_id = auth.uid()) then return false; end if;
  if v_role = 'admin' then
    return coalesce(v_vil is not null and r.viloyat = v_vil, false);
  end if;
  if v_role = 'user' then
    return coalesce(v_mua is not null and btrim(v_mua) <> ''
       and lower(btrim(coalesce(r.muassasa, ''))) = lower(btrim(v_mua))
       and (v_vil is null or r.viloyat = v_vil), false);
  end if;
  return false;
end $$;

create or replace function public.insult_nazorat_yozish_ruxsat(p_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text; v_vil text; v_mua text; r record;
begin
  select p.role, p.viloyat, p.muassasa into v_role, v_vil, v_mua from public.profiles p where p.id = auth.uid();
  if v_role is null then return false; end if;
  select x.viloyat, x.muassasa into r from public.insult_qabul x where x.id = p_id;
  if not found then return false; end if;
  if v_role = 'super_admin' then return true; end if;
  if v_role = 'user' then
    return coalesce(v_mua is not null and btrim(v_mua) <> ''
       and lower(btrim(coalesce(r.muassasa, ''))) = lower(btrim(v_mua))
       and (v_vil is null or r.viloyat = v_vil)
       and exists (select 1 from public.insult_nazorat_shifokor s where s.profil_id = auth.uid()), false);
  end if;
  return false;
end $$;
