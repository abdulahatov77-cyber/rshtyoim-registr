-- Registr -> INSULT NAZORAT bot bazasi ulanish sozlamasi (faqat service_role o'qiydi).
-- url / anon_key / kalit qiymatlari bu faylda YO'Q: ular bazaning o'zida to'ldiriladi.
-- kalit bazaning o'zida tasodifiy yaratiladi; uning sha256 hashi bot bazasidagi registr_kalit jadvaliga yoziladi.
create table if not exists public.bot_ulanish (
  id int primary key default 1 check (id = 1),
  url text,
  anon_key text,
  kalit text,
  updated_at timestamptz not null default now()
);
alter table public.bot_ulanish enable row level security;
revoke all on public.bot_ulanish from anon, authenticated;
insert into public.bot_ulanish (id, kalit) values (1, encode(gen_random_bytes(32), 'hex'))
on conflict (id) do nothing;
-- Keyin (qo'lda, bir marta): update public.bot_ulanish set url='<bot Supabase URL>', anon_key='<bot anon key>' where id=1;
