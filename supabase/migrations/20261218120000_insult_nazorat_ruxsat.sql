-- Bemor nazorati (dori tayinlash, bemorga xabar) — yozish ruxsati.
-- Faqat "Shifokor" (bazada role='user') o'z muassasasi bemoriga va super_admin. Admin/rahbar faqat ko'radi
-- (ko'rish ruxsati insult_qabul RLS orqali tekshiriladi).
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
    return v_mua is not null and btrim(v_mua) <> ''
       and lower(btrim(coalesce(r.muassasa, ''))) = lower(btrim(v_mua))
       and (v_vil is null or r.viloyat = v_vil);
  end if;
  return false;
end $$;
revoke all on function public.insult_nazorat_yozish_ruxsat(uuid) from public, anon;
grant execute on function public.insult_nazorat_yozish_ruxsat(uuid) to authenticated, service_role;
