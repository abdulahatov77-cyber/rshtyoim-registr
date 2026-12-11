// ==================== QABUL KUTILMOQDA ====================
// Boshqa muassasadan shu muassasaga yuborilgan bemorlar ro'yxati.
// "Qabul qilish" bosilganda kelish vaqti so'raladi va yangi bemor formasi
// bemorning shaxsiy ma'lumotlari bilan to'ldirilgan holda ochiladi.
//
// Tashxis, ballar va tekshiruvlar KO'CHIRILMAYDI — ular qabul qiluvchi
// muassasada qaytadan baholanadi. Yuboruvchi muassasadagi ma'lumot faqat
// ma'lumot uchun ko'rsatiladi.
const QabulPage = {
  _rows: [],

  async render() {
    const user = await Auth.getUser();
    const profile = await Profile.getCurrent();
    QabulPage._profile = profile;
    // Super_admin va rahbarda ish joyi bo'lmaydi — ular bemor qabul qilmaydi.
    // Ularga respublika bo'yicha kuzatuv ro'yxati ko'rsatiladi.
    const kuzatuvchi = profile?.role === 'super_admin' || profile?.real_role === 'rahbar';
    // Viloyat admini butun viloyatni boshqaradi — profilida muassasa bo'lsa ham
    // ro'yxat viloyat bo'yicha chiqadi.
    const viloyatAdmin = profile?.role === 'admin';
    const muassasa = (kuzatuvchi || viloyatAdmin) ? '' : (profile?.muassasa || '');
    const viloyat  = kuzatuvchi ? '' : (profile?.viloyat  || '');
    QabulPage._aniqMuassasa = !!muassasa;
    QabulPage._kuzatuvchi   = kuzatuvchi;

    document.getElementById('app').innerHTML = Components.renderLayout(
      'qabul', `🚑 ${t('nav.pendingAdmission')}`, t('pages.pendingSubtitle'),
      `<div id="qb-inner" class="animate-fadein">
        <div id="qb-filter" class="card mb-4" style="display:none">
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_220px_minmax(260px,1fr)_auto] items-end gap-3">
            <div class="relative min-w-0">
              <label class="form-label !mb-1">${t('pending.searchLabel')}</label>
              <input id="qb-q" class="form-input pl-9 w-full" autocomplete="off"
            placeholder="${t('pending.search')}"/>
              <span class="absolute left-3 text-gray-400" style="top:34px">${icon('search', 16)}</span>
            </div>
            <div class="min-w-0">
              <label class="form-label !mb-1">${t('pending.regionLabel')}</label>
              <select id="qb-viloyat" class="form-select w-full"></select>
            </div>
            <div class="min-w-0">
              <label class="form-label !mb-1">${t('pending.facilityLabel')}</label>
              <select id="qb-muassasa" class="form-select w-full"></select>
            </div>
            <button id="qb-tozala" class="btn btn-secondary flex items-center gap-2">
              ${icon('x', 15)} ${t('pending.clear')}
            </button>
          </div>
          <div id="qb-filter-info" class="text-xs text-slate-500 mt-2"></div>
        </div>
        <div id="qb-list">
          <div class="flex justify-center py-20">
            <div class="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        </div>
      </div>`,
      user
    );
    Components.startClock();
    initIcons();

    if (!kuzatuvchi && !muassasa && !viloyat) {
      QabulPage._xabar('info', t('pending.profileRegionMissing'), t('pending.profileRegionHelp'));
      return;
    }
    try {
      QabulPage._rows = await DB.kutilayotganBemorlar(muassasa, viloyat, 30, kuzatuvchi);
      QabulPage._f = { q: '', viloyat: '', muassasa: '' };
      QabulPage._filtrniQur();
      QabulPage._draw();
    } catch (e) {
      QabulPage._xabar('error', t('routing.loadFailed'), I18n.friendlyError(e.message));
    }
  },

  // Manzil muassasasi qaysi viloyatda — APP_CONFIG dagi ro'yxatdan aniqlanadi
  _manzilViloyat(nom) {
    if (!QabulPage._vilMap) {
      const kalit = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9Ѐ-ӿ]/gi, '');
      QabulPage._vilMap = new Map();
      Object.keys(APP_CONFIG.MUASSASALAR || {}).forEach(v => {
        (APP_CONFIG.MUASSASALAR[v] || []).forEach(m => QabulPage._vilMap.set(kalit(m), v));
      });
      QabulPage._vilKalit = kalit;
    }
    return QabulPage._vilMap.get(QabulPage._vilKalit(nom)) || '';
  },

  // Filtr paneli — faqat bir marta quriladi, keyin ro'yxatning o'zi yangilanadi
  _filtrniQur() {
    const panel = document.getElementById('qb-filter');
    if (!panel) return;
    // Bitta muassasaga biriktirilgan shifokorga filtr kerak emas
    const manzillar = [...new Set(QabulPage._rows.map(r => r.otkazilgan_muassasa).filter(Boolean))];
    if (manzillar.length < 2 && QabulPage._rows.length < 15) return;
    panel.style.display = '';

    const vilSel = document.getElementById('qb-viloyat');
    const viloyatlar = [...new Set(QabulPage._rows
      .map(r => QabulPage._manzilViloyat(r.otkazilgan_muassasa)).filter(Boolean))].sort();
    vilSel.innerHTML = `<option value="">${t('filter.allRegions')}</option>` +
      viloyatlar.map(v => `<option value="${esc(v)}">${esc(I18n.translateText(v))}</option>`).join('');

    const yangila = () => {
      QabulPage._f = {
        q: document.getElementById('qb-q')?.value || '',
        viloyat: vilSel.value || '',
        muassasa: document.getElementById('qb-muassasa')?.value || ''
      };
      QabulPage._draw();
    };
    const muassasaniQur = () => {
      const sel = document.getElementById('qb-muassasa');
      const tanlangan = sel.value;
      const vil = vilSel.value;
      const son = {};
      QabulPage._rows.forEach(r => {
        const m = r.otkazilgan_muassasa;
        if (!m) return;
        if (vil && QabulPage._manzilViloyat(m) !== vil) return;
        son[m] = (son[m] || 0) + 1;
      });
      const nomlar = Object.keys(son).sort();
    sel.innerHTML = `<option value="">${t('filter.allInstitutions')}</option>` +
        nomlar.map(m => `<option value="${esc(m)}">${esc(I18n.facilityName(m))} (${son[m]})</option>`).join('');
      sel.value = nomlar.includes(tanlangan) ? tanlangan : '';
    };
    muassasaniQur();

    document.getElementById('qb-q').oninput = Utils.debounce(yangila, 250);
    vilSel.onchange = () => { muassasaniQur(); yangila(); };
    document.getElementById('qb-muassasa').onchange = yangila;
    document.getElementById('qb-tozala').onclick = () => {
      document.getElementById('qb-q').value = '';
      vilSel.value = '';
      muassasaniQur();
      yangila();
    };
    initIcons();
  },

  _filtrla(rows) {
    const f = QabulPage._f || {};
    const q = (f.q || '').toLowerCase().trim();
    return rows.filter(r => {
      if (f.viloyat && QabulPage._manzilViloyat(r.otkazilgan_muassasa) !== f.viloyat) return false;
      if (f.muassasa && r.otkazilgan_muassasa !== f.muassasa) return false;
      if (q) {
        const matn = `${r.fio || ''} ${r.kt_no || ''} ${r.muassasa || ''} ${r.otkazilgan_muassasa || ''} ${I18n.facilityName(r.muassasa)} ${I18n.facilityName(r.otkazilgan_muassasa)}`;
        if (!matn.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  },

  _xabar(turi, sarlavha, matn) {
    const el = document.getElementById('qb-list');
    if (!el) return;
    const rang = turi === 'error' ? 'text-red-500' : 'text-gray-300';
    el.innerHTML = `
      <div class="card text-center py-16">
        <div class="${rang} mb-4">${icon(turi === 'error' ? 'alert-circle' : 'inbox', 48, 'mx-auto')}</div>
        <h3 class="text-lg font-bold text-gray-900 mb-1">${esc(sarlavha)}</h3>
        <p class="text-gray-500 text-sm">${esc(matn)}</p>
      </div>`;
    initIcons();
  },

  _draw() {
    const el = document.getElementById('qb-list');
    if (!el) return;
    // Kartochkalar indeksi qabulQil(i) uchun kerak — to'liq ro'yxat bo'yicha,
    // filtrdan qat'i nazar
    QabulPage._rows.forEach((r, i) => { r._i = i; });
    const jami = QabulPage._rows.length;
    const rows = QabulPage._filtrla(QabulPage._rows);

    // Registrni yuritmaydigan muassasaga yuborilganlar alohida bo'limga
    const asosiy  = rows.filter(r => !r._kuzatuv);
    const kuzatuv = rows.filter(r =>  r._kuzatuv);

    // Sonlar ochiq yozilsin — "jami" va asosiy ro'yxatdagi son har xil bo'ladi
    const info = document.getElementById('qb-filter-info');
    if (info) {
      const boshi = rows.length === jami
        ? t('pending.totalRecords', {count: `<b>${jami}</b>`})
        : t('pending.filteredRecords', {shown: `<b>${rows.length}</b>`, total: jami});
      info.innerHTML = boshi + (kuzatuv.length
        ? t('pending.splitRecords', {main: `<b>${asosiy.length}</b>`, watch: `<span style="color:var(--color-warning-dark)">${kuzatuv.length}</span>`})
        : '');
    }

    if (!jami) {
      QabulPage._xabar('info', t('pending.emptyTitle'), t('pending.emptyHelp'));
      return;
    }
    if (!rows.length) {
      QabulPage._xabar('info', t('pending.noResultsTitle'), t('pending.noResultsHelp'));
      return;
    }

    if (!asosiy.length && kuzatuv.length) {
      // Asosiy ro'yxat bo'sh — kuzatuv bo'limi darhol ochiq ko'rinsin
      QabulPage._kuzatuvOchiq = true;
    }

    el.innerHTML = `
      <div class="card mb-4 !py-3 flex items-start gap-3 bg-blue-50 border-blue-200">
        ${icon('info', 18)}
        <span class="text-sm text-blue-900">
          ${QabulPage._kuzatuvchi ? `
            <b>${t('pending.patientCount', {count: asosiy.length})}</b> ${t('pending.observerSummary')}${kuzatuv.length ? `
            ${t('pending.moreWatchRecords', {count: `<b>${kuzatuv.length}</b>`})}` : ''}
            <div class="mt-1 text-xs text-blue-800">
              ${t('pending.observerNotice')}
            </div>` : `
            <b>${t('pending.patientCount', {count: asosiy.length})}</b>
            ${t(QabulPage._aniqMuassasa ? 'pending.sentToFacility' : 'pending.sentToRegion')}
            ${t('pending.acceptInstructions')}
            ${QabulPage._aniqMuassasa ? '' : `
            <div class="mt-1 text-xs text-blue-800">
              ${t('pending.regionWideNotice')}
            </div>`}`}
        </span>
      </div>
      ${asosiy.length ? `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${asosiy.map(r => QabulPage._card(r, r._i)).join('')}
      </div>` : `
      <div class="card text-center py-10">
        <div class="text-gray-300 mb-3">${icon('inbox', 40, 'mx-auto')}</div>
        <p class="text-gray-500 text-sm">${t('pending.noRegistryPatients')}</p>
      </div>`}
      ${kuzatuv.length ? `
      <div class="card mt-6 !p-0 overflow-hidden">
        <button id="qb-kuzatuv-tugma" class="w-full text-left p-4 flex items-start gap-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                style="border:none;cursor:pointer">
          ${icon('archive', 18)}
          <span class="flex-1">
            <span class="block text-sm font-bold text-slate-700">
              ${t('pending.watchPatientCount', {count: kuzatuv.length})}
            </span>
            <span class="block text-xs text-slate-500 mt-1">
              ${t('pending.watchExplanation')}
            </span>
          </span>
          <span id="qb-kuzatuv-strelka" class="text-slate-400 text-sm shrink-0">${QabulPage._kuzatuvOchiq ? t('pending.collapse') : t('pending.expand')}</span>
        </button>
        <div id="qb-kuzatuv-royxat" style="display:${QabulPage._kuzatuvOchiq ? 'block' : 'none'}" class="p-4 pt-0">
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
            ${kuzatuv.map(r => QabulPage._card(r, r._i)).join('')}
          </div>
        </div>
      </div>` : ''}`;
    initIcons();

    const tugma = document.getElementById('qb-kuzatuv-tugma');
    if (tugma) {
      tugma.onclick = () => {
        const el = document.getElementById('qb-kuzatuv-royxat');
        const st = document.getElementById('qb-kuzatuv-strelka');
        const ochiq = el.style.display !== 'none';
        el.style.display = ochiq ? 'none' : 'block';
        QabulPage._kuzatuvOchiq = !ochiq;
        if (st) st.textContent = ochiq ? t('pending.expand') : t('pending.collapse');
      };
    }
  },

  _card(r, i) {
    const isInf = r._turi === 'infarkt';
    const yosh = Utils.calculateAge(r.tugilgan_sana || r.tugilgan_yil);
    const tashxis = (isInf ? r.infarkt_turi : r.insult_turi) || '—';
    const sabab = r.otkazish_sababi
      || (r.muolaja_turi || '').split(/[—–]/).slice(1).join('—').trim()
      || '';
    // Necha kundan beri kutilmoqda. Ikki kundan oshsa — bemor kelmagan
    // bo'lishi mumkin, yozuvni yopish tugmasi chiqadi.
    const kutganKun = Math.floor((Date.now() - new Date(r.qabul_vaqt).getTime()) / 864e5);
    const kechikkan = kutganKun >= 2;
    return `
      <div class="card !p-0 overflow-hidden border-l-4" style="border-left-color:${isInf ? '#dc2626' : '#7c3aed'}">
        <div class="p-4">
          <div class="flex items-start justify-between gap-3 mb-3">
            <div class="min-w-0">
              <div class="flex items-center gap-2 mb-1">
                <span class="badge ${isInf ? 'badge-red' : 'badge-purple'}">
                  ${icon(isInf ? 'heart' : 'brain', 12)} ${t(isInf ? 'glossary.infarction' : 'glossary.stroke')}
                </span>
                <span class="text-xs text-gray-400 font-mono">${esc(r.kt_no)}</span>
              </div>
              <div class="text-base font-bold text-gray-900 truncate">${esc(r.fio || "—")}</div>
              <div class="text-xs text-gray-500">
                ${esc(t('dashboard.ageYears', { age: yosh || '—' }))} · ${esc(I18n.translateText(r.jins || '—'))}
              </div>
            </div>
            ${QabulPage._kuzatuvchi ? '' : `
            <div class="shrink-0 flex flex-col items-end gap-1.5">
              <button class="btn btn-primary !py-2 !px-3 flex items-center gap-1"
                      onclick="QabulPage.qabulQil(${i})">
                ${icon('log-in', 14)} ${t('pending.accept')}
              </button>
              ${r._mavjud ? `
              <button onclick="QabulPage.mavjudModal(${i})"
              title="${t('pending.possibleDuplicate')}"
                      style="border:1px solid ${r._mavjud.aniq ? '#86efac' : '#fcd34d'};
                             background:${r._mavjud.aniq ? '#f0fdf4' : '#fffbeb'};
                             color:${r._mavjud.aniq ? '#15803d' : '#b45309'};border-radius:8px;
                             padding:5px 9px;font-size:12px;font-weight:700;cursor:pointer;
                             display:flex;align-items:center;gap:5px;white-space:nowrap">
                ${icon('user-check', 13)} ${t('pending.alreadyAtFacility')}
              </button>` : ''}
              ${kechikkan ? `
              <button onclick="QabulPage.kelmadiModal(${i})"
              title="${t('pending.closeTitle')}"
                      style="border:1px solid var(--border);background:var(--bg-main);color:var(--text-gray);
                             border-radius:8px;padding:5px 9px;font-size:12px;font-weight:700;
                             cursor:pointer;display:flex;align-items:center;gap:5px;white-space:nowrap">
                ${icon('user-x', 13)} ${t('pending.didNotArrive')}
              </button>` : ''}
            </div>`}
          </div>
          ${kechikkan ? `
          <div class="mb-3 text-xs font-semibold ${kutganKun >= 5 ? 'text-red-600' : 'text-amber-600'}">
            ${icon('clock', 12)} ${t('pending.waitingDays', { days: kutganKun })}
          </div>` : ''}
          ${r._mavjud ? `
          <div class="mb-3 p-2.5 rounded-lg"
               style="background:${r._mavjud.aniq ? '#f0fdf4' : '#fffbeb'};
                      border:1px solid ${r._mavjud.aniq ? '#bbf7d0' : '#fde68a'}">
            <div class="text-xs ${r._mavjud.aniq ? 'text-green-800' : 'text-amber-800'}">
              ${t('pending.similarRecord')}
              <b>${esc(r._mavjud.fio || '—')}</b> ·
              <span class="font-mono">${esc(r._mavjud.kt_no || '—')}</span> ·
              ${esc(Utils.formatDateTime(r._mavjud.vaqt))}
            </div>
          </div>` : ''}

          <div class="border-t border-dashed border-gray-200 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-y-1 text-xs">
            <div class="sm:col-span-2 mb-1 p-2 rounded-lg bg-blue-50 border border-blue-100">
              <span class="text-gray-500">${t('pending.destinationLabel')}</span>
              <span class="font-bold text-blue-900">${esc(I18n.facilityName(r.otkazilgan_muassasa || '—'))}</span>
            </div>
            <div><span class="text-gray-400">${t('pending.senderLabel')}</span>
                 <span class="font-semibold text-gray-700">${esc(I18n.facilityName(r.muassasa || '—'))}</span></div>
            <div><span class="text-gray-400">${t('pending.sentTime')}</span>
                 <span class="font-semibold text-gray-700">${esc(Utils.formatDateTime(r.qabul_vaqt))}</span></div>
            <div><span class="text-gray-400">${t('pending.diagnosisLabel')}</span>
                 <span class="text-gray-700">${esc(I18n.translateText(tashxis))}</span></div>
            ${sabab ? `<div><span class="text-gray-400">${t('pending.reasonLabel')}</span>
                 <span class="text-orange-700 font-semibold">${esc(I18n.translateText(sabab))}</span></div>` : ''}
          </div>
          <div class="mt-2 text-xs text-gray-400">
            ${t('pending.readOnlyReferralNotice')}
          </div>
        </div>
      </div>`;
  },

  // Muassasadagi o'xshash karta — solishtirish va qaror qabul qilish
  mavjudModal(i) {
    const r = QabulPage._rows[i];
    const m = r?._mavjud;
    if (!m) return;
    const qator = (nom, chap, ong) => `
      <tr>
        <td style="padding:6px 8px;color:var(--text-gray);font-size:12px;white-space:nowrap">${nom}</td>
        <td style="padding:6px 8px;font-size:13px;font-weight:600">${chap}</td>
        <td style="padding:6px 8px;font-size:13px;font-weight:600">${ong}</td>
      </tr>`;
    showModal({
      title: `${icon('user-check', 18)} ${t('pending.samePatientQuestion')}`,
      body: `
        <table style="width:100%;border-collapse:collapse">
          <thead>
            <tr style="background:var(--border-light)">
              <th></th>
              <th style="padding:6px 8px;font-size:12px;color:var(--slate-600);text-align:left">${t('pending.sent')}</th>
              <th style="padding:6px 8px;font-size:12px;color:var(--slate-600);text-align:left">${t('pending.atYourFacility')}</th>
            </tr>
          </thead>
          <tbody>
            ${qator(t('common.fullName'), esc(r.fio || "—"), esc(m.fio || '—'))}
            ${qator(t('common.birthDate'), esc(r.tugilgan_sana || r.tugilgan_yil || '—'), esc(m.tug || '—'))}
            ${qator('K/T', `<span style="font-family:monospace">${esc(r.kt_no)}</span>`,
                            `<span style="font-family:monospace">${esc(m.kt_no || '—')}</span>`)}
            ${qator(t('common.time'), esc(Utils.formatDateTime(r.qabul_vaqt)), esc(Utils.formatDateTime(m.vaqt)))}
          </tbody>
        </table>
        <p class="text-xs text-slate-500 mt-3">
          ${t('pending.samePatientHelp')}
        </p>`,
      footer: `
        <button class="btn btn-secondary" onclick="closeModal()">${t('common.cancel')}</button>
        <button class="btn btn-secondary" onclick="QabulPage.mavjudKarta(${i})">
          ${icon('external-link', 14)} ${t('pending.openRecord')}
        </button>
        <button class="btn btn-primary" onclick="QabulPage.mavjudTasdiq(${i})">
          ${icon('check', 14)} ${t('pending.confirmSamePatient')}
        </button>`
    });
    initIcons();
  },

  mavjudKarta(i) {
    const r = QabulPage._rows[i];
    if (!r?._mavjud?.kt_no) return;
    closeModal();
    Router.go('bemor-karta', { kt_no: r._mavjud.kt_no, type: r._mavjud.turi });
  },

  // Shifokor tasdiqladi — yozuv ro'yxatdan chiqadi
  async mavjudTasdiq(i) {
    const r = QabulPage._rows[i];
    if (!r) return;
    closeModal();
    try {
      await DB.qabulTasdiqla({
        manba_kt_no: r.kt_no,
        manba_qabul_id: r.id || null,
        registr_turi: r._turi,
        qabul_muassasa: r.otkazilgan_muassasa,
        yangi_kt_no: r._mavjud?.kt_no || null,
        sabab: 'allaqachon_mavjud'
      });
      QabulPage._rows = QabulPage._rows.filter(x => x !== r);
      QabulPage._draw();
      showToast(t('pending.removed'), 'success');
    } catch (e) {
      showToast(t('common.errorPrefix', { error: (e.message || t('validation.generic')) }) +
        `\n${t('pending.sqlCheck')}`, 'error', 7000);
    }
  },

  // Bemor yetib kelmagan — yozuvni yopish
  kelmadiModal(i) {
    const r = QabulPage._rows[i];
    if (!r) return;
    const kun = Math.floor((Date.now() - new Date(r.qabul_vaqt).getTime()) / 864e5);
    showModal({
      title: `${icon('user-x', 18)} ${t('pending.didNotArrive')}`,
      body: `
        <div class="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div class="font-bold text-slate-800">${esc(r.fio || '—')}</div>
          <div class="text-xs text-slate-500 mt-0.5">
            ${t('pending.fromInstitution', {name: esc(I18n.facilityName(r.muassasa || '—'))})} · ${esc(Utils.formatDateTime(r.qabul_vaqt))}
            · <b>${t('pending.daysAgo', {days: kun})}</b>
          </div>
        </div>
        <label class="form-label">${t('pending.nonArrivalQuestion')}</label>
        <select id="qb-kelmadi-sabab" class="form-select w-full">
              <option value="boshqa_joyga">${t('pending.reasonElsewhere')}</option>
              <option value="rad_etdi">${t('pending.reasonRefused')}</option>
              <option value="nomalum">${t('pending.reasonUnknown')}</option>
        </select>
        <p class="text-xs text-slate-500 mt-3">
          ${t('pending.closeReferralHelp')}
        </p>`,
      footer: `
        <button class="btn btn-secondary" onclick="closeModal()">${t('common.cancel')}</button>
        <button class="btn btn-primary" onclick="QabulPage.kelmadiTasdiq(${i})">
          ${icon('check', 14)} ${t('pending.confirm')}
        </button>`
    });
    initIcons();
  },

  async kelmadiTasdiq(i) {
    const r = QabulPage._rows[i];
    if (!r) return;
    const sabab = document.getElementById('qb-kelmadi-sabab')?.value || 'nomalum';
    closeModal();
    try {
      await DB.qabulTasdiqla({
        manba_kt_no: r.kt_no,
        manba_qabul_id: r.id || null,
        registr_turi: r._turi,
        qabul_muassasa: r.otkazilgan_muassasa,
        sabab: 'kelmadi:' + sabab
      });
      QabulPage._rows = QabulPage._rows.filter(x => x !== r);
      QabulPage._draw();
      showToast(t('pending.removed'), 'success');
    } catch (e) {
      showToast(t('common.errorPrefix', { error: (e.message || t('validation.generic')) }) +
        `\n${t('pending.sqlCheck')}`, 'error', 7000);
    }
  },

  // Kelish vaqtini so'raymiz, keyin formani to'ldirilgan holda ochamiz
  qabulQil(i) {
    const r = QabulPage._rows[i];
    if (!r) return;
    const endi = new Date(Date.now() + 5 * 3600000).toISOString();
    const yuborilgan = new Date(new Date(r.qabul_vaqt).getTime() + 5 * 3600000).toISOString();

    showModal({
      title: `${icon('log-in', 18)} ${t('pending.admitPatient')}`,
      body: `
        <div class="mb-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div class="font-bold text-slate-800">${esc(r.fio || '—')}</div>
          <div class="text-xs text-slate-500 mt-0.5">
            ${t('pending.fromInstitution', {name: esc(I18n.facilityName(r.muassasa || '—'))})} · ${esc(Utils.formatDateTime(r.qabul_vaqt))}
          </div>
        </div>
        <label class="form-label required">${t('pending.arrivalQuestion')}</label>
        <div class="flex gap-2">
          <div class="flex-1">
            <div class="text-xs font-bold text-slate-500 uppercase mb-1">${t('common.date')}</div>
            <input id="qb-sana" type="date" class="form-input w-full"
                   min="${yuborilgan.slice(0, 10)}" max="${endi.slice(0, 10)}"
                   value="${endi.slice(0, 10)}"/>
          </div>
          <div class="flex-1">
            <div class="text-xs font-bold text-slate-500 uppercase mb-1">${t('pending.timeLabel')}</div>
            <input id="qb-soat" type="time" class="form-input w-full" value="${endi.slice(11, 16)}"/>
          </div>
        </div>
        <p class="text-xs text-slate-400 mt-2">
          ${t('pending.arrivalTimeHelp')}
        </p>`,
      footer: `
        <button class="btn btn-secondary" onclick="closeModal()">${t('common.cancel')}</button>
        <button class="btn btn-primary" onclick="QabulPage._davomEt(${i})">${t('common.continue')}</button>`
    });
  },

  _davomEt(i) {
    const r = QabulPage._rows[i];
    if (!r) return;
    const sana = document.getElementById('qb-sana')?.value;
    const soat = document.getElementById('qb-soat')?.value;
    if (!sana || !soat) { showToast(t('pending.arrivalDateTime'), 'warning'); return; }

    const kelish = new Date(`${sana}T${soat}:00+05:00`);
    if (isNaN(kelish)) { showToast(t('validation.invalidTime'), 'warning'); return; }
    if (kelish > new Date()) { showToast(t('pending.arrivalFuture'), 'warning'); return; }
    if (kelish < new Date(r.qabul_vaqt)) {
      showToast(t('pending.arrivalBeforeReferral'), 'warning');
      return;
    }

    closeModal();
    Router.go(r._turi === 'infarkt' ? 'infarkt-yangi' : 'insult-yangi', {
      qabul_kt:    r.kt_no,
      qabul_id:    r.id,
      qabul_turi:  r._turi,
      kelish_vaqt: `${sana}T${soat}`
    });
  }
};
