const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Funksiyani js/supabase.js dan nomi bo'yicha ajratib olamiz (keyingi metodgacha)
function metod(boshi, keyingi) {
  const src = read('js/supabase.js');
  const a = src.indexOf(boshi);
  const b = src.indexOf(keyingi, a + 1);
  assert.ok(a > 0 && b > a, `${boshi.trim()} topilmadi`);
  return src.slice(a, b).replace(/,\s*$/, '');
}

test('sessiya xatosi: 401 va 42501 taniladi, oddiy xato tanilmaydi', () => {
  const body = metod('  isAuthError(err) {', '  // Sessiya xatosi bo\'lsa');
  const isAuthError = new Function(`const o = {${body}}; return e => o.isAuthError(e);`)();
  assert.ok(isAuthError({ status: 401 }));
  assert.ok(isAuthError({ code: '42501', message: 'permission denied for table infarkt_qabul' }));
  assert.ok(isAuthError({ code: 'PGRST301', message: 'JWT expired' }));
  assert.ok(isAuthError({ message: 'Invalid Refresh Token: Refresh Token Not Found' }));
  assert.equal(isAuthError({ code: '23505', message: 'duplicate key value' }), false);
  assert.equal(isAuthError({ message: 'Failed to fetch' }), false);
  assert.equal(isAuthError(null), false);
});

test('qabul yili Toshkent vaqti bo\'yicha hisoblanadi', () => {
  const body = metod('  _qabulYili(qabul_vaqt) {', '  _ktBandXato(');
  const yil = new Function(`const o = {${body}}; return v => o._qabulYili(v);`)();
  // 31-dekabr 20:00 UTC = 1-yanvar 01:00 Toshkent
  assert.equal(yil('2026-12-31T20:00:00Z'), 2027);
  assert.equal(yil('2026-12-31T18:59:00Z'), 2026);
  assert.equal(yil('2027-01-01T00:30'), 2027);   // forma qiymati (Toshkent vaqti)
  assert.equal(yil('2026-12-31'), 2026);
  assert.equal(yil('xato'), null);
});

test('chiqarishda qabul identifikatori yuboriladi', () => {
  assert.match(read('js/supabase.js'), /p_qabul_id: qabulId \|\| null/);
  const karta = read('js/pages/bemor-karta.js');
  assert.equal((karta.match(/\}, BemorKartaPage\._patient\.id\);/g) || []).length, 2);
  assert.match(karta, /otkazilganMuassasa, null, p\.id/);
});

test('raqam band bo\'lsa forma ogohlantiradi', () => {
  for (const f of ['js/pages/infarkt-yangi.js', 'js/pages/insult-yangi.js']) {
    const s = read(f);
    assert.match(s, /id="kt-dup-warn"/, f);
    assert.match(s, /DB\.ktBandmi\(/, f);
  }
  assert.match(read('js/form-locales.js'), /'registry\.ktTaken'/);
});
