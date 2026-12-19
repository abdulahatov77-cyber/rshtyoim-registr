// Bot to'xtasa ogohlantirish xabarlari matni
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const yuk = () => import(pathToFileURL(path.join(__dirname, '../supabase/functions/insult-bot-kuzatuv/matn.mjs')).href);

test('vaqt Toshkent vaqtida ko\'rsatiladi', async () => {
  const m = await yuk();
  assert.strictEqual(m.vaqtMatn('2026-12-19T17:58:00Z'), '19.12 22:58');
});

test('davomiylik daqiqa va soatda', async () => {
  const m = await yuk();
  assert.strictEqual(m.davomiylikMatn('2026-12-19T17:00:00Z', '2026-12-19T17:12:00Z'), '12 daqiqa');
  assert.strictEqual(m.davomiylikMatn('2026-12-19T17:00:00Z', '2026-12-19T19:00:00Z'), '2 soat');
  assert.strictEqual(m.davomiylikMatn('2026-12-19T17:00:00Z', '2026-12-19T18:22:00Z'), '1 soat 22 daqiqa');
});

test('faqat to\'xtadi va tiklandi holatida xabar bor', async () => {
  const m = await yuk();
  const t = m.xabarMatni({ holat: 'toxtadi', toxtagan: '2026-12-19T17:58:00Z', hozir: '2026-12-19T18:10:00Z' });
  assert.match(t, /to'xtadi/);
  assert.match(t, /22:58/);
  const k = m.xabarMatni({ holat: 'tiklandi', toxtagan: '2026-12-19T17:58:00Z', hozir: '2026-12-19T18:30:00Z' });
  assert.match(k, /yana ishlayapti/);
  assert.match(k, /22:58 dan 19\.12 23:30 gacha \(32 daqiqa\)/);
  assert.strictEqual(m.xabarMatni({ holat: 'toxtagan', toxtagan: '', hozir: '' }), null);
  assert.strictEqual(m.xabarMatni({ holat: 'ishlayapti', toxtagan: '', hozir: '' }), null);
});
