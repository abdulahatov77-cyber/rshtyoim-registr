// @ts-nocheck
// Supabase Edge Function: insult-bot-nazorat
// Bemor kartasidagi «Nazorat» tabi: dori tayinlash, bekor qilish, bemorga xabar, bemor savoliga javob, holat/javoblarni o'qish.
// Admin panel «Insult nazorat» tabi: amal 'hisobot' — faqat super admin, shifokorlar bo'yicha nazoratdagi bemorlar.
// «Javob kutayotgan savollar» sahifasi: amal 'savollar' — faqat foydalanuvchi RLS orqali ko'ra oladigan bemorlarning savollari.
// Bemor kartasi «Botdan uzish»: amal 'botdan_uzish' — bemorni botdagi kuzatuvdan chiqaradi (bot bazasidagi
//   registr_nazorat_tugat). Ma'lumot o'chmaydi; dorilar to'xtaydi, navbatdagi xabarlar bekor bo'ladi; qayta yuborish mumkin.
// Sozlamalar: amallar 'tg_holat' / 'tg_kod' / 'tg_uz' — shifokorning o'z Telegramini botga ulash (bemor savoli xabarnomasi).
//  - JWT majburiy. Ko'rish: foydalanuvchi insult_qabul yozuvini RLS orqali ko'ra olsa (shifokor, admin, rahbar, super admin).
//  - Yozish: insult_nazorat_yozish_ruxsat() — faqat Shifokor (o'z muassasasi) va super admin.
//  - Bot bazasiga ulanish: yopiq bot_ulanish jadvali + registr_nazorat(p_kalit, ...) (service_role kaliti kerak emas).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VAQT_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const SANA_RE = /^\d{4}-\d{2}-\d{2}$/;
const YOZISH = new Set(['dori_qosh', 'dori_bekor', 'xabar_yubor', 'savol_javob', 'botdan_uzish']);
// «Botdan uzish»da Telegrami ulangan bemorga yakunlovchi xabar yuborilsinmi
const UZISH_XABAR = false;
const JAVOB_MAX = 750;
const SHIFOKOR_AMAL = new Set(['tg_holat', 'tg_kod', 'tg_uz']);
const BOT_USERNAME = 'InsultNazoratUzBot';
const TG_KOD_MUDDATI_MS = 15 * 60 * 1000;

// Shifokor kodi 10 belgi (bemor kodi 8 belgi) — bot ularni uzunligidan ajratadi
function shifokorKod(): string {
  const alfavit = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 belgi, O/0/I/1 yo'q
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => alfavit[x & 31]).join('');
}
async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

const matn = (v: unknown, max: number) => (typeof v === 'string' ? v.trim() : '').slice(0, max + 1);

// Brauzerdan kelgan ma'lumotni tekshiradi; xato bo'lsa matn qaytaradi
function tekshir(amal: string, b: any): string | null {
  if (amal === 'dori_qosh') {
    const nom = matn(b.dori_nomi, 120), doza = matn(b.doza, 60);
    if (!nom || nom.length > 120) return 'Dori nomini kiriting (120 belgigacha)';
    if (!doza || doza.length > 60) return 'Dozani kiriting (60 belgigacha)';
    if (!Array.isArray(b.vaqtlar) || b.vaqtlar.length < 1 || b.vaqtlar.length > 6 || !b.vaqtlar.every((v: unknown) => typeof v === 'string' && VAQT_RE.test(v)))
      return 'Ichish vaqtini SS:DD ko\'rinishida kiriting (1–6 ta)';
    const k = Number(b.kunlar);
    if (!Number.isInteger(k) || k < 1 || k > 365) return 'Necha kun: 1 dan 365 gacha';
    if (b.boshlanish != null && b.boshlanish !== '' && !(typeof b.boshlanish === 'string' && SANA_RE.test(b.boshlanish))) return 'Boshlanish sanasi noto\'g\'ri';
    if (b.izoh != null && matn(b.izoh, 300).length > 300) return 'Izoh 300 belgigacha';
  }
  if (amal === 'dori_bekor' && !UUID_RE.test(String(b.tayinlov_id || ''))) return 'Tayinlov identifikatori noto\'g\'ri';
  if (amal === 'xabar_yubor') {
    const m = matn(b.matn, 1000);
    if (!m || m.length > 1000) return 'Xabar matnini kiriting (1000 belgigacha)';
  }
  if (amal === 'savol_javob') {
    if (!UUID_RE.test(String(b.savol_id || ''))) return 'Savol identifikatori noto\'g\'ri';
    const m = matn(b.matn, JAVOB_MAX);
    if (!m || m.length > JAVOB_MAX) return `Javob matnini kiriting (${JAVOB_MAX} belgigacha)`;
  }
  return null;
}

const serviceDb = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

async function botSozlama(db: any) {
  const { data: cfg } = await db.from('bot_ulanish').select('url, anon_key, kalit').eq('id', 1).maybeSingle();
  return cfg?.url && cfg?.anon_key && cfg?.kalit ? cfg : null;
}

function botRpc(cfg: any, amal: string, p_data: unknown) {
  return fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/registr_nazorat`, {
    method: 'POST',
    headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_kalit: cfg.kalit, p_amal: amal, p_data }),
  });
}

// Shifokorning o'z Telegrami: holat / yangi QR kod / uzish. Profil faqat JWT dan olinadi.
async function shifokorTelegram(amal: string, userId: string) {
  const db = serviceDb();
  const { data: pr } = await db.from('profiles').select('role, full_name').eq('id', userId).maybeSingle();
  if (!pr || !pr.role || pr.role === 'pending') return json(403, { error: 'Akkauntingiz hali tasdiqlanmagan' });
  const cfg = await botSozlama(db);
  if (!cfg) return json(503, { error: 'Bot bazasi hali sozlanmagan (administratorga murojaat qiling)' });
  const p_data: Record<string, unknown> = { yuboruvchi_id: userId, yuboruvchi_fio: pr.full_name || null };
  let kod = '', muddat = '';
  if (amal === 'tg_kod') {
    kod = shifokorKod();
    muddat = new Date(Date.now() + TG_KOD_MUDDATI_MS).toISOString();
    Object.assign(p_data, { kod_hash: await sha256(kod), muddat });
  }
  const botAmal = amal === 'tg_kod' ? 'shifokor_kod' : amal === 'tg_uz' ? 'shifokor_uz' : 'shifokor_holat';
  let resp: Response;
  try { resp = await botRpc(cfg, botAmal, p_data); } catch (_e) {
    return json(502, { error: 'Bot bazasiga ulanib bo\'lmadi. Qayta urinib ko\'ring.' });
  }
  if (!resp.ok) {
    console.error('Bot bazasi xatosi', botAmal, resp.status, (await resp.text()).slice(0, 300));
    return json(502, { error: `Bot bazasi xatosi (${resp.status})` });
  }
  const natija = await resp.json();
  if (amal === 'tg_kod') return json(200, { ok: true, kod, muddat, havola: `https://t.me/${BOT_USERNAME}?start=${kod}` });
  return json(200, natija);
}

// Javob kutayotgan savollar: bot bazasidagi ochiq savollar → foydalanuvchi RLS orqali ko'ra oladigan bemorlargagina
async function savollarRoyxati(userDb: any) {
  const cfg = await botSozlama(serviceDb());
  if (!cfg) return json(503, { error: 'Bot bazasi hali sozlanmagan (administratorga murojaat qiling)' });
  let resp: Response;
  try { resp = await botRpc(cfg, 'savollar_ochiq', {}); } catch (_e) {
    return json(502, { error: 'Bot bazasiga ulanib bo\'lmadi. Qayta urinib ko\'ring.' });
  }
  if (!resp.ok) {
    console.error('Bot bazasi xatosi savollar', resp.status, (await resp.text()).slice(0, 300));
    return json(502, { error: `Bot bazasi xatosi (${resp.status})` });
  }
  const ochiq: any[] = ((await resp.json())?.savollar || []).filter((q: any) => UUID_RE.test(String(q?.registr_id || '')));
  const ids = [...new Set(ochiq.map((q) => q.registr_id))];
  const bemorlar = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await userDb.from('insult_qabul').select('id, kt_no, fio, muassasa').in('id', ids.slice(i, i + 100));
    if (error) return json(500, { error: 'Bemorlarni o\'qib bo\'lmadi' });
    for (const b of data || []) bemorlar.set(b.id, b);
  }
  const savollar = ochiq.filter((q) => bemorlar.has(q.registr_id)).map((q) => {
    const b = bemorlar.get(q.registr_id);
    return { id: q.id, matn: q.matn, created_at: q.created_at, bemor_id: b.id, kt_no: b.kt_no, fio: b.fio, muassasa: b.muassasa };
  });
  return json(200, { savollar, soni: savollar.length });
}

// Super admin: qaysi shifokor nechta bemorni nazoratga olgan (bot bazasidan) + shifokor ismi va ruxsati (registrdan)
async function nazoratHisobot(userDb: any) {
  const { data: sa, error: saErr } = await userDb.rpc('_insult_nazorat_super_admin');
  if (saErr) return json(500, { error: 'Ruxsatni tekshirib bo\'lmadi' });
  if (sa !== true) return json(403, { error: 'Bu hisobot faqat super administrator uchun' });
  const db = serviceDb();
  const cfg = await botSozlama(db);
  if (!cfg) return json(503, { error: 'Bot bazasi hali sozlanmagan (administratorga murojaat qiling)' });
  let resp: Response;
  try {
    resp = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/registr_nazorat_hisobot`, {
      method: 'POST',
      headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kalit: cfg.kalit }),
    });
  } catch (_e) {
    return json(502, { error: 'Bot bazasiga ulanib bo\'lmadi. Qayta urinib ko\'ring.' });
  }
  if (!resp.ok) {
    console.error('Bot bazasi xatosi hisobot', resp.status, (await resp.text()).slice(0, 300));
    return json(502, { error: `Bot bazasi xatosi (${resp.status})` });
  }
  const bot = await resp.json();
  const bemorlar: any[] = (bot?.bemorlar || []).filter((b: any) => UUID_RE.test(String(b?.registr_id || '')));
  const tgSet = new Set<string>((bot?.shifokor_telegram || []).map(String));
  const { data: ruxsatlar } = await db.from('insult_nazorat_shifokor').select('profil_id');
  const ruxsatSet = new Set<string>((ruxsatlar || []).map((r: any) => r.profil_id));
  const ids = [...new Set([...bemorlar.map((b) => b.yuboruvchi_id).filter((x) => UUID_RE.test(String(x || ''))), ...ruxsatSet])];
  const profil = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db.from('profiles').select('id, full_name, email, role, viloyat, muassasa').in('id', ids.slice(i, i + 100));
    for (const p of data || []) profil.set(p.id, p);
  }
  const guruh = new Map<string, any>();
  const shifokor = (id: string) => {
    if (!guruh.has(id)) {
      const p = profil.get(id) || {};
      guruh.set(id, {
        id, fio: p.full_name || p.email || null, role: p.role || null, viloyat: p.viloyat || null, muassasa: p.muassasa || null,
        ruxsat: ruxsatSet.has(id), telegram: tgSet.has(id), nazoratda: 0, chiqarilgan: 0, bemorlar: [] as any[],
      });
    }
    return guruh.get(id);
  };
  for (const id of ruxsatSet) shifokor(id);
  for (const b of bemorlar) {
    const s = shifokor(String(b.yuboruvchi_id || 'nomalum'));
    if (b.nazorat_tugadi) s.chiqarilgan++; else s.nazoratda++;
    s.bemorlar.push({
      id: b.registr_id, fio: b.fio, kt_no: b.kt_no, muassasa: b.muassasa, yuborilgan_vaqt: b.yuborilgan_vaqt,
      bog_langan: !!b.bog_langan, keyingi_tashrif: b.keyingi_tashrif, nazorat_tugadi: b.nazorat_tugadi,
    });
  }
  const shifokorlar = [...guruh.values()].sort((a, b) => b.nazoratda - a.nazoratda || b.chiqarilgan - a.chiqarilgan
    || String(a.fio || '').localeCompare(String(b.fio || '')));
  return json(200, { shifokorlar });
}

// Bemorni botdagi kuzatuvdan chiqarish (bot bazasida yozuv, dorilar va xabarlar tarixi saqlanadi)
async function botdanUzish(cfg: any, id: string, userId: string, fio: string | null) {
  let resp: Response;
  try {
    resp = await fetch(`${String(cfg.url).replace(/\/+$/, '')}/rest/v1/rpc/registr_nazorat_tugat`, {
      method: 'POST',
      headers: { apikey: cfg.anon_key, Authorization: `Bearer ${cfg.anon_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kalit: cfg.kalit, p_registr_id: id, p_profil: userId, p_fio: fio, p_xabar: UZISH_XABAR }),
    });
  } catch (_e) {
    return json(502, { error: 'Bot bazasiga ulanib bo\'lmadi. Qayta urinib ko\'ring.' });
  }
  if (!resp.ok) {
    console.error('Bot bazasi xatosi botdan_uzish', resp.status, (await resp.text()).slice(0, 300));
    return json(502, { error: `Bot bazasi xatosi (${resp.status})` });
  }
  const natija = await resp.json();
  if (natija?.ok) return json(200, natija);
  if (natija?.sabab === 'tugagan') return json(409, { code: 'removed', error: 'Bemor allaqachon botdan uzilgan' });
  if (natija?.sabab === 'topilmadi') return json(409, { code: 'not_sent', error: 'Bemor hali botga yuborilmagan' });
  return json(502, { error: 'Amalni bajarib bo\'lmadi' });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Faqat POST' });

  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'Kirish talab qilinadi' });

  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: 'Noto\'g\'ri so\'rov' }); }
  const id = String(body?.id || '');
  const amal = String(body?.amal || '');
  const bemorsiz = amal === 'savollar' || amal === 'hisobot' || SHIFOKOR_AMAL.has(amal);
  if (amal !== 'holat' && !bemorsiz && !YOZISH.has(amal)) return json(400, { error: 'Noma\'lum amal' });
  if (!bemorsiz && !UUID_RE.test(id)) return json(400, { error: 'Bemor identifikatori noto\'g\'ri' });

  // 1) Foydalanuvchi va ruxsat
  const userDb = createClient(SUPABASE_URL, SUPABASE_ANON, { global: { headers: { Authorization: auth } } });
  const { data: u, error: uErr } = await userDb.auth.getUser();
  if (uErr || !u?.user) return json(401, { error: 'Sessiya muddati tugagan, qayta kiring' });

  if (amal === 'savollar') return savollarRoyxati(userDb);
  if (amal === 'hisobot') return nazoratHisobot(userDb);
  if (SHIFOKOR_AMAL.has(amal)) return shifokorTelegram(amal, u.user.id);
  const { data: korinadi, error: kErr } = await userDb.from('insult_qabul').select('id').eq('id', id).maybeSingle();
  if (kErr) return json(500, { error: 'Ruxsatni tekshirib bo\'lmadi' });
  if (!korinadi) return json(403, { error: 'Bu bemorni ko\'rishga ruxsatingiz yo\'q' });

  let yozaOladi = false;
  {
    const { data, error } = await userDb.rpc('insult_nazorat_yozish_ruxsat', { p_id: id });
    if (error) return json(500, { error: 'Ruxsatni tekshirib bo\'lmadi' });
    yozaOladi = data === true;
  }
  if (YOZISH.has(amal)) {
    if (!yozaOladi) return json(403, { error: 'Dori tayinlash va xabar yuborish faqat shu muassasa shifokoriga ruxsat etilgan' });
    const xato = tekshir(amal, body);
    if (xato) return json(400, { error: xato });
  }

  // 2) Bot bazasi sozlamasi (faqat server o'qiydi)
  const db = serviceDb();
  const cfg = await botSozlama(db);
  if (!cfg) return json(503, { error: 'Bot bazasi hali sozlanmagan (administratorga murojaat qiling)' });

  let fio: string | null = null;
  if (YOZISH.has(amal)) {
    const { data: pr } = await db.from('profiles').select('full_name').eq('id', u.user.id).maybeSingle();
    fio = pr?.full_name || null;
  }

  const p_data: Record<string, unknown> = { registr_id: id, yuboruvchi_id: u.user.id, yuboruvchi_fio: fio };
  if (amal === 'dori_qosh') {
    Object.assign(p_data, {
      dori_nomi: matn(body.dori_nomi, 120), doza: matn(body.doza, 60), vaqtlar: body.vaqtlar,
      kunlar: Number(body.kunlar), boshlanish: body.boshlanish || null, izoh: matn(body.izoh, 300) || null,
    });
  } else if (amal === 'dori_bekor') {
    p_data.tayinlov_id = body.tayinlov_id;
  } else if (amal === 'xabar_yubor') {
    p_data.matn = matn(body.matn, 1000);
  } else if (amal === 'savol_javob') {
    p_data.savol_id = body.savol_id;
    p_data.matn = matn(body.matn, JAVOB_MAX);
  }

  if (amal === 'botdan_uzish') return botdanUzish(cfg, id, u.user.id, fio);

  // 3) Bot bazasiga so'rov
  let resp: Response;
  try {
    resp = await botRpc(cfg, amal, p_data);
  } catch (_e) {
    return json(502, { error: 'Bot bazasiga ulanib bo\'lmadi. Qayta urinib ko\'ring.' });
  }
  if (!resp.ok) {
    const t = (await resp.text()).slice(0, 300);
    console.error('Bot bazasi xatosi', amal, resp.status, t);
    if (t.includes('P0002')) return json(409, { code: 'not_sent', error: 'Bemor hali botga yuborilmagan' });
    return json(502, { error: `Bot bazasi xatosi (${resp.status})` });
  }
  const natija = await resp.json();

  if (amal === 'holat') return json(200, { ...natija, yoza_oladi: yozaOladi });
  if (natija?.ok) return json(200, natija);
  if (natija?.sabab === 'bog_lanmagan') return json(409, { code: 'not_linked', error: 'Bemorning Telegrami hali bog\'lanmagan' });
  if (natija?.sabab === 'javob_berilgan') return json(409, { code: 'answered', error: 'Bu savolga allaqachon javob berilgan' });
  if (natija?.sabab === 'topilmadi') return json(404, { error: amal === 'savol_javob' ? 'Savol topilmadi' : 'Tayinlov topilmadi yoki allaqachon bekor qilingan' });
  return json(502, { error: 'Amalni bajarib bo\'lmadi' });
});
