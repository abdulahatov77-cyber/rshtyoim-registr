// @ts-nocheck
// Supabase Edge Function: insult-bot-kuzatuv
// Bot to'xtasa ogohlantirish. pg_cron har 5 daqiqada chaqiradi (anon kaliti bilan).
//  - Super adminlar ro'yxatini (profiles) oladi va bot loyihasidagi bot-kuzatuv funksiyasini maxfiy kalit
//    bilan chaqiradi. Tekshiruv, bir martalik holat va Telegram xabari o'sha yerda: bot tokeni bot
//    loyihasining maxfiy sozlamasida (INSULT_NAZORAT_BOT_TOKEN) turadi.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST kerak' });

  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: cfg } = await db.from('bot_ulanish').select('url, anon_key, kalit').eq('id', 1).maybeSingle();
  if (!cfg?.url || !cfg?.anon_key || !cfg?.kalit) return json(503, { error: 'bot bazasi sozlanmagan' });
  const { data: adminlar, error: pe } = await db.from('profiles').select('*').eq('role', 'super_admin');
  if (pe) { console.error('profiles', pe.message); return json(500, { error: 'profiles' }); }
  const idlar = (adminlar ?? []).filter((p: any) => p.real_role !== 'rahbar').map((p: any) => p.id);

  const r = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/functions/v1/bot-kuzatuv`, {
    method: 'POST',
    headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kalit: cfg.kalit, profil_idlar: idlar }),
  }).catch((e) => { console.error('bot-kuzatuv', String(e)); return null; });
  if (!r) return json(502, { error: 'bot loyihasi javob bermadi' });
  const matn = await r.text();
  if (!r.ok) console.error('bot-kuzatuv', r.status, matn);
  return new Response(matn, { status: r.status, headers: { 'Content-Type': 'application/json' } });
});
