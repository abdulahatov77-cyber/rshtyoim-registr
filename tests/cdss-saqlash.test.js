const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('js/cdss.js'), ctx);
const { CDSS } = ctx;

// DB.CDSS_USTUNLAR, cdssMaydonlari va _cdssUstunYoq ni js/supabase.js dan ajratib olamiz
function dbQismi() {
  const src = read('js/supabase.js');
  const a = src.indexOf('  CDSS_USTUNLAR:');
  const b = src.indexOf('  async infarktQabul(data) {');
  assert.ok(a > 0 && b > a, 'CDSS saqlash qismi topilmadi');
  const body = src.slice(a, b).trim().replace(/,\s*$/, '');
  return new Function(`const DB = {${body}}; return DB;`)();
}

const MIGRATSIYA = read('supabase/migrations/20261211090000_cdss_natija_ustunlari.sql');

test('Saqlanadigan maydonlar migratsiyadagi ustunlar bilan bir xil', () => {
  const DB = dbQismi();
  for (const k of DB.CDSS_USTUNLAR) {
    const n = MIGRATSIYA.split(`add column if not exists ${k} `).length - 1;
    assert.equal(n, 2, `${k} ikkala jadvalga qo'shilishi kerak`);
  }
});

test('Infarkt natijasi saqlanadigan ko\'rinishga keltiriladi', () => {
  const DB = dbQismi();
  const r = CDSS.infarkt({ infarkt_turi: "O'KS ST elevatsiya bilan (STEMI)", killip: 'Killip II', boshlanish_daqiqa: 180, sbp: 120 });
  const m = DB.cdssMaydonlari(CDSS.saqlashUchun(r));
  assert.deepEqual(Object.keys(m).sort(), [...DB.CDSS_USTUNLAR].sort());
  assert.equal(m.cdss_versiya, CDSS.VERSIYA);
  assert.ok(Array.isArray(m.cdss_kodlar) && m.cdss_kodlar.includes('PCI_MOS'));
  assert.ok(m.cdss_tavsiya.every(x => typeof x === 'string'));
  assert.ok(m.cdss_profilaktika.every(x => typeof x === 'string'));
  assert.equal(typeof m.cdss_daraja, 'string');
  assert.ok(!Number.isNaN(Date.parse(m.cdss_vaqt)));
});

test('Insult natijasi ham saqlanadi', () => {
  const DB = dbQismi();
  const r = CDSS.insult({ insult_turi: 'Ishemik insult', gcs: 8, nihss: 22, boshlanish_daqiqa: 120 });
  const m = DB.cdssMaydonlari(CDSS.saqlashUchun(r));
  assert.equal(typeof m.cdss_xulosa, 'string');
  assert.ok(m.cdss_tavsiya.length > 0);
});

test('Ustun bazada yo\'q bo\'lsa cdss maydonlari olib tashlanadi, boshqa xatoda tegilmaydi', () => {
  const DB = dbQismi();
  const clean = { fio: 'X', cdss_daraja: 'kritik', cdss_kodlar: ['A'] };
  assert.equal(DB._cdssUstunYoq({ code: '23505', message: 'duplicate kt_no' }, clean), false);
  assert.equal(clean.cdss_daraja, 'kritik');
  assert.equal(DB._cdssUstunYoq({ code: 'PGRST204', message: "Could not find the 'cdss_daraja' column of 'infarkt_qabul' in the schema cache" }, clean), true);
  assert.equal(clean.cdss_daraja, undefined);
  assert.equal(clean.fio, 'X');
  assert.equal(DB._cdssUstunYoq({ code: 'PGRST204', message: "Could not find the 'cdss_daraja' column" }, clean), false);
});

test('Ikkala forma saqlashdan oldin tavsiyani qo\'shadi', () => {
  for (const [f, nom, fn] of [['js/pages/infarkt-yangi.js', 'InfarktYangiPage', 'infarktQabul'], ['js/pages/insult-yangi.js', 'InsultYangiPage', 'insultQabul']]) {
    const s = read(f);
    assert.match(s, new RegExp(`${nom}\\._cdssSaqlash\\(payload\\);\\s*const saved = await DB\\.${fn}\\(payload\\)`));
  }
});
