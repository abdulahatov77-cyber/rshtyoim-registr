'use strict';
// Dori xavfsizligi ogohlantirishlari. Namunalar botdagi xavf_namunalar.json bilan bir xil.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ildiz = path.join(__dirname, '..');
const N = JSON.parse(fs.readFileSync(path.join(__dirname, 'xavf-namunalar.json'), 'utf8'));
const c = vm.createContext({ console, t: (k, p) => k + JSON.stringify(p || {}), esc: (x) => x });
vm.runInContext(fs.readFileSync(path.join(ildiz, 'js/pages/bemor-karta.js'), 'utf8') + ';this.P = BemorKartaPage;', c);

test('dori nomi xato yoki boshqa yozuvda ham taniladi', () => {
  for (const [nom, kutilgan] of N.tani) assert.equal(c.P._nzTani(nom).join(','), kutilgan, nom);
});

test('ogohlantirish qoidalari bot bilan bir xil', () => {
  const asl = c.P._nzXavf.chegaralar;
  c.P._nzXavf.chegaralar = { Amlodipin: 10 };
  try {
    for (const k of N.ogoh) {
      assert.equal(c.P._nzOgohlar(...k.slice(0, 5)).map(o => o.tur).join(','), k[5], JSON.stringify(k));
    }
    assert.match(c.P._nzOgohlar('Amlodipin', '10 mg', ['08:00', '20:00'], [], '')[0].matn, /"d":"20","m":"10"/);
  } finally { c.P._nzXavf.chegaralar = asl; }
});

test('ogohlantirishda shifokor rad etsa saqlanmaydi, tasdiqlasa saqlanadi; ogohlantirishsiz dori so\'ralmaydi', async () => {
  const maydon = { 'nz-dori': { value: 'Asperin' }, 'nz-doza': { value: '100 mg' }, 'nz-vaqt1': { value: '08:00' }, 'nz-kun': { value: '30' }, 'nz-tez': { innerHTML: '' } };
  const saqlangan = [], savollar = [];
  let javob = false;
  Object.assign(c, { document: { getElementById: (id) => maydon[id] || null }, confirm: (m) => { savollar.push(m); return javob; }, showToast() {} });
  Object.assign(c.P, { _patient: { id: 'x', insult_turi: 'Gemorragik insult' }, _nzTayinlovlar: [], loadTab() {}, _nzAmal: async (a, d) => { saqlangan.push(d.dori_nomi); return true; } });
  c.P._nzTezChiz();
  assert.match(maydon['nz-tez'].innerHTML, /role="alert"[^>]*#991b1b">⚠️ nz\.warnHem/);
  await c.P.nzDoriSaqla();
  assert.equal(saqlangan.length, 0);
  assert.match(savollar[0], /nz\.warnHem[^]*nz\.warnConfirm/);
  javob = true;
  await c.P.nzDoriSaqla();
  assert.deepEqual(saqlangan, ['Asperin']);
  maydon['nz-dori'].value = 'Amlodipin';
  await c.P.nzDoriSaqla();
  assert.equal(savollar.length, 2);
  assert.equal(saqlangan.length, 2);
});
