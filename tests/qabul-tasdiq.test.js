const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function yordamchilar() {
  const src = read('js/supabase.js');
  const a = src.indexOf('  _yopilganTopluv(');
  const b = src.indexOf('  async qabulTasdiqla(', a);
  assert.ok(a > 0 && b > a, 'yordamchi metodlar topilmadi');
  const body = src.slice(a, b).replace(/,\s*$/, '');
  return new Function(`return {${body}};`)();
}

test('yangi yildagi bir xil raqamli yozuv tasdiq bilan yopilib qolmaydi', () => {
  const o = yordamchilar();
  const t = o._yopilganTopluv([{ manba_kt_no: '12', registr_turi: 'infarkt', manba_qabul_id: 'eski-id' }]);
  assert.equal(o._yopilganmi(t, { id: 'eski-id', kt_no: '12', _turi: 'infarkt' }), true);
  assert.equal(o._yopilganmi(t, { id: 'yangi-id', kt_no: '12', _turi: 'infarkt' }), false);
  assert.equal(o._yopilganmi(t, { id: 'eski-id', kt_no: '12', _turi: 'insult' }), false);
});

test('identifikatorsiz eski tasdiq raqam bo\'yicha ishlashda davom etadi', () => {
  const o = yordamchilar();
  const t = o._yopilganTopluv([{ manba_kt_no: '7', registr_turi: 'insult', manba_qabul_id: null }]);
  assert.equal(o._yopilganmi(t, { id: 'x', kt_no: '7', _turi: 'insult' }), true);
  assert.equal(o._yopilganmi(t, { id: 'x', kt_no: '8', _turi: 'insult' }), false);
});

test('barcha tasdiq chaqiruvlari manba yozuv identifikatorini yuboradi', () => {
  assert.equal((read('js/pages/qabul.js').match(/manba_qabul_id: r\.id \|\| null/g) || []).length, 2);
  assert.match(read('js/pages/infarkt-yangi.js'), /manba_qabul_id: \(!marshrutManba\._turi \|\| marshrutManba\._turi === 'infarkt'\)/);
  assert.match(read('js/pages/insult-yangi.js'), /manba_qabul_id: \(!marshrutManba\._turi \|\| marshrutManba\._turi === 'insult'\)/);
  assert.match(read('js/supabase.js'), /const cols = 'id,kt_no,fio,tugilgan_yil,qabul_vaqt,muassasa,status';/);
  assert.match(read('js/supabase.js'), /manba_qabul_id: manba_qabul_id \|\| null,/);
});
