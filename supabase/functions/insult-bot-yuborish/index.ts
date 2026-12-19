// @ts-nocheck
// Supabase Edge Function: insult-bot-yuborish
// Registrdagi insult bemorini INSULT NAZORAT bot bazasiga xavfsiz yuboradi.
//  - JWT majburiy; ruxsat registr bazasidagi insult_bot_ruxsat() orqali tekshiriladi
//  - ma'lumot serverda, bemor id bo'yicha o'qiladi (brauzer yuborgan ma'lumotga ishonilmaydi)
//  - takroriy yuborish: insult_bot_yuborish.qabul_id (PK) + bot bazasida registr_id UNIQUE
//  - bot bazasiga ulanish sozlamasi registr bazasidagi yopiq bot_ulanish jadvalida (faqat service_role o'qiydi);
//    bot bazasiga yozish maxfiy kalit bilan himoyalangan qabul_registrdan() funksiyasi orqali (service_role kaliti kerak emas)
//  - shifokor botda bemorni «nazoratdan chiqargan» bo'lsa, bemor qayta yuborilishi mumkin (bot bazasi yozuvni yangilaydi)
//  - amal 'yangi_kod': yuborilgan bemorga yangi bog'lash kodi (eski kod bekor; telefon almashganda ham ishlaydi)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BOT_USERNAME = 'InsultNazoratUzBot';
const KOD_MUDDATI_KUN = 3;
const JARAYON_MUDDATI_MS = 2 * 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function yangiKod(): string {
  const alfavit = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 belgi, O/0/I/1 yo'q
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => alfavit[x & 31]).join('');
}
async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}
// Bot bazasida bemor nazoratdan chiqarilganmi (registr_nazorat 'holat': bemor_bor=false + nazorat_tugadi)
async function botdaChiqarilgan(cfg: any, id: string): Promise<boolean> {
  try {
    const r = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/registr_nazorat`, {
      method: 'POST',
      headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kalit: cfg.kalit, p_amal: 'holat', p_data: { registr_id: id } }),
    });
    if (!r.ok) return false;
    const h = await r.json();
    return h?.bemor_bor === false && !!h?.nazorat_tugadi;
  } catch (_e) {
    return false;
  }
}

// Yuborilgan bemorga yangi bog'lash kodi (registr_yangi_kod, bot bazasi)
async function yangiKodBer(db: any, cfg: any, id: string) {
  const { data: mavjud } = await db.from('insult_bot_yuborish').select('status').eq('qabul_id', id).maybeSingle();
  if (!mavjud || mavjud.status !== 'yuborilgan') return json(409, { code: 'not_sent', error: 'Bemor hali botga yuborilmagan' });
  const kod = yangiKod();
  const muddat = new Date(Date.now() + KOD_MUDDATI_KUN * 86400000).toISOString();
  let resp: Response;
  try {
    resp = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/registr_yangi_kod`, {
      method: 'POST',
      headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kalit: cfg.kalit, p_registr_id: id, p_kod_hash: await sha256(kod), p_muddat: muddat }),
    });
  } catch (_e) {
    return json(502, { error: 'Bot bazasiga ulanib bo\'lmadi (internet yoki server xatosi). Qayta urinib ko\'ring.' });
  }
  if (!resp.ok) {
    console.error('Bot bazasi xatosi yangi_kod', resp.status, (await resp.text()).slice(0, 200));
    return json(502, { error: `Bot bazasi xatosi (${resp.status})` });
  }
  const natija = await resp.json();
  if (natija?.ok) {
    return json(200, { ok: true, kod, muddat, bog_langan: natija.bog_langan === true, havola: `https://t.me/${BOT_USERNAME}?start=${kod}` });
  }
  if (natija?.sabab === 'tugagan') return json(409, { code: 'removed', error: 'Bemor nazoratdan chiqarilgan. Uni botga qayta yuboring.' });
  return json(404, { code: 'not_sent', error: 'Bemor bot bazasida topilmadi' });
}

const son = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n; };

function botPayload(p: any, yuboruvchi: string, kodHash: string, muddat: string) {
  const klinik: Record<string, unknown> = {};
  for (const k of ['aha_bali', 'qon_bosimi', 'xavf_omil', 'xavf_omillari', 'puls', 'vazn', 'boy', 'simptom_vaqt',
    'birlamchi_yoki_takroriy', 'murojaat_yoli', 'tez_yordam_kelgan_vaqt', 'yutish_testi', 'aspects_ball',
    'mskt_angiografiya', 'okklyuziya_segmenti', 'tasvir_turi', 'dinamika_muolaja_turi', 'reperfuziya_rad_sababi',
    'otkazilgan_muassasa', 'yashash_viloyat', 'yashash_tuman', 'fuqarolik']) {
    if (p[k] !== null && p[k] !== undefined && p[k] !== '') klinik[k] = p[k];
  }
  return {
    registr_id: p.id,
    kt_no: p.kt_no ?? null,
    fio: p.fio ?? p.bemor_fio ?? null,
    tugilgan_sana: p.tugilgan_sana ?? null,
    tugilgan_yil: p.tugilgan_yil ?? null,
    jins: p.jins ?? null,
    viloyat: p.viloyat ?? null,
    muassasa: p.muassasa ?? null,
    qabul_vaqt: p.qabul_vaqt ?? null,
    insult_turi: p.insult_turi ?? null,
    status: p.status ?? null,
    muolaja_turi: p.muolaja_turi ?? null,
    nihss_qabul: son(p.nihss_qabul),
    gcs_qabul: son(p.gcs_qabul) ?? son(p.gcs_bali) ?? son(p.gcs_ball),
    mskt: p.mskt ?? null,
    kt_vaqti: p.kt_vaqti ?? null,
    trombolizis_vaqti: p.trombolizis_vaqti ?? null,
    trombektomiya_vaqti: p.trombektomiya_vaqti ?? null,
    klinik,
    yuboruvchi_id: yuboruvchi,
    bog_lash_kodi_hash: kodHash,
    bog_lash_muddati: muddat,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Faqat POST' });

  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'Kirish talab qilinadi' });

  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: 'Noto\'g\'ri so\'rov' }); }
  const id = String(body?.id || '');
  if (!UUID_RE.test(id)) return json(400, { error: 'Bemor identifikatori noto\'g\'ri' });

  // 1) Foydalanuvchi va ruxsat (foydalanuvchi huquqi bilan)
  const userDb = createClient(SUPABASE_URL, SUPABASE_ANON, { global: { headers: { Authorization: auth } } });
  const { data: u, error: uErr } = await userDb.auth.getUser();
  if (uErr || !u?.user) return json(401, { error: 'Sessiya muddati tugagan, qayta kiring' });
  const { data: ruxsat, error: rErr } = await userDb.rpc('insult_bot_ruxsat', { p_id: id });
  if (rErr) return json(500, { error: 'Ruxsatni tekshirib bo\'lmadi' });
  if (!ruxsat) return json(403, { error: 'Bu bemorni botga yuborishga ruxsatingiz yo\'q' });

  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: cfg } = await db.from('bot_ulanish').select('url, anon_key, kalit').eq('id', 1).maybeSingle();
  if (!cfg?.url || !cfg?.anon_key || !cfg?.kalit) return json(503, { error: 'Bot bazasi hali sozlanmagan (administratorga murojaat qiling)' });
  if (body?.amal === 'yangi_kod') return await yangiKodBer(db, cfg, id);

  // 2) Yuborishni "band qilish": bir vaqtda ikki marta bosilsa ham faqat bittasi o'tadi
  const hozir = new Date().toISOString();
  const ins = await db.from('insult_bot_yuborish')
    .insert({ qabul_id: id, status: 'jarayonda', yuboruvchi_id: u.user.id, urinishlar: 1, updated_at: hozir });
  if (ins.error) {
    if (ins.error.code !== '23505') return json(500, { error: 'Holatni saqlab bo\'lmadi' });
    const { data: mavjud } = await db.from('insult_bot_yuborish').select('*').eq('qabul_id', id).single();
    if (!mavjud) return json(500, { error: 'Holatni o\'qib bo\'lmadi' });
    if (mavjud.status === 'yuborilgan' && !(await botdaChiqarilgan(cfg, id))) {
      return json(409, { code: 'already_sent', error: 'Bu bemor avval yuborilgan', yuborilgan_vaqt: mavjud.yuborilgan_vaqt });
    }
    const yangi = Date.now() - new Date(mavjud.updated_at).getTime() < JARAYON_MUDDATI_MS;
    if (mavjud.status === 'jarayonda' && yangi) return json(409, { code: 'busy', error: 'Yuborish davom etmoqda, biroz kuting' });
    const { data: olindi } = await db.from('insult_bot_yuborish')
      .update({ status: 'jarayonda', yuboruvchi_id: u.user.id, xato_matn: null, urinishlar: (mavjud.urinishlar || 0) + 1, updated_at: hozir })
      .eq('qabul_id', id).eq('status', mavjud.status).eq('updated_at', mavjud.updated_at).select('qabul_id');
    if (!olindi || olindi.length === 0) return json(409, { code: 'busy', error: 'Yuborish davom etmoqda, biroz kuting' });
  }

  const xato = async (matn: string, status = 502) => {
    await db.from('insult_bot_yuborish').update({ status: 'xato', xato_matn: matn.slice(0, 300), updated_at: new Date().toISOString() }).eq('qabul_id', id);
    return json(status, { code: 'send_failed', error: matn });
  };

  // 3) Bemor ma'lumoti serverda o'qiladi
  const { data: p, error: pErr } = await db.from('insult_qabul').select('*').eq('id', id).single();
  if (pErr || !p) return await xato('Bemor yozuvi topilmadi', 404);

  // 4) Botga yuborish (kod faqat shu javobda ko'rsatiladi, bazada faqat hash)
  const kod = yangiKod();
  const muddat = new Date(Date.now() + KOD_MUDDATI_KUN * 86400000).toISOString();
  let resp: Response;
  try {
    resp = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/qabul_registrdan`, {
      method: 'POST',
      headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kalit: cfg.kalit, p_data: botPayload(p, u.user.id, await sha256(kod), muddat) }),
    });
  } catch (_e) {
    return await xato('Bot bazasiga ulanib bo\'lmadi (internet yoki server xatosi). Qayta urinib ko\'ring.');
  }
  if (!resp.ok) {
    const t = (await resp.text()).slice(0, 200);
    console.error('Bot bazasi xatosi', resp.status, t);
    return await xato(`Bot bazasi xatosi (${resp.status})`);
  }
  const natija = await resp.json();
  const vaqt = new Date().toISOString();
  await db.from('insult_bot_yuborish').update({ status: 'yuborilgan', yuborilgan_vaqt: vaqt, xato_matn: null, updated_at: vaqt }).eq('qabul_id', id);

  if (!natija?.created) {
    // bot bazasida allaqachon bor edi (registr holati yo'qolgan bo'lsa ham takror yaratilmaydi)
    return json(409, { code: 'already_sent', error: 'Bu bemor avval yuborilgan', yuborilgan_vaqt: vaqt });
  }
  return json(200, { ok: true, yuborilgan_vaqt: vaqt, kod, muddat, havola: `https://t.me/${BOT_USERNAME}?start=${kod}` });
});
