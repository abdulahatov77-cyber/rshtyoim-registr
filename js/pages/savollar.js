// ==================== JAVOB KUTAYOTGAN SAVOLLAR ====================
// Bemorlar INSULT NAZORAT botidagi «❓ Shifokorga savol» tugmasi orqali yuborgan, hali javob berilmagan savollar.
// Ro'yxat insult-bot-nazorat Edge Function'idan keladi va faqat foydalanuvchi RLS orqali ko'ra oladigan
// bemorlarni o'z ichiga oladi (shifokor — o'z muassasasi). Javob bemor kartasidagi «Nazorat» tabidan yoziladi.
const SavollarPage = {
  async render() {
    const profile = await Profile.getCurrent();
    const faqatKorish = profile?.real_role === 'rahbar' || profile?.role === 'admin';
    document.getElementById('app').innerHTML = Components.renderLayout(
      'savollar', t('sv.title'), t('sv.subtitle'),
      `<div class="animate-fadein">
        <div class="card p-4 mb-4 text-sm text-gray-600">${faqatKorish ? t('sv.readOnly') : t('sv.hint')}</div>
        <div id="sv-list" class="card p-5"><p class="text-gray-500">${t('nz.loading')}</p></div>
      </div>`
    );
    Components.startClock();
    initIcons();
    await SavollarPage.load();
  },

  async load() {
    const el = document.getElementById('sv-list');
    if (!el) return;
    let data;
    try {
      data = await Components.savollarOl(true);
    } catch (e) {
      el.innerHTML = `<p class="text-red-700">${esc(e.message || t('bot.networkError'))}</p>`;
      return;
    }
    if (!document.getElementById('sv-list')) return;
    Components._savolBadgeQoy(data.length);
    if (!data.length) {
      el.innerHTML = `<p class="text-gray-500">${t('sv.empty')}</p>`;
      return;
    }
    const rows = data.map((q, i) => `
      <tr class="border-b border-gray-100 align-top" style="background:#fefce8">
        <td class="py-2 px-2 whitespace-nowrap">${esc(Utils.formatDateTime(q.created_at))}</td>
        <td class="py-2 px-2"><div class="font-semibold">${esc(q.fio || '—')}</div><div class="text-xs text-gray-500">${esc(q.kt_no || '')}${q.muassasa ? ' · ' + esc(q.muassasa) : ''}</div></td>
        <td class="py-2 px-2" style="white-space:pre-wrap;max-width:520px">${esc(q.matn)}</td>
        <td class="py-2 px-2 text-right"><button class="btn btn-primary" onclick="SavollarPage.och(${i})">${t('sv.open')}</button></td>
      </tr>`).join('');
    SavollarPage._data = data;
    el.innerHTML = `<div class="overflow-x-auto"><table class="w-full text-sm">
      <thead><tr class="text-left text-gray-500 border-b"><th class="py-2 px-2">${t('sv.colTime')}</th><th class="px-2">${t('sv.colPatient')}</th><th class="px-2">${t('sv.colQuestion')}</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  },

  och(i) {
    const q = (SavollarPage._data || [])[i];
    if (!q) return;
    Router.go('bemor-karta', { kt_no: String(q.kt_no), type: 'insult', id: q.bemor_id, tab: 'nazorat' });
  },
};
