const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/cdss.js'), 'utf8'), ctx);
const { CDSS } = ctx;
const matnlar = r => r.tavsiya.map(t => t.matn).join(' | ');
const STEMI = "O'KS ST elevatsiya bilan (STEMI)";
const NSTEMI = "O'KS ST elevatsiyasiz (NSTEMI)";
const AMI = "O'tkir miokard infarkti (AMI)";

test('Formadagi STEMI nomi STEMI deb taniladi va birlamchi PCI tavsiya etiladi', () => {
  const r = CDSS.infarkt({ infarkt_turi: STEMI, killip: "Killip I (yo'q)", boshlanish_daqiqa: 180, sbp: 130 });
  assert.ok(r.kodlar.includes('STEMI'));
  assert.ok(r.kodlar.includes('PCI_MOS'));
  assert.match(matnlar(r), /Birlamchi PCI/);
});

test('Killip matni songa aylantiriladi', () => {
  const r = CDSS.infarkt({ infarkt_turi: STEMI, killip: 'Killip III (o\'pka shishi)', boshlanish_daqiqa: 120 });
  const b = r.ballar.find(x => x.nom === 'Killip');
  assert.strictEqual(b.qiymat, '3-sinf');
});

test('NSTEMI: Killip IV — zudlik bilan invaziv strategiya', () => {
  const r = CDSS.infarkt({ infarkt_turi: NSTEMI, killip: 'Killip IV (kardiogen shok)', grace: 120 });
  assert.ok(r.kodlar.includes('INVAZIV_SHOSHILINCH'));
  assert.strictEqual(r.daraja.key, 'kritik');
});

test('NSTEMI: GRACE > 140 — erta invaziv strategiya', () => {
  const r = CDSS.infarkt({ infarkt_turi: NSTEMI, killip: "Killip I (yo'q)", grace: 160, sbp: 130 });
  assert.ok(r.kodlar.includes('INVAZIV_ERTA'));
});

test('AMI va EKGda ST ko\'tarilishi — STEMI kabi baholanadi', () => {
  const r = CDSS.infarkt({ infarkt_turi: AMI, ekg_natija: ["ST ko'tarilishi"], killip: "Killip II (yengil)", boshlanish_daqiqa: 240 });
  assert.ok(r.kodlar.includes('STEMI'));
  assert.ok(r.ogohlantirish.some(x => /STEMI kabi/.test(x)));
});

test('AMI va Q to\'lqini — GRACE ogohlantirishisiz invaziv/neinvaziv yo\'l', () => {
  const r = CDSS.infarkt({ infarkt_turi: AMI, ekg_natija: ["Patologik Q to'lqini"], killip: "Killip I (yo'q)", troponin_musbat: true });
  assert.ok(!r.kodlar.includes('STEMI'));
  assert.ok(r.kodlar.includes('INVAZIV_ERTA'));
  assert.ok(!r.ogohlantirish.some(x => /GRACE/.test(x)));
});

test('Angiografiyasiz muassasada STEMI — yo\'naltirish va 120 daqiqa sharti', () => {
  const r = CDSS.infarkt({ infarkt_turi: STEMI, killip: "Killip I (yo'q)", boshlanish_daqiqa: 120,
    muassasa_imkoniyat: { angiografiya: false } });
  assert.ok(r.kodlar.includes('YONALTIRISH'));
  assert.match(matnlar(r), /120 daqiqadan oshsa/);
});

test('Xavf omillari ikkilamchi profilaktikani chiqaradi', () => {
  const r = CDSS.infarkt({ infarkt_turi: NSTEMI, killip: "Killip I (yo'q)", grace: 100, xavf_omillari: ['diabet', 'chekish'] });
  assert.ok(r.profilaktika.some(x => /HbA/.test(x)));
  assert.ok(r.profilaktika.some(x => /Chekish/.test(x)));
});
