const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
function yukla() {
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/cdss.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/calculators.js'), 'utf8') + ';this.Calculators=Calculators;', ctx);
  return ctx;
}
const { CDSS, Calculators } = yukla();
const asos = { insult_turi: 'Ishemik insult', mskt: "Ha – o'tkazildi", boshlanish_daqiqa: 120, sbp: 160, dbp: 90 };
const matnlar = r => r.tavsiya.map(t => t.matn).join(' | ');

test('GCS 10 da intubatsiya tavsiya etilmaydi', () => {
  const r = CDSS.insult({ ...asos, gcs: 10, nihss: 12 });
  assert.ok(!r.kodlar.includes('INTUBATSIYA'));
  assert.doesNotMatch(matnlar(r), /intubatsiya/i);
  assert.strictEqual(Calculators.gcsTavsiya(10).daraja, "O'rtacha");
});

test('GCS 9 da intubatsiya tavsiya etiladi', () => {
  const r = CDSS.insult({ ...asos, gcs: 9, nihss: 12 });
  assert.ok(r.kodlar.includes('INTUBATSIYA'));
  assert.match(Calculators.gcsTavsiya(9).matn, /intubatsiya/);
});

test('GCS 9 va NIHSS >= 20 da faqat intubatsiya', () => {
  const r = CDSS.insult({ ...asos, gcs: 9, nihss: 21, aspects: 7 });
  assert.ok(r.kodlar.includes('FAQAT_INTUBATSIYA'));
  assert.doesNotMatch(matnlar(r), /tromboliz|trombektomiya|angiografiya/i);
  assert.doesNotMatch(Calculators.nihssTavsiya(21, 'Ishemik insult', 9).matn, /angiografiya/);
});

test('NIHSS >= 20 va GCS >= 10 da angiografiya tavsiya etiladi', () => {
  const r = CDSS.insult({ ...asos, gcs: 15, nihss: 22 });
  assert.ok(r.kodlar.includes('KTA_KERAK'));
  assert.ok(!r.kodlar.includes('FAQAT_INTUBATSIYA'));
  assert.match(Calculators.nihssTavsiya(22, 'Ishemik insult', 15).matn, /angiografiya/);
});

test('GCS 7 va NIHSS >= 20 da faqat intubatsiya', () => {
  const r = CDSS.insult({ ...asos, gcs: 7, nihss: 24, aspects: 7 });
  assert.ok(r.kodlar.includes('FAQAT_INTUBATSIYA'));
  assert.ok(r.kodlar.includes('INTUBATSIYA'));
  for (const k of ['TLT_MOS', 'TROMBEKTOMIYA_MOS', 'KTA_KERAK', 'BAZILYAR_SHUBHA', 'KONSERVATIV'])
    assert.ok(!r.kodlar.includes(k), k);
  assert.doesNotMatch(matnlar(r), /tromboliz|trombektomiya|angiografiya/i);
  assert.match(Calculators.nihssTavsiya(24, 'Ishemik insult', 7).matn, /nafas yo'llarini himoyalash/);
  assert.doesNotMatch(Calculators.nihssTavsiya(24, 'Ishemik insult', 7).matn, /angiografiya/);
});

test('Gemorragik insultda GCS <= 9 da intubatsiya saqlanadi', () => {
  const r = CDSS.insult({ ...asos, insult_turi: 'Gemorragik insult', gcs: 6, nihss: 25 });
  assert.ok(r.kodlar.includes('INTUBATSIYA'));
  assert.ok(!r.kodlar.includes('FAQAT_INTUBATSIYA'));
});
