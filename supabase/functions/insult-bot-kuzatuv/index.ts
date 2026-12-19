// @ts-nocheck
// Supabase Edge Function: insult-bot-kuzatuv
// Bot to'xtasa ogohlantirish. pg_cron har 5 daqiqada chaqiradi (anon kaliti bilan).
//  - Bot bazasidagi registr_bot_kuzatuv(p_kalit, ...) bot oxirgi marta navbatni qachon olganini tekshiradi.
//  - 10 daqiqadan ko'p jim bo'lsa bir marta "to'xtadi", qaytganda bir marta "tiklandi" xabari yuboriladi.
//  - Xabar super admin(lar)ning INSULT NAZORAT botidagi shifokor chatiga, bot nomidan Telegram orqali
//    yuboriladi: bot dasturi to'xtagan bo'lsa ham ishlaydi.
//  - Maxfiy sozlama INSULT_NAZORAT_BOT_TOKEN. Yo'q yoki boshqa botniki bo'lsa hech narsa yuborilmaydi
//    va holat belgilanmaydi (token keyin qo'shilsa ham davom etayotgan uzilish haqida xabar boradi).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { xabarMatni } from './matn.mjs';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const TOKEN = Deno.env.get('INSULT_NAZORAT_BOT_TOKEN') ?? '';
const BOT_USERNAME = 'InsultNazoratUzBot';
const CHEGARA_DAQ = 10;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function tg(metod: string, body?: unknown) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${metod}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });
  return await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST kerak' });
  if (!TOKEN) {
    console.error('INSULT_NAZORAT_BOT_TOKEN sozlanmagan');
    return json(503, { error: 'token sozlanmagan' });
  }
  const me = await tg('getMe').catch(() => null);
  if (!me?.ok || me.result?.username !== BOT_USERNAME) {
    console.error('INSULT_NAZORAT_BOT_TOKEN ishlamayapti yoki boshqa botniki', me?.description ?? '');
    return json(503, { error: 'token noto\'g\'ri' });
  }

  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: cfg } = await db.from('bot_ulanish').select('url, anon_key, kalit').eq('id', 1).maybeSingle();
  if (!cfg?.url || !cfg?.anon_key || !cfg?.kalit) return json(503, { error: 'bot bazasi sozlanmagan' });
  const { data: adminlar, error: pe } = await db.from('profiles').select('*').eq('role', 'super_admin');
  if (pe) { console.error('profiles', pe.message); return json(500, { error: 'profiles' }); }
  const idlar = (adminlar ?? []).filter((p: any) => p.real_role !== 'rahbar').map((p: any) => p.id);

  const r = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/registr_bot_kuzatuv`, {
    method: 'POST',
    headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_kalit: cfg.kalit, p_profil_idlar: idlar, p_chegara_daq: CHEGARA_DAQ }),
  });
  if (!r.ok) { console.error('registr_bot_kuzatuv', r.status, await r.text()); return json(502, { error: 'bot bazasi' }); }
  const j = await r.json();

  const matn = xabarMatni(j);
  let yuborildi = 0;
  if (matn) {
    for (const chat of j.chatlar ?? []) {
      const s = await tg('sendMessage', { chat_id: chat, text: matn }).catch((e) => ({ ok: false, description: String(e) }));
      if (s.ok) yuborildi++; else console.error('sendMessage', s.description);
    }
    if (!yuborildi) console.error(`"${j.holat}" xabari hech kimga yetmadi (chatlar: ${(j.chatlar ?? []).length})`);
  }
  return json(200, { holat: j.holat, yuborildi });
});
