// ==================== ADMIN PANEL ====================
const AdminPage = {
  _profiles: [],
  _totalCount: null,
  _search: '',
  _filterRole: '',
  _filterViloyat: '',
  _filterMuassasa: '',      // '__yoq__' = muassasa belgilanmaganlar
  _usersPage: 1,
  _usersPerPage: 50,
  _activeTab: 'users',
  _overrides: [],
  _selViloyat: '',
  _muassasalar: [],
  _muassasaXato: '',
  _auditData: null,
  _auditLoading: false,
  _dupData: null,
  _dupLoading: false,
  _dupMode: 'day',  // 'day' = bir kun ichida, 'all' = barcha vaqt (Kirill/Lotin)

  // ===== GALOCHKA BILAN BOSHQARILADIGAN RUXSATLAR =====
  // Viloyat qamrovi bu yerda emas: shifokor/admin baribir faqat o'z
  // viloyatida ishlaydi. Galochka faqat "amalni bajara oladimi" ni belgilaydi.
  _AMALLAR: [
    ['kiritish',   "Yangi bemor qo'shish"],
    ['tahrirlash', "Bemor ma'lumotini tahrirlash"],
    ['chiqarish',  'Bemorni kasalxonadan chiqarish'],
    ['otkazish',   "Boshqa muassasaga o'tkazish"],
    ['ochirish',   "Bemorni o'chirish"]
  ],

  _actionKey(amal) {
    return {
      kiritish: 'admin.action.kiritish',
      tahrirlash: 'admin.action.tahrirlash',
      chiqarish: 'admin.action.chiqarish',
      otkazish: 'admin.action.otkazish',
      ochirish: 'admin.action.ochirish'
    }[amal];
  },

  _regionLabel(value) {
    const index = (APP_CONFIG.VILOYATLAR || []).indexOf(value);
    return index < 0 ? esc(value) : I18n.t('region.' + index);
  },

  _ruxsatBor(rol, amal) {
    const r = (AdminPage._ruxsatlar || []).find(x => x.rol === rol && x.amal === amal);
    return r ? !!r.ruxsat : false;
  },

  _ruxsatQatorlari() {
    if (!(AdminPage._ruxsatlar || []).length) return '';   // jadval hali yaratilmagan
    const katak = (rol, amal) => {
      const bor = AdminPage._ruxsatBor(rol, amal);
      if (!AdminPage._isSuperAdmin) {
        return bor ? '<span style="color:var(--color-success-dark);font-size:16px">✓</span>'
                   : '<span style="color:var(--slate-600)">—</span>';
      }
      return `<input type="checkbox" ${bor ? 'checked' : ''}
                onchange="AdminPage.ruxsatSaqla('${rol}','${amal}',this.checked,this)"
                style="width:17px;height:17px;accent-color:#3b82f6;cursor:pointer">`;
    };
    return AdminPage._AMALLAR.map(([amal, nom]) => `
      <tr>
        <td style="color:var(--text-dark)">${t(AdminPage._actionKey(amal))}</td>
        <td style="text-align:center">${katak('user', amal)}</td>
        <td style="text-align:center">${katak('admin', amal)}</td>
        <td style="text-align:center"><span style="color:#6d28d9;font-size:16px">✓</span></td>
      </tr>`).join('');
  },

  async ruxsatSaqla(rol, amal, ruxsat, el) {
    const nom = (AdminPage._AMALLAR.find(a => a[0] === amal) || [, amal])[1];
    const rolNomi = rol === 'user' ? 'Shifokor' : 'Viloyat admin';
    if (!confirm(t('admin.permissionConfirm', {
      role: rolNomi, permission: t(AdminPage._actionKey(amal)), action: t(ruxsat ? 'admin.enableAction' : 'admin.disableAction')
    }))) {
      if (el) el.checked = !ruxsat;
      return;
    }
    if (el) el.disabled = true;
    try {
      await DB.rolRuxsatSaqla(rol, amal, ruxsat);
      const r = AdminPage._ruxsatlar.find(x => x.rol === rol && x.amal === amal);
      if (r) r.ruxsat = ruxsat; else AdminPage._ruxsatlar.push({ rol, amal, ruxsat });
      showToast(t('admin.permissionChanged', { role: rolNomi, permission: nom, state: t(ruxsat ? 'admin.enabled' : 'admin.disabled') }), 'success');
    } catch (e) {
      if (el) el.checked = !ruxsat;
      showToast(t('common.errorPrefix', { error: e.message || t('validation.generic') }), 'error', 6000);
    } finally {
      if (el) el.disabled = false;
    }
  },

  async render() {
    const profile = await Profile.getCurrent();
    const isSuperAdmin = profile?.role === 'super_admin' && profile?.real_role !== 'rahbar';
    const isViloyatAdmin = profile?.role === 'admin';
    if (!isSuperAdmin && !isViloyatAdmin) {
      document.getElementById('app').innerHTML = `
        <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#ffffff">
          <div style="text-align:center">
            <div style="font-size:64px;margin-bottom:16px">🚫</div>
            <h2 style="color:var(--color-danger);font-size:22px;font-weight:700;margin-bottom:8px">Ruxsat yo'q</h2>
            <p style="color:var(--text-gray);margin:8px 0 24px">Bu sahifa faqat Administrator uchun</p>
            <button class="btn btn-ghost" onclick="Router.go('dashboard')">← Bosh sahifaga</button>
          </div>
        </div>`;
      return;
    }
    AdminPage._isSuperAdmin = isSuperAdmin;
    AdminPage._isViloyatAdmin = isViloyatAdmin;
    AdminPage._myViloyat = profile?.viloyat || '';
    // Galochka bilan boshqariladigan rol ruxsatlari (rol_ruxsatlari.sql).
    // Jadval hali yaratilmagan bo'lsa bo'sh qoladi va statik ko'rinish ishlaydi.
    AdminPage._ruxsatlar = await DB.rolRuxsatlari().catch(() => []);
    // «Nazorat yubora oladi» galochkasi — ruxsat berilgan shifokor va viloyat adminlari (faqat super admin ko'radi)
    AdminPage._nazoratSet = isSuperAdmin
      ? new Set(await DB.insultNazoratShifokorlar().catch(() => []))
      : null;

    if (!AdminPage._selViloyat) {
      AdminPage._selViloyat = Object.keys(APP_CONFIG.MUASSASALAR)[0] || '';
    }

    const user = await Auth.getUser();
    document.getElementById('app').innerHTML = Components.renderLayout(
      'admin', '⚙️ Admin Panel', 'Tizim boshqaruvi',
      `<div id="admin-content"><div style="display:flex;align-items:center;justify-content:center;padding:60px"><div class="spinner" style="width:32px;height:32px"></div></div></div>`,
      user
    );
    Components.startClock();
    await Promise.all([AdminPage._loadProfiles(), AdminPage._loadOverrides(), AdminPage._loadMuassasalar()]);
  },

  async _loadProfiles() {
    try {
      // Parallel: ro'yxat + haqiqiy son (RLS/limit dan mustaqil)
      const [profiles, countRes] = await Promise.all([
        Profile.listAll(),
        getSupabase().from('profiles').select('id', { count: 'exact', head: true })
      ]);
      AdminPage._profiles = profiles;
      AdminPage._totalCount = countRes.count ?? profiles.length;
      AdminPage.renderContent();
    } catch (err) {
      const inner = document.getElementById('admin-content');
      if (inner) inner.innerHTML = `<div class="empty-state"><div class="empty-state-title" style="color:var(--color-danger)">❌ ${esc(err.message)}</div></div>`;
    }
  },

  async _loadOverrides() {
    try {
      AdminPage._overrides = await MuassasaDB.getOverrides();
      MuassasaDB.applyToConfig(AdminPage._overrides);
    } catch(e) { /* table not yet created */ }
  },

  // Muassasalar ro'yxati "Muassasa imkoniyati" sahifasi bilan AYNI manbadan —
  // public.muassasalar jadvali. Ilgari bu tab faqat muassasa_overrides ustida
  // ishlardi, shu sababli ikki ekranda ro'yxat bir xil bo'lmasdi.
  async _loadMuassasalar() {
    try {
      AdminPage._muassasalar = await DB.getMuassasalarFiltered(null, null);
    } catch(e) { AdminPage._muassasalar = []; AdminPage._muassasaXato = e.message; }
  },

  // Yashirilganlar — muassasa_overrides dagi 'remove' yozuvlari
  _yashiringanSet() {
    return new Set(AdminPage._overrides
      .filter(o => o.action === 'remove')
      .map(o => (o.nomi || '').toLowerCase()));
  },

  renderContent() {
    const inner = document.getElementById('admin-content');
    if (!inner) return;
    const allTabs = [
      ['users', `👥 ${t('admin.tabUsers')}`],
      ['muassasalar', `🏥 ${t('admin.tabFacilities')}`],
      ['aholi', `👨‍👩‍👧 ${t('admin.tabPopulation')}`],
      ['audit', `🔍 ${t('admin.tabQuality')}`],
      ['duplikat', `👥 ${t('admin.tabDuplicates')}`],
      ['logs', `📋 ${t('admin.tabLogins')}`],
      ['xabarlar', `💬 ${t('admin.tabMessages')}`],
      ['nazorat', `🩺 ${t('admin.tabNazorat')}`]
    ];
    const visibleTabs = AdminPage._isViloyatAdmin
      ? allTabs.filter(([t]) => t === 'duplikat')
      : allTabs;
    if (AdminPage._isViloyatAdmin) AdminPage._activeTab = 'duplikat';
    inner.innerHTML = `
      <div class="animate-fadein">
        ${AdminPage._isViloyatAdmin ? `<div style="padding:10px 16px;background:rgba(37,99,235,0.1);border:1px solid rgba(37,99,235,0.2);border-radius:12px;margin-bottom:20px;font-size:13px;color:var(--primary-dark);font-weight:600">
          🛡 ${t('admin.regionalDuplicateManagement', {region: I18n.translateText(AdminPage._myViloyat || '')})}
        </div>` : ''}
        <div style="display:flex;gap:3px;margin-bottom:24px;background:var(--border-light);border-radius:14px;padding:5px;width:fit-content;max-width:100%;overflow-x:auto;border:1px solid var(--border)">
          ${visibleTabs.map(([t, label]) => `
            <button onclick="AdminPage.switchTab('${t}')" id="tab-btn-${t}"
              style="padding:9px 20px;border-radius:10px;border:none;cursor:pointer;font-size:13px;font-weight:700;transition:all 0.2s;display:flex;align-items:center;gap:6px;
              ${AdminPage._activeTab === t ? 'background:#ffffff;box-shadow:0 1px 3px rgba(15,23,42,0.08);color:var(--primary-dark)' : 'background:transparent;color:var(--text-gray);'}">
              ${label}${t === 'xabarlar' ? ' <span id="tab-unread-badge" style="display:none;background:#ef4444;color:white;font-size:12px;font-weight:800;border-radius:999px;padding:1px 6px;line-height:16px"></span>' : ''}
            </button>`).join('')}
        </div>
        <div id="admin-tab-content"></div>
      </div>`;
    AdminPage._renderTabContent();
    initIcons();
    AdminPage._loadTabUnreadBadge();
  },

  async _loadTabUnreadBadge() {
    try {
      const { count } = await getSupabase()
        .from('feedback')
        .select('id', { count: 'exact', head: true })
        .eq('o_qildi', false);
      const badge = document.getElementById('tab-unread-badge');
      if (!badge) return;
      if (count > 0) {
        badge.textContent = count;
        badge.style.display = 'inline-block';
      } else {
        badge.style.display = 'none';
      }
    } catch(e) { /* ignore */ }
  },

  switchTab(tab) {
    AdminPage._activeTab = tab;
    ['users','muassasalar','aholi','audit','duplikat','logs','xabarlar','nazorat'].forEach(t => {
      const btn = document.getElementById(`tab-btn-${t}`);
      if (!btn) return;
      btn.style.background = t === tab ? '#ffffff' : 'transparent';
      btn.style.color = t === tab ? '#1d4ed8' : '#64748b';
      btn.style.boxShadow = t === tab ? '0 1px 3px rgba(15,23,42,0.08)' : 'none';
    });
    AdminPage._renderTabContent();
  },

  _renderTabContent() {
    const el = document.getElementById('admin-tab-content');
    if (!el) return;
    if (AdminPage._activeTab === 'users') el.innerHTML = AdminPage._buildUsersTab();
    else if (AdminPage._activeTab === 'muassasalar') el.innerHTML = AdminPage._buildMuassasaTab();
    else if (AdminPage._activeTab === 'aholi') el.innerHTML = AdminPage._buildAholiTab();
    else if (AdminPage._activeTab === 'audit') el.innerHTML = AdminPage._buildAuditTab();
    else if (AdminPage._activeTab === 'duplikat') el.innerHTML = AdminPage._buildDupTab();
    else if (AdminPage._activeTab === 'logs') { el.innerHTML = '<div style="color:var(--text-gray);padding:32px;text-align:center">Yuklanmoqda...</div>'; AdminPage._loadLogs(); }
    else if (AdminPage._activeTab === 'xabarlar') { el.innerHTML = '<div style="color:var(--text-gray);padding:32px;text-align:center">Yuklanmoqda...</div>'; AdminPage._loadFeedback(); }
    else if (AdminPage._activeTab === 'nazorat') { el.innerHTML = '<div style="color:var(--text-gray);padding:32px;text-align:center">Yuklanmoqda...</div>'; AdminPage._loadNazoratHisobot(); }
    initIcons();
  },

  // ==================== INSULT NAZORAT HISOBOTI (faqat super admin) ====================

  async _loadNazoratHisobot() {
    const el = document.getElementById('admin-tab-content');
    if (!AdminPage._isSuperAdmin) { if (el) el.innerHTML = ''; return; }
    try {
      const data = await DB.insultNazoratHisobot();
      AdminPage._nazoratHisobot = data?.shifokorlar || [];
    } catch (e) {
      if (el && AdminPage._activeTab === 'nazorat') {
        el.innerHTML = `<div style="padding:24px;color:var(--color-danger);text-align:center">${esc(t('admin.nh.loadError', { error: e.message || '' }))}</div>`;
      }
      return;
    }
    if (!AdminPage._nazoratOchiq) AdminPage._nazoratOchiq = new Set();
    if (AdminPage._activeTab === 'nazorat' && el) el.innerHTML = AdminPage._buildNazoratTab();
  },

  _nazoratOchKop(id) {
    if (!AdminPage._nazoratOchiq) AdminPage._nazoratOchiq = new Set();
    if (AdminPage._nazoratOchiq.has(id)) AdminPage._nazoratOchiq.delete(id); else AdminPage._nazoratOchiq.add(id);
    const el = document.getElementById('admin-tab-content');
    if (el) el.innerHTML = AdminPage._buildNazoratTab();
  },

  _nazoratSana(v) {
    if (!v) return '—';
    const s = String(v).slice(0, 10).split('-');
    return s.length === 3 ? `${s[2]}.${s[1]}.${s[0]}` : esc(String(v));
  },

  _buildNazoratTab() {
    const list = AdminPage._nazoratHisobot || [];
    const ochiq = AdminPage._nazoratOchiq || new Set();
    const jamiFaol = list.reduce((a, s) => a + (s.nazoratda || 0), 0);
    const jamiChiq = list.reduce((a, s) => a + (s.chiqarilgan || 0), 0);
    const belgi = (ha) => ha
      ? `<span style="color:#16a34a;font-weight:700">${esc(t('admin.nh.yes'))}</span>`
      : `<span style="color:var(--text-gray)">${esc(t('admin.nh.no'))}</span>`;
    const bemorJadval = (s) => `
      <tr><td colspan="8" style="background:var(--border-light);padding:8px 12px">
        <table class="data-table" style="font-size:12px;background:#fff">
          <thead><tr>
            <th>#</th><th>${esc(t('admin.nh.patient'))}</th><th>KT</th><th>${esc(t('admin.nh.sent'))}</th>
            <th>${esc(t('admin.nh.patientTg'))}</th><th>${esc(t('admin.nh.nextVisit'))}</th><th>${esc(t('admin.nh.status'))}</th>
          </tr></thead>
          <tbody>${s.bemorlar.map((b, i) => `
            <tr style="cursor:pointer" data-kt="${esc(b.kt_no || '')}" data-id="${esc(b.id)}"
                onclick="Router.go('bemor-karta', { kt_no: this.dataset.kt, type: 'insult', id: this.dataset.id })">
              <td>${i + 1}</td>
              <td style="font-weight:600">${esc(b.fio || '—')}</td>
              <td>${esc(b.kt_no || '—')}</td>
              <td>${AdminPage._nazoratSana(b.yuborilgan_vaqt)}</td>
              <td>${b.bog_langan ? `<span style="color:#16a34a">${esc(t('admin.nh.linked'))}</span>` : `<span style="color:#d97706">${esc(t('admin.nh.notLinked'))}</span>`}</td>
              <td>${AdminPage._nazoratSana(b.keyingi_tashrif)}</td>
              <td>${b.nazorat_tugadi
                ? `<span style="color:var(--text-gray)">${esc(t('admin.nh.removed'))} (${AdminPage._nazoratSana(b.nazorat_tugadi)})</span>`
                : `<span style="color:#16a34a;font-weight:700">${esc(t('admin.nh.active'))}</span>`}</td>
            </tr>`).join('')}</tbody>
        </table>
      </td></tr>`;
    return `
      <div class="card" style="padding:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <div style="font-size:15px;font-weight:800">${esc(t('admin.nh.title'))}</div>
            <div style="font-size:12px;color:var(--text-gray);margin-top:2px">${esc(t('admin.nh.total', { doctors: list.length, active: jamiFaol, removed: jamiChiq }))}</div>
          </div>
          <button class="btn btn-ghost" style="font-size:12px" onclick="AdminPage._renderTabContent()">↻ ${esc(t('admin.nh.refresh'))}</button>
        </div>
        ${list.length === 0
          ? `<div style="padding:32px;text-align:center;color:var(--text-gray)">${esc(t('admin.nh.none'))}</div>`
          : `<div style="overflow-x:auto"><table class="data-table">
              <thead><tr>
                <th>#</th><th>${esc(t('admin.nh.doctor'))}</th><th>${esc(t('admin.nh.facility'))}</th>
                <th style="text-align:center">${esc(t('admin.nh.active'))}</th><th style="text-align:center">${esc(t('admin.nh.removed'))}</th>
                <th style="text-align:center">${esc(t('admin.nh.permission'))}</th><th style="text-align:center">${esc(t('admin.nh.telegram'))}</th><th></th>
              </tr></thead>
              <tbody>${list.map((s, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td style="font-weight:600">${esc(s.fio || t('admin.nh.unknown'))}</td>
                  <td style="font-size:12px">${esc(s.muassasa ? I18n.facilityName(s.muassasa) : '—')}${s.viloyat ? `<div style="color:var(--text-gray);font-size:11px">${esc(s.viloyat)}</div>` : ''}</td>
                  <td style="text-align:center;font-weight:800;color:#16a34a">${s.nazoratda || 0}</td>
                  <td style="text-align:center;color:var(--text-gray)">${s.chiqarilgan || 0}</td>
                  <td style="text-align:center">${belgi(s.ruxsat || (AdminPage._profiles || []).some(p => p.id === s.id && p.role === 'super_admin'))}</td>
                  <td style="text-align:center">${belgi(s.telegram)}</td>
                  <td>${(s.bemorlar || []).length
                    ? `<button class="btn btn-ghost" style="font-size:12px;white-space:nowrap" data-id="${esc(s.id)}"
                        onclick="AdminPage._nazoratOchKop(this.dataset.id)">${esc(ochiq.has(s.id) ? t('admin.nh.hide') : t('admin.nh.show') + ' (' + s.bemorlar.length + ')')}</button>`
                    : ''}</td>
                </tr>
                ${ochiq.has(s.id) && (s.bemorlar || []).length ? bemorJadval(s) : ''}`).join('')}
              </tbody>
            </table></div>`}
      </div>`;
  },

  // ==================== USERS TAB ====================

  getFiltered() {
    let list = AdminPage._profiles;
    if (AdminPage._search) {
      const q = AdminPage._search.toLowerCase();
      list = list.filter(p =>
        (p.email||'').toLowerCase().includes(q) ||
        (p.full_name||'').toLowerCase().includes(q) ||
        (p.fio||'').toLowerCase().includes(q) ||
        (p.viloyat||'').toLowerCase().includes(q)
      );
    }
    if (AdminPage._filterRole) list = list.filter(p => p.role === AdminPage._filterRole);
    if (AdminPage._filterViloyat) list = list.filter(p => p.viloyat === AdminPage._filterViloyat);
    if (AdminPage._filterMuassasa) {
      list = AdminPage._filterMuassasa === '__yoq__'
        ? list.filter(p => !p.muassasa)
        : list.filter(p => p.muassasa === AdminPage._filterMuassasa);
    }
    return list;
  },

  // Filtr ro'yxatlari faqat HAQIQATDA mavjud qiymatlardan quriladi —
  // bo'sh variantni tanlab qo'yish mumkin bo'lmasligi uchun.
  // Viloyat tanlanganda muassasa ro'yxati o'sha viloyat bilan cheklanadi.
  _viloyatOptions() {
    const cnt = {};
    AdminPage._profiles.forEach(p => { if (p.viloyat) cnt[p.viloyat] = (cnt[p.viloyat] || 0) + 1; });
    const list = Object.keys(cnt).sort((a, b) => a.localeCompare(b, 'uz'));
    const yoq = AdminPage._profiles.filter(p => !p.viloyat).length;
    return `<option value="">${t('admin.allRegions')} (${AdminPage._profiles.length})</option>` +
      list.map(v => `<option value="${esc(v)}" ${AdminPage._filterViloyat === v ? 'selected' : ''}
        >${esc(v)} — ${cnt[v]}</option>`).join('') +
      (yoq ? `<option value="" disabled>${t('admin.withoutRegion')}: ${yoq}</option>` : '');
  },

  _muassasaOptions() {
    const vil = AdminPage._filterViloyat;
    const baza = vil ? AdminPage._profiles.filter(p => p.viloyat === vil) : AdminPage._profiles;
    const cnt = {};
    baza.forEach(p => { if (p.muassasa) cnt[p.muassasa] = (cnt[p.muassasa] || 0) + 1; });
    const list = Object.keys(cnt).sort((a, b) => a.localeCompare(b, 'uz'));
    const yoq = baza.filter(p => !p.muassasa).length;
    return `<option value="">${t('admin.allFacilities')} (${baza.length})</option>` +
      list.map(m => `<option value="${esc(m)}" ${AdminPage._filterMuassasa === m ? 'selected' : ''}
        >${esc(I18n.facilityName(m))} — ${cnt[m]}</option>`).join('') +
      (yoq ? `<option value="__yoq__" ${AdminPage._filterMuassasa === '__yoq__' ? 'selected' : ''}
        >⚠ ${t('admin.unset')} — ${yoq}</option>` : '');
  },

  // Viloyat almashganda muassasa ro'yxati qayta quriladi.
  // Butun sarlavha emas, faqat shu select yangilanadi — qidiruv maydonidagi
  // kursor joyida qolsin.
  _onViloyatFilter(v) {
    AdminPage._filterViloyat = v;
    AdminPage._filterMuassasa = '';
    const sel = document.getElementById('admin-mua-filter');
    if (sel) sel.innerHTML = AdminPage._muassasaOptions();
    AdminPage._renderTable();
  },

  _filtrTozala() {
    AdminPage._search = '';
    AdminPage._filterRole = '';
    AdminPage._filterViloyat = '';
    AdminPage._filterMuassasa = '';
    AdminPage.renderContent();
  },

  _buildUsersTab() {
    const all = AdminPage._profiles;
    const filtered = AdminPage.getFiltered();
    const superCnt = all.filter(p => p.role === 'super_admin').length;
    const adminCnt = all.filter(p => p.role === 'admin').length;
    const userCnt  = all.filter(p => p.role === 'user').length;
    const vilMap = {};
    all.forEach(p => { if (p.viloyat) vilMap[p.viloyat] = (vilMap[p.viloyat]||0) + 1; });
    const topVil = Object.entries(vilMap).sort((a,b)=>b[1]-a[1]);

    // Viloyat bo'yicha config dagi muassasalar soni
    const topMuassasa = Object.entries(APP_CONFIG.MUASSASALAR)
      .map(([vil, list]) => [vil, list.length])
      .sort((a,b) => b[1]-a[1]);

    return `
      <div class="stat-grid" style="margin-bottom:20px;grid-template-columns:repeat(4,1fr)">
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(59,130,246,0.15);color:var(--primary-dark)">${icon('users',24)}</div>
          <div><div class="stat-value">${AdminPage._totalCount ?? all.length}</div><div class="stat-label">${t('admin.totalUsers')}</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(139,92,246,0.15);color:#6d28d9">${icon('crown',24)}</div>
          <div><div class="stat-value">${superCnt}</div><div class="stat-label">${t('admin.superAdmins')}</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(14,165,233,0.15);color:#0369a1">${icon('shield',24)}</div>
          <div><div class="stat-value">${adminCnt}</div><div class="stat-label">${t('admin.regionalAdmins')}</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(16,185,129,0.15);color:var(--color-success-dark)">${icon('user-check',24)}</div>
          <div><div class="stat-value">${userCnt}</div><div class="stat-label">${t('admin.doctors')}</div></div>
        </div>
      </div>

      <div class="card mb-5">
        <div class="card-header"><span class="card-title">${icon('info',16)} ${t('admin.roleRights')}</span></div>
        <div style="overflow-x:auto;padding:0 16px 16px">
          <table class="data-table" style="font-size:12px">
            <thead><tr>
              <th>${t('admin.capability')}</th>
              <th style="text-align:center">${t('admin.doctorIcon')}</th>
              <th style="text-align:center">${t('admin.regionIcon')}</th>
              <th style="text-align:center">${t('admin.superIcon')}</th>
            </tr></thead>
            <tbody>
              ${AdminPage._ruxsatQatorlari()}
              ${[
                [t('admin.viewOwnRegion'), true, true, true],
                [t('admin.viewAllRegions'), false, false, true],
                [t('admin.manageUsers'), false, false, true],
                [t('admin.manageFacilities'), false, false, true],
              ].map(([label, u, a, s]) => `<tr>
                <td style="color:var(--text-gray)">${label}</td>
                <td style="text-align:center">${u?'<span style="color:var(--color-success-dark);font-size:16px">✓</span>':'<span style="color:var(--slate-600)">—</span>'}</td>
                <td style="text-align:center">${a?'<span style="color:#0369a1;font-size:16px">✓</span>':'<span style="color:var(--slate-600)">—</span>'}</td>
                <td style="text-align:center">${s?'<span style="color:#6d28d9;font-size:16px">✓</span>':'<span style="color:var(--slate-600)">—</span>'}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 240px;gap:20px;align-items:start">
        <div class="card" style="min-width:0;overflow:hidden">
          <div class="card-header" style="flex-wrap:wrap;gap:8px">
            <span class="card-title">${icon('users',16)} ${t('admin.usersList')}</span>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <input id="admin-search" type="text" placeholder="${t('common.search')}..." value="${AdminPage._search}"
                oninput="AdminPage._search=this.value;AdminPage._renderTable()"
                class="form-input" style="width:150px;padding:6px 12px;font-size:12px"/>
              <select id="admin-role-filter" onchange="AdminPage._filterRole=this.value;AdminPage._renderTable()"
                class="form-input" style="width:130px;padding:6px 10px;font-size:12px">
                <option value="" ${!AdminPage._filterRole?'selected':''}>${t('admin.allRoles')}</option>
                <option value="super_admin" ${AdminPage._filterRole==='super_admin'?'selected':''}>👑 ${t('roles.super_admin')}</option>
                <option value="admin" ${AdminPage._filterRole==='admin'?'selected':''}>🛡 ${t('roles.admin')}</option>
                <option value="rahbar" ${AdminPage._filterRole==='rahbar'?'selected':''}>👁 ${t('roles.rahbar')}</option>
                <option value="user" ${AdminPage._filterRole==='user'?'selected':''}>👤 ${t('roles.doctor')}</option>
              </select>
              <select id="admin-vil-filter" onchange="AdminPage._onViloyatFilter(this.value)"
                class="form-input" style="width:170px;padding:6px 10px;font-size:12px"
                title="${t('admin.regionFilter')}">${AdminPage._viloyatOptions()}</select>
              <select id="admin-mua-filter" onchange="AdminPage._filterMuassasa=this.value;AdminPage._renderTable()"
                class="form-input" style="width:210px;padding:6px 10px;font-size:12px"
                title="${t('admin.institutionFilter')}">${AdminPage._muassasaOptions()}</select>
              <button class="btn btn-ghost btn-sm" onclick="AdminPage._filtrTozala()"
                style="color:var(--color-danger)">${icon('x',14)} ${t('common.clear')}</button>
              <button class="btn btn-ghost btn-sm" onclick="AdminPage._loadProfiles()">${icon('refresh-cw',14)} ${t('common.refresh')}</button>
            </div>
          </div>
          <div style="overflow-x:auto" id="admin-table-wrap">${AdminPage._buildTable()}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:16px;width:260px;position:sticky;top:16px">

          <!-- Viloyatlar -->
          <div class="card">
            <div class="card-header"><span class="card-title">${icon('map',14)} ${t('admin.byRegion')}</span></div>
            <div style="padding:4px 0;max-height:35vh;overflow-y:auto">
              ${topVil.length ? topVil.map(([v,cnt]) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border)">
                  <span style="font-size:12px;color:var(--text-dark);font-weight:600;flex:1;margin-right:8px">${v}</span>
                  <span style="font-size:12px;font-weight:700;color:var(--primary);background:rgba(37,99,235,0.1);padding:2px 8px;border-radius:20px;white-space:nowrap">${cnt}</span>
                </div>`).join('')
              : `<p style="color:var(--text-gray);font-size:12px;text-align:center;padding:16px">${t('admin.noRegions')}</p>`}
            </div>
          </div>

          <!-- Viloyat muassasalari soni -->
          <div class="card">
            <div class="card-header">
              <span class="card-title">${icon('building-2',14)} ${t('admin.facilitiesByRegion')}</span>
              <span style="font-size:12px;color:var(--text-gray)">${t('common.total')} ${topMuassasa.reduce((s,[,c])=>s+c,0)}</span>
            </div>
            <div style="padding:4px 0;max-height:35vh;overflow-y:auto">
              ${topMuassasa.map(([vil, cnt]) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 12px;border-bottom:1px solid var(--border)">
                  <span style="font-size:12px;color:var(--text-dark);font-weight:600;flex:1;margin-right:8px">${vil}</span>
                  <span style="font-size:12px;font-weight:700;color:var(--color-success);background:rgba(22,163,74,0.1);padding:2px 8px;border-radius:20px;white-space:nowrap;flex-shrink:0">${cnt}</span>
                </div>`).join('')}
            </div>
          </div>

        </div>
      </div>`;
  },

  _buildTable() {
    const filtered = AdminPage.getFiltered();
    const perPage = AdminPage._usersPerPage;
    const page = AdminPage._usersPage || 1;
    const total = filtered.length;
    const totalPages = Math.ceil(total / perPage) || 1;
    const from = (page - 1) * perPage;
    const pageList = filtered.slice(from, from + perPage);

    const paginationHtml = totalPages > 1 ? `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-top:1px solid rgba(99,118,158,0.15);flex-wrap:wrap;gap:8px">
        <span style="font-size:12px;color:var(--text-gray)">
          <b style="color:var(--text-dark)">${from+1}–${Math.min(from+perPage,total)}</b> / ${t('common.total').toLowerCase()} <b style="color:var(--text-dark)">${total}</b>
        </span>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button onclick="AdminPage._goUsersPage(1)" ${page===1?'disabled':''} style="padding:4px 10px;border-radius:7px;border:1px solid rgba(99,118,158,0.2);background:${page===1?'transparent':'rgba(37,99,235,0.15)'};color:${page===1?'#475569':'#1d4ed8'};font-size:12px;cursor:${page===1?'default':'pointer'}">«</button>
          <button onclick="AdminPage._goUsersPage(${page-1})" ${page===1?'disabled':''} style="padding:4px 10px;border-radius:7px;border:1px solid rgba(99,118,158,0.2);background:${page===1?'transparent':'rgba(37,99,235,0.15)'};color:${page===1?'#475569':'#1d4ed8'};font-size:12px;cursor:${page===1?'default':'pointer'}">‹</button>
          ${Array.from({length:Math.min(5,totalPages)},(_,i)=>{
            let p2 = page <= 3 ? i+1 : page >= totalPages-2 ? totalPages-4+i : page-2+i;
            p2 = Math.max(1,Math.min(totalPages,p2));
            return `<button onclick="AdminPage._goUsersPage(${p2})" style="padding:4px 10px;border-radius:7px;border:1px solid rgba(99,118,158,0.2);background:${p2===page?'#2563eb':'rgba(37,99,235,0.1)'};color:${p2===page?'#fff':'#64748b'};font-size:12px;font-weight:${p2===page?'700':'400'};cursor:pointer">${p2}</button>`;
          }).join('')}
          <button onclick="AdminPage._goUsersPage(${page+1})" ${page===totalPages?'disabled':''} style="padding:4px 10px;border-radius:7px;border:1px solid rgba(99,118,158,0.2);background:${page===totalPages?'transparent':'rgba(37,99,235,0.15)'};color:${page===totalPages?'#475569':'#1d4ed8'};font-size:12px;cursor:${page===totalPages?'default':'pointer'}">›</button>
          <button onclick="AdminPage._goUsersPage(${totalPages})" ${page===totalPages?'disabled':''} style="padding:4px 10px;border-radius:7px;border:1px solid rgba(99,118,158,0.2);background:${page===totalPages?'transparent':'rgba(37,99,235,0.15)'};color:${page===totalPages?'#475569':'#1d4ed8'};font-size:12px;cursor:${page===totalPages?'default':'pointer'}">»</button>
        </div>
      </div>` : '';

    // Filtr qo'llanganda nechta yozuv qolganini ko'rsatish — sahifalash
    // chizig'i faqat 1 dan ortiq sahifada chiqadi, shuning uchun alohida
    const faol = [
      AdminPage._filterViloyat && `viloyat: ${AdminPage._filterViloyat}`,
      AdminPage._filterMuassasa === '__yoq__' ? 'muassasa belgilanmagan'
        : AdminPage._filterMuassasa && `muassasa: ${AdminPage._filterMuassasa}`,
      AdminPage._filterRole && `rol: ${AdminPage._filterRole}`,
      AdminPage._search && `qidiruv: "${AdminPage._search}"`
    ].filter(Boolean);
    const jamiChiziq = `
      <div style="padding:8px 16px;font-size:12px;color:var(--text-gray);border-bottom:1px solid var(--border);
                  background:${faol.length ? '#eff6ff' : 'transparent'}">
        ${t('admin.foundUsers').replace('{count}', `<b style="color:var(--text-dark)">${total}</b>`)}
        ${faol.length ? `<span style="color:var(--primary-dark)"> · ${esc(faol.join(' · '))}</span>` : ''}
      </div>`;

    return `${jamiChiziq}<table class="data-table">
      <thead><tr>
        <th>#</th><th>Email</th><th>${t('common.fullName')}</th><th>${t('admin.roleLabel')}</th>
        <th>${t('admin.regionFacility')}</th><th>${t('admin.registeredDate')}</th>
        ${AdminPage._nazoratSet ? `<th>${t('admin.nazoratCol')}</th>` : ''}
        <th style="min-width:300px">${t('common.actions')}</th>
      </tr></thead>
      <tbody>
        ${pageList.length
          ? pageList.map((p,i) => AdminPage.renderRow(p, from+i+1)).join('')
          : `<tr><td colspan="${AdminPage._nazoratSet ? 8 : 7}" style="text-align:center;padding:40px;color:var(--text-gray)">${icon('inbox',24)}<br><span style="font-size:13px">${t('admin.noUsers')}</span></td></tr>`}
      </tbody>
    </table>${paginationHtml}`;
  },

  _renderTable() {
    AdminPage._usersPage = 1;
    const wrap = document.getElementById('admin-table-wrap');
    if (wrap) { wrap.innerHTML = AdminPage._buildTable(); initIcons(); }
  },

  _goUsersPage(page) {
    AdminPage._usersPage = page;
    const wrap = document.getElementById('admin-table-wrap');
    if (wrap) { wrap.innerHTML = AdminPage._buildTable(); initIcons(); }
  },

  renderRow(p, num) {
    const isSA = p.role === 'super_admin';
    const isPending = p.role === 'pending';
    const isMain = (p.email||'').toLowerCase() === 'abdulahatov77@gmail.com';
    const canManageRole = AdminPage._isSuperAdmin && !isMain;
    const roleBadge = isSA
      ? `<span class="badge" style="background:rgba(139,92,246,0.2);color:#6d28d9;border:1px solid rgba(139,92,246,0.3)">${icon('crown',12)} Super Admin</span>`
      : isPending
      ? `<span class="badge" style="background:rgba(245,158,11,0.15);color:var(--color-warning-dark);border:1px solid rgba(245,158,11,0.3)">${icon('clock',12)} Tasdiq kutilmoqda</span>`
      : p.role === 'admin'
      ? `<span class="badge" style="background:rgba(14,165,233,0.15);color:#0369a1;border:1px solid rgba(14,165,233,0.3)">${icon('shield',12)} Viloyat Admin</span>`
      : p.role === 'rahbar'
      ? `<span class="badge" style="background:rgba(234,179,8,0.15);color:#a16207;border:1px solid rgba(234,179,8,0.3)">${icon('eye',12)} Rahbar</span>`
      : `<span class="badge badge-blue">${icon('user',12)} Shifokor</span>`;
    const vilOpts = ['', ...APP_CONFIG.VILOYATLAR]
      .map(v => `<option value="${v}" ${p.viloyat===v?'selected':''}>${v||'— Tanlang —'}</option>`).join('');
    // Muassasa — "Qabul kutilmoqda" ro'yxati aynan shu maydon bo'yicha aniqlanadi
    const muaList = p.viloyat ? (APP_CONFIG.MUASSASALAR[p.viloyat] || []) : [];
    const muaOpts = ['', ...muaList]
      .map(m => `<option value="${esc(m)}" ${p.muassasa===m?'selected':''}>${esc(I18n.facilityName(m))||'— Muassasa —'}</option>`).join('');
    return `<tr>
      <td style="color:var(--text-gray);font-size:12px">${num}</td>
      <td style="font-weight:600;font-size:12px;color:var(--text-dark)">${p.email||'—'}${isMain?'<span style="font-size:12px;background:rgba(139,92,246,0.15);color:#6d28d9;padding:1px 6px;border-radius:10px;margin-left:4px">Asosiy</span>':''}</td>
      <td style="font-size:12px;color:var(--text-dark);font-weight:600">${p.fio||p.full_name||'—'}</td>
      <td>${roleBadge}</td>
      <td style="font-size:12px;color:var(--slate-800);font-weight:600">
        ${p.viloyat||'<span style="color:var(--text-gray)">Belgilanmagan</span>'}
        <div style="font-size:12px;font-weight:500;color:${p.muassasa?'#475569':'#f59e0b'};margin-top:2px">
          ${p.muassasa ? esc(I18n.facilityName(p.muassasa)) : '⚠ muassasa yo\'q'}
        </div>
      </td>
      <td style="font-size:12px;color:var(--slate-600)">${p.created_at?new Date(p.created_at).toLocaleDateString('uz-UZ',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',year:'numeric'}):'—'}</td>
      ${AdminPage._nazoratSet ? `<td style="font-size:12px;white-space:nowrap">${p.role === 'user' || p.role === 'admin'
        ? `<label style="display:flex;align-items:center;gap:6px;cursor:pointer">
             <input type="checkbox" ${AdminPage._nazoratSet.has(p.id) ? 'checked' : ''}
               onchange="AdminPage.nazoratRuxsat('${p.id}',this.checked,this)">
             <span>${t('admin.nazoratCan')}</span></label>`
        : '<span style="color:var(--text-gray)">—</span>'}</td>` : ''}
      <td>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <select id="role-${p.id}" onchange="AdminPage.changeRole('${p.id}',this.value)"
            style="background:#ffffff;border:1px solid rgba(99,118,158,0.2);border-radius:8px;padding:5px 8px;color:var(--text-dark);font-size:12px;cursor:pointer"
            ${canManageRole ? '' : `disabled title="${t('admin.roleChangeRestricted')}"`}>
            <option value="pending" ${p.role==='pending'?'selected':''} disabled>${t('admin.pendingApproval')}</option>
            <option value="user" ${p.role==='user'?'selected':''}>👤 ${t('roles.doctor')}</option>
            <option value="admin" ${p.role==='admin'?'selected':''}>🛡 ${t('roles.admin')}</option>
            <option value="rahbar" ${p.role==='rahbar'?'selected':''}>👁 ${t('roles.rahbar')}</option>
            <option value="super_admin" ${p.role==='super_admin'?'selected':''}>👑 ${t('roles.super_admin')}</option>
          </select>
          <select id="vil-${p.id}" onchange="AdminPage.changeViloyat('${p.id}',this.value)"
            style="background:#ffffff;border:1px solid rgba(99,118,158,0.2);border-radius:8px;padding:5px 8px;color:var(--text-dark);font-size:12px;cursor:pointer"
            ${isSA?'disabled':''}>
            ${vilOpts}
          </select>
          <select id="mua-${p.id}" onchange="AdminPage.changeMuassasa('${p.id}',this.value)"
            title="${t('admin.institutionPendingTitle')}"
            style="background:#ffffff;border:1px solid rgba(99,118,158,0.2);border-radius:8px;padding:5px 8px;color:var(--text-dark);font-size:12px;cursor:pointer;max-width:190px"
            ${(isSA || !p.viloyat) ? 'disabled' : ''}>
            ${muaOpts}
          </select>
          ${isPending ? `<button onclick="AdminPage.approveUser('${p.id}')"
            title="${t('admin.approveDoctorTitle')}"
            style="background:rgba(34,197,94,0.12);border:1px solid rgba(34,197,94,0.3);border-radius:8px;padding:5px 9px;color:var(--color-success);font-size:12px;font-weight:700;cursor:pointer">${icon('check',13)} Tasdiqlash</button>` : ''}
          <button onclick="AdminPage.sendPasswordReset('${(p.email||'').replace(/'/g,"\\'")}')"
            title="${t('admin.sendResetTitle')}"
            style="background:rgba(59,130,246,0.1);border:1px solid rgba(59,130,246,0.2);border-radius:8px;padding:5px 8px;color:var(--primary-dark);font-size:12px;cursor:pointer">${icon('key',13)}</button>
          <button onclick="AdminPage.deleteUser('${p.id}','${(p.email||'').replace(/'/g,"\\'")}','${p.role||''}')"
            style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);border-radius:8px;padding:5px 8px;color:var(--color-danger);font-size:12px;cursor:pointer"
            ${isMain?'disabled':''}>${icon('trash-2',13)}</button>
        </div>
      </td>
    </tr>`;
  },

  async nazoratRuxsat(userId, ruxsat, el) {
    if (!AdminPage._isSuperAdmin || !AdminPage._nazoratSet) return;
    if (el) el.disabled = true;
    const p = AdminPage._profiles.find(x => x.id === userId);
    const nom = p?.fio || p?.full_name || p?.email || '';
    try {
      await DB.insultNazoratRuxsatSaqla(userId, ruxsat);
      if (ruxsat) AdminPage._nazoratSet.add(userId); else AdminPage._nazoratSet.delete(userId);
      showToast(t(ruxsat ? 'admin.nazoratOn' : 'admin.nazoratOff', { name: nom }), 'success');
    } catch (err) {
      showToast('❌ ' + err.message, 'error');
      if (el) el.checked = !ruxsat;
    } finally {
      if (el) el.disabled = false;
    }
  },

  async changeRole(userId, role) {
    if (!AdminPage._isSuperAdmin) {
      showToast(`❌ ${t('admin.roleChangeRestricted')}`, 'error');
      AdminPage._renderTable();
      return;
    }
    const allowedRoles = ['pending', 'user', 'admin', 'rahbar', 'super_admin'];
    if (!allowedRoles.includes(role)) {
      showToast(t('admin.invalidRole'), 'error');
      AdminPage._renderTable();
      return;
    }
    try {
      await Profile.setRole(userId, role);
      const roleLabel = role === 'rahbar' ? "Rahbar (faqat ko'rish)" : role;
      showToast(t('admin.roleChanged', { role: roleLabel }), 'success');
      const idx = AdminPage._profiles.findIndex(p => p.id === userId);
      if (idx !== -1) AdminPage._profiles[idx].role = role;
      AdminPage._renderTable();
    } catch (err) { showToast('❌ ' + err.message, 'error'); }
  },

  async approveUser(userId) {
    try {
      await Profile.setRole(userId, 'user');
      const idx = AdminPage._profiles.findIndex(p => p.id === userId);
      if (idx !== -1) AdminPage._profiles[idx].role = 'user';
      showToast(t('admin.accountApproved'), 'success');
      AdminPage._renderTable();
    } catch (err) { showToast('❌ ' + err.message, 'error'); }
  },

  async changeViloyat(userId, viloyat) {
    try {
      await Profile.setViloyat(userId, viloyat);
      showToast(t('admin.regionChanged'), 'success');
      const idx = AdminPage._profiles.findIndex(p => p.id === userId);
      if (idx !== -1) {
        AdminPage._profiles[idx].viloyat = viloyat;
        // Viloyat o'zgarsa eski muassasa mos kelmay qoladi — tozalaymiz
        if (AdminPage._profiles[idx].muassasa) {
          const list = APP_CONFIG.MUASSASALAR[viloyat] || [];
          if (!list.includes(AdminPage._profiles[idx].muassasa)) {
            await Profile.setMuassasa(userId, null).catch(() => {});
            AdminPage._profiles[idx].muassasa = null;
          }
        }
      }
      AdminPage._renderTable();
    } catch (err) { showToast('❌ ' + err.message, 'error'); }
  },

  async changeMuassasa(userId, muassasa) {
    try {
      await Profile.setMuassasa(userId, muassasa || null);
      showToast(muassasa ? `✅ Muassasa belgilandi` : `Muassasa tozalandi`, 'success');
      const idx = AdminPage._profiles.findIndex(p => p.id === userId);
      if (idx !== -1) AdminPage._profiles[idx].muassasa = muassasa || null;
      AdminPage._renderTable();
    } catch (err) { showToast('❌ ' + err.message, 'error'); }
  },

  async sendPasswordReset(email) {
    if (!confirm(t('admin.resetConfirm', { email }))) return;
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + '/'
      });
      if (error) throw error;
      showToast(t('admin.resetSent', { email }), 'success');
    } catch (err) { showToast('❌ ' + err.message, 'error'); }
  },

  async deleteUser(userId, email, role) {
    if (role === 'super_admin') { showToast(t('admin.superAdminDeleteBlocked'), 'warning'); return; }
    if (!confirm(t('admin.userDeleteConfirm', { email }))) return;
    try {
      await Profile.deleteProfile(userId);
      showToast(t('admin.deletedValue', { value: email }), 'success');
      AdminPage._profiles = AdminPage._profiles.filter(p => p.id !== userId);
      AdminPage._renderTabContent();
    } catch (err) { showToast('❌ ' + err.message, 'error'); }
  },

  // ==================== MUASSASALAR TAB ====================

  // Muassasa ro'yxati public.muassasalar jadvalidan — "Muassasa imkoniyati"
  // sahifasi bilan bir xil manba. Qo'shish/o'chirish ham o'sha RPC'lar orqali.
  _buildMuassasaTab() {
    const viloyatlar = Object.keys(APP_CONFIG._MUASSASALAR_BASE || APP_CONFIG.MUASSASALAR);
    const sel = AdminPage._selViloyat || viloyatlar[0] || '';

    if (AdminPage._muassasaXato) {
      return `<div class="card" style="padding:24px;text-align:center;color:var(--color-danger)">
        ${t('admin.facilityLoadError', { error: esc(AdminPage._muassasaXato) })}<br>
        <span style="font-size:12px;color:var(--text-gray)">${t('admin.facilitySetupHelp')}</span></div>`;
    }

    const yashirin = AdminPage._yashiringanSet();
    const barchasi = AdminPage._muassasalar.filter(m => m.viloyat === sel)
      .sort((a, b) => (a.nomi || '').localeCompare(b.nomi || '', 'uz'));
    const faol   = barchasi.filter(m => !yashirin.has((m.nomi || '').toLowerCase()));
    const berkit = barchasi.filter(m =>  yashirin.has((m.nomi || '').toLowerCase()));

    // Config'da bor, lekin jadvalda yo'q — bemor formasida chiqadi, hisobotda
    // "bosqichsiz" bo'lib qoladi. Bu farqni ko'rsatib, tuzatish taklif qilinadi.
    const jadvalNomlari = new Set(AdminPage._muassasalar.map(m => (m.nomi || '').toLowerCase()));
    const yetishmagan = ((APP_CONFIG.MUASSASALAR)[sel] || [])
      .filter(n => !jadvalNomlari.has((n || '').toLowerCase()));

    const chip = (m, isYashirin) => `
      <div style="display:inline-flex;align-items:center;gap:6px;border-radius:20px;padding:5px 8px 5px 12px;
        background:${isYashirin ? 'rgba(148,163,184,0.12)' : '#ffffff'};
        border:1px solid ${isYashirin ? 'rgba(148,163,184,0.3)' : '#dbe3ee'}">
        <span style="font-size:13px;color:${isYashirin ? '#64748b' : '#334155'};
          ${isYashirin ? 'text-decoration:line-through' : ''}">${esc(I18n.facilityName(m.nomi))}</span>
              ${m.mskt_bor ? `<span title="${t('capabilities.msctAvailable')}" style="font-size:12px;font-weight:700;color:var(--primary-dark)">KT</span>` : ''}
              ${m.angiografiya_bor ? `<span title="${t('capabilities.angioAvailable')}" style="font-size:12px;font-weight:700;color:#6d28d9">AG</span>` : ''}
        <button onclick="AdminPage.muassasaYashir(${m.id}, ${isYashirin ? 'false' : 'true'})"
                    title="${isYashirin ? t('institution.restoreTitle') : t('institution.hideTitle')}"
          style="background:none;border:none;cursor:pointer;padding:0 2px;color:${isYashirin ? '#15803d' : '#64748b'};font-size:12px">
          ${isYashirin ? '↩' : '👁'}</button>
            <button onclick="AdminPage.muassasaOchir(${m.id})" title="${t('common.delete')}"
          style="background:none;border:none;cursor:pointer;padding:0 2px;color:#ef4444;line-height:1">✕</button>
      </div>`;

    return `
      <div style="display:grid;grid-template-columns:240px 1fr;gap:16px;align-items:start">

        <!-- Viloyat list -->
        <div class="card" style="padding:8px">
          <div style="padding:10px 12px;font-size:12px;font-weight:700;color:var(--text-gray);text-transform:uppercase;letter-spacing:0.05em">
            ${t('admin.selectRegion')}
          </div>
          ${viloyatlar.map(v => {
            const n = AdminPage._muassasalar.filter(m => m.viloyat === v).length;
            const hasChanges = AdminPage._overrides.some(o => o.viloyat === v);
            return `<button onclick="AdminPage.selectViloyat(this.dataset.v)" data-v="${v.replace(/"/g,'&quot;')}"
              style="display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%;padding:9px 12px;border:none;border-radius:8px;cursor:pointer;text-align:left;font-size:13px;transition:background 0.15s;
              ${sel === v ? 'background:#eff6ff;color:var(--text-dark);font-weight:700' : 'background:transparent;color:var(--text-gray)'}">
              <span style="flex:1">${AdminPage._regionLabel(v)}</span>
              <span style="font-size:12px;color:var(--text-gray)">${n}</span>
              ${hasChanges ? '<span style="width:7px;height:7px;background:#f59e0b;border-radius:50%;flex-shrink:0"></span>' : ''}
            </button>`;
          }).join('')}
        </div>

        <!-- Muassasalar list -->
        <div>
          <div class="card mb-4">
            <div class="card-header" style="flex-wrap:wrap;gap:8px">
              <span class="card-title">${icon('building-2',16)} ${t('admin.facilitiesListFor', { region: AdminPage._regionLabel(sel) })}</span>
              <div style="display:flex;gap:8px;align-items:center">
                <span style="font-size:12px;color:var(--text-gray)">${t('admin.activeCount', { count: faol.length })}</span>
                ${berkit.length ? `<span style="font-size:12px;color:var(--text-gray)">${t('admin.hiddenCount', { count: berkit.length })}</span>` : ''}
                <button onclick="Router.go('muassasa-imkoniyat')"
                  style="background:none;border:none;cursor:pointer;font-size:12px;color:var(--primary);font-weight:600;padding:0">
                  ${t('admin.editCapabilities')} →</button>
              </div>
            </div>
            <div style="padding:0 16px 8px">

              <!-- Faol muassasalar -->
              <div style="display:flex;flex-wrap:wrap;gap:8px;padding:12px 0">
                ${faol.map(m => chip(m, false)).join('')
                  || `<p style="color:var(--text-gray);font-size:13px;padding:8px 0">${t('admin.noFacilities')}</p>`}
              </div>

              <!-- Yashirilganlar -->
              ${berkit.length ? `
                <div style="border-top:1px solid rgba(99,118,158,0.1);padding-top:12px;margin-top:4px">
                  <div style="font-size:12px;color:var(--text-gray);font-weight:700;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px">
                    ${t('admin.hiddenFacilitiesHelp')}
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:8px">
                    ${berkit.map(m => chip(m, true)).join('')}
                  </div>
                </div>` : ''}

              <!-- Yangi qo'shish -->
              <div style="display:flex;gap:8px;align-items:center;border-top:1px solid rgba(99,118,158,0.1);padding-top:14px;margin-top:8px">
          <input id="m-new-nomi" type="text" placeholder="${t('institution.newName')}"
                  class="form-input" style="flex:1;padding:8px 14px;font-size:13px"
                  onkeydown="if(event.key==='Enter')AdminPage.addMuassasa()"/>
                <select id="m-new-daraja" class="form-input" style="width:180px;padding:8px 10px;font-size:12px">
            <option value="">${t('capabilities.level')}</option>
            <option value="ttb">${t('capabilities.levelTtb')}</option>
            <option value="politravma">${t('capabilities.levelTrauma')}</option>
            <option value="filial">${t('capabilities.levelBranch')}</option>
            <option value="markaz">${t('capabilities.levelNational')}</option>
                </select>
                <button onclick="AdminPage.addMuassasa()"
                  style="padding:8px 18px;background:var(--primary);border:none;border-radius:10px;color:#fff;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap">
                  + ${t('common.add')}
                </button>
              </div>
            </div>
          </div>

          ${yetishmagan.length ? `
            <div class="card" style="border:1px solid rgba(245,158,11,0.35)">
              <div style="padding:12px 16px">
                <div style="font-size:13px;color:var(--color-warning-dark);font-weight:700;margin-bottom:6px">
                  ${icon('alert-circle',14)} ${t('admin.missingFacilitiesCount', { count: yetishmagan.length })}
                </div>
                <div style="font-size:12px;color:#78350f;margin-bottom:10px">
                  ${t('admin.missingFacilitiesHelp')}
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
                  ${yetishmagan.map(n => `<span style="font-size:12px;color:#92400e;background:rgba(245,158,11,0.12);
                    border-radius:12px;padding:3px 10px">${esc(I18n.facilityName(n))}</span>`).join('')}
                </div>
                <button onclick="AdminPage.yetishmaganQosh()"
                  style="padding:7px 16px;background:var(--color-warning-dark);border:none;border-radius:9px;color:#fff;font-size:12px;font-weight:700;cursor:pointer">
                  ${t('admin.addAllMissing')}
                </button>
              </div>
            </div>` : ''}
        </div>
      </div>`;
  },

  selectViloyat(v) {
    AdminPage._selViloyat = v;
    AdminPage._renderTabContent();
  },

  // Qo'shish/o'chirish RPC'lar orqali — ikkala manba (muassasalar jadvali va
  // muassasa_overrides) bir vaqtda yangilanadi, shuning uchun bu ro'yxat
  // "Muassasa imkoniyati" sahifasidagi ro'yxatdan farq qilmaydi.
  async addMuassasa() {
    const input = document.getElementById('m-new-nomi');
    const nomi = input?.value?.trim();
    if (!nomi) { showToast(t('institution.enterName'), 'warning'); return; }
    const v = AdminPage._selViloyat;
    if (!v) return;
    const daraja = document.getElementById('m-new-daraja')?.value || '';
    try {
      await DB.muassasaQosh(nomi, v, daraja, false, false);
      showToast(t('institution.added', { name: nomi }), 'success');
      if (input) input.value = '';
      await AdminPage.muassasaQaytaYukla();
    } catch(err) { showToast('❌ ' + muassasaXatoMatni(err), 'error', 8000); }
  },

  async muassasaOchir(id) {
    const m = AdminPage._muassasalar.find(x => x.id === id);
    if (await muassasaOchirishOqimi(m)) await AdminPage.muassasaQaytaYukla();
  },

  async muassasaYashir(id, yashir) {
    const m = AdminPage._muassasalar.find(x => x.id === id);
    if (await muassasaYashirishOqimi(m, yashir)) await AdminPage.muassasaQaytaYukla();
  },

  // Formadagi ro'yxatda bor, jadvalda yo'q muassasalarni jadvalga tushirish
  async yetishmaganQosh() {
    const sel = AdminPage._selViloyat;
    const jadval = new Set(AdminPage._muassasalar.map(m => (m.nomi || '').toLowerCase()));
    const yoq = ((APP_CONFIG.MUASSASALAR)[sel] || [])
      .filter(n => !jadval.has((n || '').toLowerCase()));
    if (!yoq.length) return;
    if (!confirm(t('admin.addMissingConfirm', { count: yoq.length }))) return;
    let ok = 0, xato = [];
    for (const nomi of yoq) {
      try { await DB.muassasaQosh(nomi, sel, '', false, false); ok++; }
      catch (e) { xato.push(nomi); }
    }
    showToast(xato.length
      ? t('admin.missingAddedErrors', { added: ok, errors: xato.length })
      : t('admin.missingAdded', { count: ok }), xato.length ? 'warning' : 'success', 6000);
    await AdminPage.muassasaQaytaYukla();
  },

  async muassasaQaytaYukla() {
    await Promise.all([AdminPage._loadOverrides(), AdminPage._loadMuassasalar()]);
    AdminPage._renderTabContent();
  },

  // ==================== AHOLI TAB ====================

  _buildAholiTab() {
    const aholi18 = APP_CONFIG.AHOLI_18PLUS || {};
    const aholi30 = APP_CONFIG.AHOLI_30PLUS || {};
    const viloyatlar = APP_CONFIG.VILOYATLAR || [];
    const rows = viloyatlar.map(v => {
      const v18 = aholi18[v] || 0;
      const v30 = aholi30[v] || 0;
      const key = v.replace(/[^a-zA-Z0-9]/g,'_');
      const vEsc = v.replace(/'/g,"\\'");
      return `
        <tr style="border-bottom:1px solid rgba(99,118,158,0.1)">
          <td style="padding:12px 16px;color:var(--text-dark);font-weight:600">${v}</td>
          <td style="padding:12px 16px;text-align:right">
            <input type="number" id="aholi18-${key}" value="${v18}"
              style="width:130px;background:var(--primary-50);border:1px solid #dbe3ee;border-radius:8px;padding:6px 10px;color:#6d28d9;font-size:14px;font-weight:700;text-align:right"
              onchange="AdminPage._aholiChanged18('${vEsc}', this.value)"/>
          </td>
          <td style="padding:12px 16px;text-align:right">
            <input type="number" id="aholi30-${key}" value="${v30}"
              style="width:130px;background:var(--primary-50);border:1px solid #dbe3ee;border-radius:8px;padding:6px 10px;color:var(--color-warning-dark);font-size:14px;font-weight:700;text-align:right"
              onchange="AdminPage._aholiChanged30('${vEsc}', this.value)"/>
          </td>
        </tr>`;
    }).join('');

    return `
      <div style="max-width:780px">
        <div style="background:var(--primary-50);border-radius:16px;padding:20px 24px;margin-bottom:20px;border:1px solid #dbe3ee">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
            <span style="font-size:20px">👨‍👩‍👧</span>
            <h3 style="color:var(--text-dark);font-size:16px;font-weight:700;margin:0">Viloyatlar bo'yicha aholi soni</h3>
          </div>
          <p style="color:var(--text-gray);font-size:13px;margin:0">Bu ma'lumotlar "/ 100 000 aholi" hisobida ishlatiladi. Har yili yangilab turing.</p>
        </div>

        <div style="background:#ffffff;border-radius:16px;border:1px solid var(--slate-800);overflow:hidden;margin-bottom:16px">
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr style="background:var(--primary-50)">
                <th style="padding:10px 16px;text-align:left;color:var(--text-gray);font-size:12px;font-weight:700;text-transform:uppercase">Viloyat</th>
                <th style="padding:10px 16px;text-align:right;color:#6d28d9;font-size:12px;font-weight:700;text-transform:uppercase">18+ aholi soni</th>
                <th style="padding:10px 16px;text-align:right;color:var(--color-warning-dark);font-size:12px;font-weight:700;text-transform:uppercase">30+ aholi soni</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>

        <div style="display:flex;gap:12px;align-items:center">
          <button onclick="AdminPage._saveAholi()"
            style="background:var(--primary);color:#fff;border:none;padding:10px 24px;border-radius:10px;font-size:14px;font-weight:700;cursor:pointer">
            💾 ${t('common.save')}
          </button>
          <span id="aholi-save-status" style="color:var(--text-gray);font-size:13px"></span>
        </div>
      </div>`;
  },

  _aholiChanged18(viloyat, val) {
    if (!APP_CONFIG.AHOLI_18PLUS) APP_CONFIG.AHOLI_18PLUS = {};
    APP_CONFIG.AHOLI_18PLUS[viloyat] = parseInt(val) || 0;
  },

  _aholiChanged30(viloyat, val) {
    if (!APP_CONFIG.AHOLI_30PLUS) APP_CONFIG.AHOLI_30PLUS = {};
    APP_CONFIG.AHOLI_30PLUS[viloyat] = parseInt(val) || 0;
  },

  _saveAholi() {
    const statusEl = document.getElementById('aholi-save-status');
    const viloyatlar = APP_CONFIG.VILOYATLAR || [];
    if (!APP_CONFIG.AHOLI_18PLUS) APP_CONFIG.AHOLI_18PLUS = {};
    if (!APP_CONFIG.AHOLI_30PLUS) APP_CONFIG.AHOLI_30PLUS = {};
    viloyatlar.forEach(v => {
      const key = v.replace(/[^a-zA-Z0-9]/g, '_');
      const i18 = document.getElementById('aholi18-' + key);
      const i30 = document.getElementById('aholi30-' + key);
      if (i18) APP_CONFIG.AHOLI_18PLUS[v] = parseInt(i18.value) || 0;
      if (i30) APP_CONFIG.AHOLI_30PLUS[v] = parseInt(i30.value) || 0;
    });
    try {
      localStorage.setItem('aholi_18plus', JSON.stringify(APP_CONFIG.AHOLI_18PLUS));
      localStorage.setItem('aholi_30plus', JSON.stringify(APP_CONFIG.AHOLI_30PLUS));
      if (statusEl) statusEl.textContent = t('admin.saved');
      setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 4000);
    } catch(e) {
      if (statusEl) statusEl.textContent = t('common.errorPrefix', { error: e.message });
    }
  },

  // ==================== AUDIT TAB ====================

  _buildAuditTab() {
    const d = AdminPage._auditData;
    const loading = AdminPage._auditLoading;

    if (loading) return `
      <div class="card" style="text-align:center;padding:60px">
        <div class="spinner" style="width:36px;height:36px;margin:0 auto 16px"></div>
        <p style="color:var(--text-gray);font-size:14px">Barcha bemorlar tekshirilmoqda...</p>
      </div>`;

    if (!d) return `
      <div class="card" style="text-align:center;padding:60px">
        <div style="font-size:48px;margin-bottom:16px">🔍</div>
        <h3 style="color:var(--text-dark);font-size:18px;font-weight:700;margin-bottom:8px">${t('admin.qualityCheck')}</h3>
        <p style="color:var(--text-gray);font-size:14px;margin-bottom:24px;max-width:440px;margin-left:auto;margin-right:auto">
          ${t('admin.qualityHelp')}
        </p>
        <button onclick="AdminPage.runAudit()"
          style="padding:12px 32px;background:var(--primary);border:none;border-radius:12px;color:#fff;font-size:14px;font-weight:700;cursor:pointer">
          ${t('admin.startCheck')}
        </button>
      </div>`;

    const total = d.length;
    const mismatch = d.filter(r => r._issue === 'mismatch');
    const empty = d.filter(r => r._issue === 'empty');
    const all = [...mismatch, ...empty];

    return `
      <div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:16px">
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(59,130,246,0.15);color:var(--primary-dark)">${icon('database',24)}</div>
          <div><div class="stat-value">${total}</div><div class="stat-label">Jami tekshirildi</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(245,158,11,0.15);color:var(--color-warning-dark)">${icon('alert-triangle',24)}</div>
          <div><div class="stat-value">${mismatch.length}</div><div class="stat-label">Mos kelmaydigan muassasa</div></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(239,68,68,0.15);color:var(--color-danger)">${icon('x-circle',24)}</div>
          <div><div class="stat-value">${empty.length}</div><div class="stat-label">Bo'sh viloyat/muassasa</div></div>
        </div>
      </div>

      ${all.length === 0 ? `
        <div class="card" style="text-align:center;padding:40px">
          <div style="font-size:40px;margin-bottom:12px">✅</div>
          <h3 style="color:var(--color-success-dark);font-size:16px;font-weight:700">Barcha rekordlar to'g'ri!</h3>
          <p style="color:var(--text-gray);font-size:13px;margin-top:8px">Noto'g'ri muassasa/viloyat kombinatsiyasi topilmadi.</p>
          <button onclick="AdminPage._auditData=null;AdminPage._renderTabContent()"
            style="margin-top:20px;padding:8px 20px;background:rgba(99,118,158,0.15);border:1px solid rgba(99,118,158,0.2);border-radius:10px;color:var(--text-gray);font-size:13px;cursor:pointer">
            Qayta tekshirish
          </button>
        </div>` : `
        <div class="card">
          <div class="card-header" style="flex-wrap:wrap;gap:8px">
            <span class="card-title">${icon('alert-triangle',16)} ${t('admin.issuesFound', {count: all.length})}</span>
            <div style="display:flex;gap:8px">
              <button onclick="AdminPage.runAudit()" class="btn btn-ghost btn-sm">${icon('refresh-cw',14)} Yangilash</button>
              <button onclick="AdminPage._auditData=null;AdminPage._renderTabContent()"
                class="btn btn-ghost btn-sm">Yopish</button>
            </div>
          </div>
          <div style="overflow-x:auto">
            <table class="data-table">
              <thead><tr>
                <th>Tur</th><th>K/T No</th><th>F.I.O</th>
                <th>Viloyat</th><th>Muassasa</th><th>Muammo</th><th>Amal</th>
              </tr></thead>
              <tbody>
                ${all.map(r => `<tr>
                  <td>${r._type === 'infarkt'
                    ? '<span style="background:rgba(220,38,38,0.15);color:var(--color-danger);font-size:12px;font-weight:700;padding:2px 8px;border-radius:10px">Infarkt</span>'
                    : '<span style="background:rgba(124,58,237,0.15);color:#6d28d9;font-size:12px;font-weight:700;padding:2px 8px;border-radius:10px">Insult</span>'}</td>
                  <td style="font-family:monospace;font-size:12px;color:var(--text-gray)">${esc(r.kt_no)}</td>
                  <td style="font-weight:600;font-size:13px">${esc(r.fio)||'—'}</td>
                  <td style="font-size:12px;color:var(--text-gray)">${esc(r.viloyat)||'<span style="color:var(--color-danger)">Bo\'sh</span>'}</td>
                  <td style="font-size:12px;color:var(--text-gray)">${esc(I18n.facilityName(r.muassasa))||'<span style="color:var(--color-danger)">Bo\'sh</span>'}</td>
                  <td>${r._issue === 'mismatch'
                    ? '<span style="color:var(--color-warning-dark);font-size:12px">Viloyatga mos kelmaydi</span>'
                    : '<span style="color:var(--color-danger);font-size:12px">Bo\'sh maydon</span>'}</td>
                  <td style="display:flex;gap:6px;flex-wrap:wrap">
                    ${r._issue === 'mismatch' && r._suggested ? `
                    <button onclick="AdminPage.fixAuditRecord('${r.kt_no}','${r._type}','${r._suggested.replace(/'/g,"\\'")}','${(r.muassasa||'').replace(/'/g,"\\'")}')"
                      style="background:rgba(34,197,94,0.1);border:1px solid rgba(34,197,94,0.2);border-radius:8px;padding:5px 10px;color:var(--color-success-dark);font-size:12px;cursor:pointer;white-space:nowrap">
                      ✓ ${r._suggested}
                    </button>` : ''}
                    <button onclick="AdminPage.deleteAuditRecord('${r.kt_no}','${r._type}')"
                      style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);border-radius:8px;padding:5px 10px;color:var(--color-danger);font-size:12px;cursor:pointer">
                      O'chirish
                    </button>
                  </td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`}`;
  },

  async runAudit() {
    AdminPage._auditLoading = true;
    AdminPage._auditData = null;
    AdminPage._renderTabContent();
    try {
      const all = await MuassasaDB.fetchAllRecords();
      const norm = (s) => {
        const codes = {0x2018:1,0x2019:1,0x02BC:1,0x00B4:1,0x02B9:1,0x2032:1,0x60:1,0x27:1};
        return Array.from(s).map(c => codes[c.charCodeAt(0)] ? String.fromCharCode(0x27) : c).join("").toLowerCase().trim();
      };
      // Kirill -> Lotin transliteratsiya
      const cyrToLat = (s) => {
        const map = {
          'Қ':'Q','қ':'q',  // Қ қ
          'Ҳ':'H','ҳ':'h',  // Ҳ ҳ
          'Ғ':"G'",'ғ':"g'", // Ғ ғ
          'Ў':"O'",'ў':"o'", // Ў ў
          'Ӯ':'U','ӯ':'u',  // Ӯ ӯ
          'Ш':'Sh','ш':'sh', // Ш ш
          'Ч':'Ch','ч':'ch', // Ч ч
          'Ю':'Yu','ю':'yu', // Ю ю
          'Я':'Ya','я':'ya', // Я я
          'Ё':'Yo','ё':'yo', // Ё ё
          'Ъ':"'",'ъ':"'",  // Ъ ъ
          'А':'A','а':'a',
          'Б':'B','б':'b',
          'В':'V','в':'v',
          'Г':'G','г':'g',
          'Д':'D','д':'d',
          'Е':'E','е':'e',
          'Ж':'J','ж':'j',
          'З':'Z','з':'z',
          'И':'I','и':'i',
          'Й':'Y','й':'y',
          'К':'K','к':'k',
          'Л':'L','л':'l',
          'М':'M','м':'m',
          'Н':'N','н':'n',
          'О':'O','о':'o',
          'П':'P','п':'p',
          'Р':'R','р':'r',
          'С':'S','с':'s',
          'Т':'T','т':'t',
          'У':'U','у':'u',
          'Ф':'F','ф':'f',
          'Х':'X','х':'x',
          'Ц':'S','ц':'s',
          'Ь':"'",'ь':"'",
        };
        return Array.from(s).map(c => map[c] !== undefined ? map[c] : c).join('');
      };
      const normKey = (s) => norm(cyrToLat(s));
      // Kalit so'zlar asosida muassasa nomini moslashtirish
      // keywords: ro'yxat ichidagi BARCHA so'zlar mos kelishi shart
      const ALIAS_RULES = [
        { keywords: ['rshtyimff'], correct: "RSHTYOIM Farg'ona filiali" },
        { keywords: ['yshtb'], correct: "Yangiyer ShTB" },
        { keywords: ['dttb'], correct: "Dehqonobod TTB" },
        // Kukon/Quqon shahar shoshilinch — har qanday yozuvda
        { keywords: ['kukon', 'shoshilinch'], correct: "Qo'qon politravma markazi" },
        { keywords: ['kuqon', 'shoshilinch'], correct: "Qo'qon politravma markazi" },
        { keywords: ['quqon', 'shoshilinch'], correct: "Qo'qon politravma markazi" },
        { keywords: ['qoqon', 'shoshilinch'], correct: "Qo'qon politravma markazi" },
        { keywords: ['respublika', 'shoshilinch', 'ilmiy'], correct: "Respublika Shoshilinch Tibbiy Yordam Ilmiy Markazi", anyViloyat: true },
      ];
      // Barcha viloyatlardagi muassasalar uchun yagona ro'yxat
      const allValidMusassasalar = Object.values(APP_CONFIG.MUASSASALAR).flat();
      const aliasLookup = (s) => {
        const n = normKey(s);
        for (const rule of ALIAS_RULES) {
          if (rule.keywords.every(kw => n.includes(kw))) return rule;
        }
        return null;
      };
      const issues = [];
      const sb = getSupabase();

      // normMatch/aliasMatch topilgan yozuvlarni avtomatik tuzat
      const autoFixes = [];

      for (const r of all) {
        if (!r.viloyat || !r.muassasa) {
          issues.push({ ...r, _issue: 'empty' });
          continue;
        }
        const validList = APP_CONFIG.MUASSASALAR[r.viloyat];
        if (!validList) continue;
        const exactMatch = validList.includes(r.muassasa);
        if (exactMatch) continue;

        const normMatch = validList.find(m => norm(m) === norm(r.muassasa));
        if (normMatch) {
          autoFixes.push({ kt_no: r.kt_no, _type: r._type, correct: normMatch });
          continue;
        }

        const aliasInfo = aliasLookup(r.muassasa);
        if (aliasInfo) {
          const inCurrent = validList.includes(aliasInfo.correct);
          const inAny = aliasInfo.anyViloyat && allValidMusassasalar.includes(aliasInfo.correct);
          if (inCurrent || inAny) {
            autoFixes.push({ kt_no: r.kt_no, _type: r._type, correct: aliasInfo.correct });
            continue;
          }
        }

        if (r.muassasa !== 'Boshqa') {
          const nr = norm(r.muassasa);
          const words = nr.split(' ').filter(w => w.length > 3);
          const suggested = words.length >= 2
            ? validList.find(m => { const nm = norm(m); return words.every(w => nm.includes(w)); }) || null
            : null;
          issues.push({ ...r, _issue: 'mismatch', _suggested: suggested });
        }
      }

      // Avtomatik tuzatishlarni bajarish
      let autoFixed = 0;
      for (const fix of autoFixes) {
        const table = fix._type === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
        const { error } = await sb.from(table).update({ muassasa: fix.correct }).eq('kt_no', fix.kt_no);
        if (!error) autoFixed++;
      }
      if (autoFixed > 0) showToast(t('admin.autoFixed', { count: autoFixed }), 'success');

      AdminPage._auditData = issues;
    } catch(err) {
      showToast(t('admin.auditError', { error: err.message }), 'error');
      AdminPage._auditData = [];
    } finally {
      AdminPage._auditLoading = false;
      AdminPage._renderTabContent();
    }
  },

  _buildDupTab() {
    const groups = AdminPage._dupData;
    const loading = AdminPage._dupLoading;

    if (loading) return `
      <div class="card" style="text-align:center;padding:60px">
        <div class="spinner" style="width:36px;height:36px;margin:0 auto 16px"></div>
        <p style="color:var(--text-gray);font-size:14px">Duplikat bemorlar qidirilmoqda...</p>
      </div>`;

    const modeBtn = (mode, label) => `
      <button onclick="AdminPage._dupMode='${mode}';AdminPage._dupData=null;AdminPage.runDupCheck()"
        style="padding:8px 20px;border-radius:10px;border:none;cursor:pointer;font-size:13px;font-weight:700;
        background:${AdminPage._dupMode===mode?'#2563eb':'rgba(37,99,235,0.12)'};
        color:${AdminPage._dupMode===mode?'#fff':'#1d4ed8'}">
        ${label}
      </button>`;

    if (!groups) return `
      <div class="card" style="text-align:center;padding:60px">
        <div style="font-size:48px;margin-bottom:16px">👥</div>
        <h3 style="color:var(--text-dark);font-size:18px;font-weight:700;margin-bottom:8px">${t('admin.duplicateCheck')}</h3>
        <p style="color:var(--text-gray);font-size:14px;margin-bottom:20px;max-width:480px;margin-left:auto;margin-right:auto">
          ${t('admin.duplicateHelp')}
        </p>
        <div style="display:flex;gap:10px;justify-content:center;margin-bottom:24px">
          ${modeBtn('day',t('admin.duplicateModeDay'))}
          ${modeBtn('all',t('admin.duplicateModeAll'))}
        </div>
        <button onclick="AdminPage.runDupCheck()"
          style="padding:12px 32px;background:var(--primary);border:none;border-radius:12px;color:#fff;font-size:14px;font-weight:700;cursor:pointer">
          ${t('admin.startCheck')}
        </button>
      </div>`;

    // 'all' rejimda guruhlar {records, type} formatida, 'day' da oddiy array
    const isAllMode = AdminPage._dupMode === 'all';
    const normalizedGroups = isAllMode
      ? groups
      : groups.map(g => ({ records: g, type: 'duplicate' }));

    if (normalizedGroups.length === 0) return `
      <div class="card" style="text-align:center;padding:40px">
        <div style="font-size:40px;margin-bottom:12px">✅</div>
        <h3 style="color:var(--color-success-dark);font-size:16px;font-weight:700">Duplikat topilmadi!</h3>
        <p style="color:var(--text-gray);font-size:13px;margin-top:8px">${isAllMode?'Kirill/Lotin normalize qilingan F.I.O + tug\'ilgan yili bo\'yicha duplikat topilmadi.':'Bir xil F.I.O + tug\'ilgan yil + qabul sanasiga ega yozuvlar yo\'q.'}</p>
        <button onclick="AdminPage._dupData=null;AdminPage._renderTabContent()"
          style="margin-top:20px;padding:8px 20px;background:rgba(99,118,158,0.15);border:1px solid rgba(99,118,158,0.2);border-radius:10px;color:var(--text-gray);font-size:13px;cursor:pointer">
          Qayta tekshirish
        </button>
      </div>`;

    const dupGroups = normalizedGroups.filter(g => g.type === 'duplicate');
    const qaytaGroups = normalizedGroups.filter(g => g.type === 'qayta_murojaat');
    const totalRecords = normalizedGroups.reduce((s, g) => s + g.records.length, 0);

    const myViloyat = (AdminPage._myViloyat || '').toLowerCase();
    const renderGroup = (g, gi, showDelete) => {
      const visibleRecords = AdminPage._isViloyatAdmin
        ? g.records.filter(r => (r.viloyat || '').toLowerCase() === myViloyat)
        : g.records;
      if (visibleRecords.length === 0) return '';
      return `
      <div style="border:1px solid ${g.type==='duplicate'?'rgba(239,68,68,0.25)':'rgba(99,118,158,0.2)'};border-radius:12px;overflow:hidden;margin-bottom:4px">
        <div style="background:${g.type==='duplicate'?'rgba(239,68,68,0.08)':'rgba(99,118,158,0.08)'};padding:8px 14px;font-size:12px;font-weight:700;color:${g.type==='duplicate'?'#b91c1c':'#64748b'}">
          ${gi+1}. ${esc(g.records[0].fio) || '—'} • ${esc(g.records[0].tugilgan_yil) || '—'} • ${g.type==='duplicate'?'⚠️ Duplikat':'🔄 Qayta murojaat'}
        </div>
        <table class="data-table">
          <thead><tr>
            <th>K/T No</th><th>F.I.O</th><th>Tur</th><th>Muassasa</th><th>Qabul sanasi</th>${showDelete?'<th>Amal</th>':''}
          </tr></thead>
          <tbody>
            ${visibleRecords.map(r => `<tr>
              <td style="font-family:monospace;font-size:12px;color:var(--text-gray)">${esc(r.kt_no)}</td>
              <td style="font-weight:600;font-size:13px">${esc(r.fio)||'—'}</td>
              <td style="font-size:12px;color:var(--text-gray)">${r._type==='infarkt'?'Infarkt':'Insult'}</td>
              <td style="font-size:12px;color:var(--text-gray)">${esc(I18n.facilityName(r.muassasa))||'—'}</td>
              <td style="font-size:12px;color:var(--text-gray)">${r.qabul_vaqt ? new Date(r.qabul_vaqt).toLocaleString('uz-UZ',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—'}</td>
              ${showDelete?`<td>
                <button onclick="AdminPage.deleteDupRecord('${r.kt_no}','${r._type}')"
                  style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);border-radius:8px;padding:5px 10px;color:var(--color-danger);font-size:12px;cursor:pointer">
                  O'chirish
                </button>
              </td>`:''}
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    };

    return `
      <div class="stat-grid" style="grid-template-columns:repeat(${isAllMode?3:2},1fr);margin-bottom:16px">
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(239,68,68,0.15);color:var(--color-danger)">${icon('alert-triangle',24)}</div>
          <div><div class="stat-value">${dupGroups.length}</div><div class="stat-label">Duplikat guruh</div></div>
        </div>
        ${isAllMode?`<div class="stat-card">
          <div class="stat-icon" style="background:rgba(99,118,158,0.15);color:var(--text-gray)">${icon('refresh-cw',24)}</div>
          <div><div class="stat-value">${qaytaGroups.length}</div><div class="stat-label">Qayta murojaat</div></div>
        </div>`:''}
        <div class="stat-card">
          <div class="stat-icon" style="background:rgba(245,158,11,0.15);color:var(--color-warning-dark)">${icon('copy',24)}</div>
          <div><div class="stat-value">${totalRecords}</div><div class="stat-label">Jami yozuvlar</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:8px">
          <span class="card-title">${icon('alert-triangle',16)} ${t('admin.duplicateCount', {count: dupGroups.length})}${isAllMode && qaytaGroups.length ? t('admin.repeatCountSuffix', {count: qaytaGroups.length}) : ''} — ${t(isAllMode ? 'admin.duplicateModeAll' : 'admin.duplicateModeDay')}</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button onclick="AdminPage._dupMode='day';AdminPage._dupData=null;AdminPage.runDupCheck()" class="btn btn-ghost btn-sm" ${AdminPage._dupMode==='day'?'style="color:var(--primary-dark)"':''}>Bir kunda</button>
            <button onclick="AdminPage._dupMode='all';AdminPage._dupData=null;AdminPage.runDupCheck()" class="btn btn-ghost btn-sm" ${AdminPage._dupMode==='all'?'style="color:var(--primary-dark)"':''}>Barcha vaqt</button>
            <button onclick="AdminPage.runDupCheck()" class="btn btn-ghost btn-sm">${icon('refresh-cw',14)} Yangilash</button>
            <button onclick="AdminPage._dupData=null;AdminPage._renderTabContent()" class="btn btn-ghost btn-sm">Yopish</button>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;padding:16px">
          ${dupGroups.length ? `<div style="font-size:12px;font-weight:700;color:var(--color-danger);margin-bottom:8px">⚠️ DUPLIKATLAR (o'chirish tavsiya etiladi)</div>
          ${dupGroups.map((g, gi) => renderGroup(g, gi, true)).join('')}` : ''}
          ${isAllMode && qaytaGroups.length ? `<div style="font-size:12px;font-weight:700;color:var(--text-gray);margin-top:16px;margin-bottom:8px">🔄 QAYTA MUROJAATLAR (o'chirish shart emas)</div>
          ${qaytaGroups.map((g, gi) => renderGroup(g, gi, false)).join('')}` : ''}
        </div>
      </div>`;
  },

  async runDupCheck() {
    AdminPage._dupLoading = true;
    AdminPage._dupData = null;
    AdminPage._renderTabContent();
    try {
      const all = await MuassasaDB.fetchAllRecords();
      AdminPage._dupData = AdminPage._dupMode === 'all'
        ? MuassasaDB.findAllDuplicates(all)
        : MuassasaDB.findDuplicates(all);
    } catch(err) {
      showToast(t('admin.checkError', { error: err.message }), 'error');
      AdminPage._dupData = [];
    } finally {
      AdminPage._dupLoading = false;
      AdminPage._renderTabContent();
    }
  },

  async deleteDupRecord(kt_no, type) {
    if (!confirm(t('admin.duplicateDeleteConfirm', { kt: kt_no }))) return;
    try {
      const table = type === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
      // Viloyat admin faqat o'z viloyatidagi bemorni o'chira oladi
      if (AdminPage._isViloyatAdmin && AdminPage._myViloyat) {
        const { data: rec } = await getSupabase().from(table).select('viloyat').eq('kt_no', kt_no).single();
        if (!rec || (rec.viloyat || '').toLowerCase() !== AdminPage._myViloyat.toLowerCase()) {
        showToast(t('admin.regionDeleteRestricted'), 'error');
          return;
        }
      }
      const { error } = await getSupabase().from(table).delete().eq('kt_no', kt_no);
      if (error) throw error;
      showToast(t('admin.deletedValue', { value: kt_no }), 'success');
      if (AdminPage._dupData) {
        const isAllMode = AdminPage._dupMode === 'all';
        if (isAllMode) {
          AdminPage._dupData = AdminPage._dupData
            .map(g => ({ ...g, records: g.records.filter(r => !(String(r.kt_no) === String(kt_no) && r._type === type)) }))
            .filter(g => g.records.length > 1);
        } else {
          AdminPage._dupData = AdminPage._dupData
            .map(g => g.filter(r => !(String(r.kt_no) === String(kt_no) && r._type === type)))
            .filter(g => g.length > 1);
        }
        AdminPage._renderTabContent();
      }
    } catch(err) { showToast('❌ ' + err.message, 'error'); }
  },

  async fixAuditRecord(kt_no, type, newMuassasa, oldMuassasa) {
    if (!confirm(t('admin.fixConfirm', { kt: kt_no, old: oldMuassasa, new: newMuassasa }))) return;
    try {
      const table = type === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
      const { error } = await getSupabase().from(table).update({ muassasa: newMuassasa }).eq('kt_no', kt_no);
      if (error) throw error;
      showToast(t('admin.fixedValue', { value: kt_no }), 'success');
      if (AdminPage._auditData) {
        AdminPage._auditData = AdminPage._auditData.filter(r => !(String(r.kt_no) === String(kt_no) && r._type === type));
        AdminPage._renderTabContent();
      }
    } catch(err) { showToast('❌ ' + err.message, 'error'); }
  },

  // ==================== KIRISH TARIXI TAB ====================

  async _loadLogs() {
    try {
      const logs = await UserLog.list({ limit: 300 });
      const el = document.getElementById('admin-tab-content');
      if (el) { el.innerHTML = AdminPage._buildLogsTab(logs); initIcons(); }
    } catch(err) {
      const el = document.getElementById('admin-tab-content');
      if (el) el.innerHTML = `<div class="card" style="color:var(--color-danger);padding:32px;text-align:center">❌ ${esc(err.message)}</div>`;
    }
  },

  _buildLogsTab(logs) {
    if (!logs.length) return `
      <div class="card" style="text-align:center;padding:60px">
        <div style="font-size:48px;margin-bottom:16px">📋</div>
        <h3 style="color:var(--text-dark);font-size:18px;font-weight:700">Kirish tarixi bo'sh</h3>
        <p style="color:var(--text-gray);font-size:14px;margin-top:8px">Hali hech kim tizimga kirmagan</p>
      </div>`;

    const actionBadge = a => a === 'login'
      ? `<span style="background:#dcfce7;color:#166534;padding:3px 10px;border-radius:20px;font-size:12px;font-weight:700">✅ Kirdi</span>`
      : `<span style="background:#fee2e2;color:#991b1b;padding:3px 10px;border-radius:20px;font-size:12px;font-weight:700">🚪 Chiqdi</span>`;

    const roleBadge = r => {
      if (r === 'super_admin') return `<span style="background:#ede9fe;color:#6d28d9;padding:2px 8px;border-radius:20px;font-size:12px;font-weight:700">Super Admin</span>`;
      if (r === 'admin') return `<span style="background:var(--primary-100);color:#1e40af;padding:2px 8px;border-radius:20px;font-size:12px;font-weight:700">Admin</span>`;
      return `<span style="background:var(--border-light);color:var(--slate-600);padding:2px 8px;border-radius:20px;font-size:12px;font-weight:700">Foydalanuvchi</span>`;
    };

    const fmtDate = dt => {
      if (!dt) return '—';
      const d = new Date(dt);
      const pad = n => String(n).padStart(2,'0');
      const tz = new Date(d.getTime() + 5*60*60*1000);
      return `${pad(tz.getUTCDate())}.${pad(tz.getUTCMonth()+1)}.${tz.getUTCFullYear()} ${pad(tz.getUTCHours())}:${pad(tz.getUTCMinutes())}`;
    };

    // Statistika
    const total = logs.length;
    const logins = logs.filter(l => l.action === 'login').length;
    const logouts = logs.filter(l => l.action === 'logout').length;
    const uniqueUsers = new Set(logs.map(l => l.user_id)).size;

    return `
      <div class="card" style="margin-bottom:16px">
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px">
          ${[
            ['📊', t('admin.totalRecords'), total, '#3b82f6'],
            ['✅', t('admin.signIns'), logins, '#22c55e'],
            ['🚪', t('admin.signOuts'), logouts, '#ef4444'],
            ['👤', t('admin.activeUsers'), uniqueUsers, '#8b5cf6']
          ].map(([ic,lbl,val,clr]) => `
            <div style="background:#ffffff;border:1px solid var(--slate-800);border-radius:12px;padding:16px;text-align:center">
              <div style="font-size:24px">${ic}</div>
              <div style="font-size:22px;font-weight:800;color:${clr};margin:4px 0">${val}</div>
              <div style="font-size:12px;color:var(--text-gray);font-weight:600">${lbl}</div>
            </div>`).join('')}
        </div>
      </div>
      <div class="card" style="padding:0;overflow:hidden">
        <div style="padding:16px 20px;border-bottom:1px solid var(--slate-800);display:flex;justify-content:space-between;align-items:center">
          <h3 style="color:var(--text-dark);font-weight:700;font-size:15px">${t('admin.loginHistory')}</h3>
          <span style="color:var(--text-gray);font-size:12px">${t('admin.latestRecords', { count: logs.length })}</span>
        </div>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="background:#ffffff;color:var(--text-gray);font-size:12px;text-transform:uppercase;letter-spacing:0.05em">
                <th style="padding:10px 16px;text-align:left;font-weight:600">Sana/Vaqt</th>
                <th style="padding:10px 16px;text-align:left;font-weight:600">F.I.O</th>
                <th style="padding:10px 16px;text-align:left;font-weight:600">Email</th>
                <th style="padding:10px 16px;text-align:left;font-weight:600">Viloyat</th>
                <th style="padding:10px 16px;text-align:left;font-weight:600">Rol</th>
                <th style="padding:10px 16px;text-align:left;font-weight:600">Amal</th>
              </tr>
            </thead>
            <tbody>
              ${logs.map((l,i) => `
                <tr style="border-top:1px solid var(--slate-800);${i%2===0?'background:rgba(30,41,59,0.3)':''}">
                  <td style="padding:10px 16px;color:var(--text-gray);white-space:nowrap">${fmtDate(l.created_at)}</td>
                  <td style="padding:10px 16px;color:var(--text-dark);font-weight:600">${esc(l.full_name||'—')}</td>
                  <td style="padding:10px 16px;color:var(--text-gray)">${esc(l.email||'—')}</td>
                  <td style="padding:10px 16px;color:var(--text-gray)">${esc(l.viloyat||'—')}</td>
                  <td style="padding:10px 16px">${roleBadge(l.role)}</td>
                  <td style="padding:10px 16px">${actionBadge(l.action)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  },

  // ==================== XABARLAR TAB ====================
  async _loadFeedback() {
    try {
      const { data, error } = await getSupabase()
        .from('feedback')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const el = document.getElementById('admin-tab-content');
      if (el) { el.innerHTML = AdminPage._buildFeedbackTab(data || []); initIcons(); }
    } catch(err) {
      const el = document.getElementById('admin-tab-content');
      if (el) el.innerHTML = `<div class="card" style="color:var(--color-danger);padding:32px;text-align:center">❌ ${esc(err.message)}</div>`;
    }
  },

  _buildFeedbackTab(items) {
    const fmtDate = dt => {
      if (!dt) return '—';
      const d = new Date(dt);
      const tz = new Date(d.getTime() + 5*60*60*1000);
      const pad = n => String(n).padStart(2,'0');
      return `${pad(tz.getUTCDate())}.${pad(tz.getUTCMonth()+1)}.${tz.getUTCFullYear()} ${pad(tz.getUTCHours())}:${pad(tz.getUTCMinutes())}`;
    };
    const turBadge = t => {
      if (t === 'Muammo') return `<span style="background:#fee2e2;color:var(--color-danger);padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700">🔴 Muammo</span>`;
      if (t === 'Taklif') return `<span style="background:#fefce8;color:#92400e;padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700">💡 Taklif</span>`;
      return `<span style="background:var(--primary-50);color:#1e40af;padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700">❓ Savol</span>`;
    };
    const yangi = items.filter(i => !i.o_qildi).length;
    if (!items.length) return `
      <div class="card" style="text-align:center;padding:60px">
        <div style="font-size:48px;margin-bottom:16px">💬</div>
        <h3 style="color:var(--text-dark);font-size:18px;font-weight:700">Xabarlar yo'q</h3>
        <p style="color:var(--text-gray);font-size:14px;margin-top:8px">Hali hech kim xabar yubormagan</p>
      </div>`;
    return `
      <div class="card" style="margin-bottom:16px;padding:16px 20px;display:flex;align-items:center;gap:16px">
        <div style="display:flex;gap:16px">
          <div style="text-align:center">
            <div style="font-size:22px;font-weight:800;color:#3b82f6">${items.length}</div>
            <div style="font-size:12px;color:var(--text-gray);font-weight:600">Jami</div>
          </div>
          <div style="text-align:center">
            <div style="font-size:22px;font-weight:800;color:#f59e0b">${yangi}</div>
            <div style="font-size:12px;color:var(--text-gray);font-weight:600">Yangi</div>
          </div>
          <div style="text-align:center">
            <div style="font-size:22px;font-weight:800;color:#22c55e">${items.length - yangi}</div>
            <div style="font-size:12px;color:var(--text-gray);font-weight:600">Javob berilgan</div>
          </div>
        </div>
        <button onclick="AdminPage._loadFeedback()" class="btn btn-ghost btn-sm" style="margin-left:auto">${icon('refresh-cw',14)} Yangilash</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px">
        ${items.map(item => `
          <div style="background:white;border:1px solid ${!item.o_qildi ? '#fcd34d' : '#e2e8f0'};border-radius:16px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.06)">
            <div style="padding:16px 20px;display:flex;align-items:flex-start;gap:12px;border-bottom:1px solid var(--border-light)">
              <div style="width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#0ea5e9,var(--primary));color:white;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;flex-shrink:0">
                ${(item.sender_name||'?').charAt(0).toUpperCase()}
              </div>
              <div style="flex:1;min-width:0">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
                  <span style="font-weight:700;font-size:14px;color:var(--slate-800)">${esc(item.sender_name||'Noma\'lum')}</span>
                  ${turBadge(item.tur)}
                  ${!item.o_qildi ? `<span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:20px;font-size:12px;font-weight:700">YANGI</span>` : ''}
                </div>
                <div style="font-size:12px;color:var(--text-gray)">${esc(item.viloyat||'—')} · ${esc(item.rol||'—')} · ${fmtDate(item.created_at)}</div>
              </div>
            </div>
            <div style="padding:16px 20px;background:var(--bg-main)">
              <p style="font-size:14px;color:var(--text-body);line-height:1.6;white-space:pre-wrap">${esc(item.xabar||'')}</p>
            </div>
            ${item.javob ? `
              <div style="padding:14px 20px;background:#f0fdf4;border-top:1px solid #bbf7d0;display:flex;gap:10px">
                <div style="width:28px;height:28px;border-radius:50%;background:linear-gradient(135deg,#7c3aed,#4f46e5);color:white;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;flex-shrink:0">A</div>
                <div style="flex:1">
                  <div style="font-size:12px;font-weight:700;color:#166534;margin-bottom:4px">${t('admin.administratorReply')} · ${fmtDate(item.javob_vaqt)}</div>
                  <p style="font-size:13px;color:#166534;line-height:1.5;white-space:pre-wrap">${esc(item.javob)}</p>
                </div>
              </div>` : ''}
            <div style="padding:12px 20px;border-top:1px solid var(--border-light);display:flex;gap:8px;align-items:flex-end">
          <textarea id="javob-${item.id}" rows="2" placeholder="${t('feedback.replyPlaceholder')}"
                style="flex:1;border:1px solid var(--border);border-radius:10px;padding:8px 12px;font-size:13px;resize:none;outline:none;font-family:inherit;color:var(--slate-800);background:#fff">${item.javob ? esc(item.javob) : ''}</textarea>
              <button onclick="AdminPage._sendJavob('${item.id}')"
                style="padding:8px 16px;background:var(--primary);color:white;border:none;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:6px">
                ${icon('send',14)} ${t(item.javob ? 'admin.updateReply' : 'admin.writeReply')}
              </button>
            </div>
          </div>`).join('')}
      </div>`;
  },

  async _sendJavob(id) {
    const textarea = document.getElementById(`javob-${id}`);
    const javob = textarea?.value?.trim();
    if (!javob) { showToast(t('feedback.replyRequired'), 'warning'); return; }
    try {
      const { error } = await getSupabase().from('feedback').update({
        javob,
        javob_vaqt: new Date().toISOString(),
        o_qildi: true
      }).eq('id', id);
      if (error) throw error;
      showToast(t('feedback.replySaved'), 'success');
      AdminPage._loadFeedback();
      AdminPage._loadTabUnreadBadge();
      Components._loadUnreadFeedbackBadge();
    } catch(err) { showToast(t('common.errorPrefix', { error: err.message }), 'error'); }
  },

  async deleteAuditRecord(kt_no, type) {
    if (!confirm(t('admin.patientDeleteConfirm', { kt: kt_no }))) return;
    try {
      const table = type === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
      const { error } = await getSupabase().from(table).delete().eq('kt_no', kt_no);
      if (error) throw error;
      showToast(t('admin.deletedValue', { value: kt_no }), 'success');
      if (AdminPage._auditData) {
        AdminPage._auditData = AdminPage._auditData.filter(r => !(String(r.kt_no) === String(kt_no) && r._type === type));
        AdminPage._renderTabContent();
      }
    } catch(err) { showToast('❌ ' + err.message, 'error'); }
  }
};
