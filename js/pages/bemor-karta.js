// ==================== BEMOR KARTA ====================
const BemorKartaPage = {
  _activeTab: 0,
  _patient: null,
  _type: null,
  _navList: [],
  _navIndex: -1,

  async render(params) {
    const { kt_no, id } = params || {};
    let type = params?.type;
    if (!kt_no || !type) { Router.go('bemorlar'); return; }
    // Clean up previous keyboard listener from any prior karta render
    if (BemorKartaPage._keyHandler) {
      document.removeEventListener('keydown', BemorKartaPage._keyHandler);
      BemorKartaPage._keyHandler = null;
    }
    BemorKartaPage._type = type;
    BemorKartaPage._activeTab = 0;

    // Smart nav list preservation:
    // If this patient is already in our current navList (prev/next navigation within karta),
    // just update the index — don't blow away the list.
    // Only rebuild when arriving fresh from bemorlar or dashboard.
    const existingIdx = BemorKartaPage._navList.findIndex(
      p => String(p.kt_no) === String(kt_no) && p._type === type
    );
    if (existingIdx >= 0) {
      // We are navigating within an existing list — preserve it
      BemorKartaPage._navIndex = existingIdx;
    } else {
      // Fresh entry — rebuild from BemorlarPage cache
      const freshList = (window.BemorlarPage?._allData) || [];
      BemorKartaPage._navList = freshList;
      BemorKartaPage._navIndex = freshList.findIndex(
        p => String(p.kt_no) === String(kt_no) && p._type === type
      );
    }

    const user = await Auth.getUser();
    document.getElementById('app').innerHTML = Components.renderLayout(
      'bemorlar', 'Bemor kartasi', `K/T No: ${kt_no}`,
      `<div id="karta-inner" class="animate-fadein"><div class="flex justify-center py-20"><div class="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div></div></div>`,
      user
    );
    Components.startClock();
    try {
      const profile = await Profile.getCurrent();
      BemorKartaPage._profile = profile;
      let patient;
      try {
        patient = type === 'infarkt' ? await DB.infarktByKtNo(kt_no, id) : await DB.insultByKtNo(kt_no, id);
      } catch (eFirst) {
        // Noto'g'ri registr bilan ochilgan bo'lishi mumkin — ikkinchisidan qidiramiz
        const otherType = type === 'infarkt' ? 'insult' : 'infarkt';
        patient = otherType === 'infarkt' ? await DB.infarktByKtNo(kt_no) : await DB.insultByKtNo(kt_no);
        type = otherType;
        BemorKartaPage._type = otherType;
      }
      // O'tkazilgan sana — avval chiqarish jadvalidan, bo'lmasa dinamika jadvalidan
      try {
        const tbl = type === 'infarkt' ? 'infarkt_chiqarish' : 'insult_chiqarish';
        const cols = type === 'infarkt' ? 'chiqish_sana,chiqish_holat' : 'chiqish_sana,natija';
        // Avval aniq shu qabulga bog'langan varaqa, bo'lmasa (eski yozuv) K/T bo'yicha
        const fk = type === 'infarkt' ? 'infarkt_qabul_id' : 'insult_qabul_id';
        let { data: chiq } = patient.id
          ? await getSupabase().from(tbl).select(cols).eq(fk, patient.id).order('chiqish_sana', { ascending: false }).limit(1)
          : { data: [] };
        if (!chiq || chiq.length === 0) {
          // K/T muassasalar orasida takrorlanadi: bog'lanmagan eski varaqani faqat shu K/T da
          // bitta qabul bo'lsa shu bemorga tegishli deb olamiz (aks holda boshqa bemorning varaqasi chiqib qoladi)
          const { count: ktSoni } = await getSupabase().from(type + '_qabul').select('id', { count: 'exact', head: true }).eq('kt_no', kt_no);
          if ((ktSoni || 0) <= 1) {
            ({ data: chiq } = await getSupabase().from(tbl).select(cols).eq('kt_no', kt_no).is(fk, null).order('chiqish_sana', { ascending: false }).limit(1));
          }
        }
        if (chiq && chiq.length > 0) {
          // infarkt da chiqish_holat, insult da natija — ikkalasini natija ga normalize qil
          const row = chiq[0];
          patient._chiqarish = {
            chiqish_sana: row.chiqish_sana,
            natija: row.natija || row.chiqish_holat || null
          };
        } else if (patient.otkazilgan_muassasa) {
          // Dinamika jadvalidan o'tkazilgan yozuvni topamiz
          let dinQ = getSupabase()
            .from('dinamika_muolajalar')
            .select('created_at,muolaja_turi')
            .eq('kt_no', kt_no);
          if (patient.id) dinQ = dinQ.or(`qabul_id.eq.${patient.id},qabul_id.is.null`);
          const { data: din } = await dinQ
            .ilike('muolaja_turi', "%o'tkazildi%")
            .order('created_at', { ascending: false })
            .limit(1);
          if (din && din.length > 0) {
            patient._chiqarish = { chiqish_sana: din[0].created_at };
          } else if (patient.updated_at) {
            patient._chiqarish = { chiqish_sana: patient.updated_at };
          }
        }
      } catch(e) { /* ignore */ }
      BemorKartaPage._patient = patient;
      BemorKartaPage.renderContent(patient, type);
      if (type === 'insult') BemorKartaPage.botHolatYukla();
      if (type === 'insult' && patient.id) {
        BemorKartaPage._nzSavolId = null;
        // «Savollar» sahifasidan kelinsa — darhol «Nazorat» tabi; tab tugmasida javob kutayotgan savollar soni
        if (params?.tab === 'nazorat') BemorKartaPage.switchTab(8);
        BemorKartaPage._nzBadgeKeshdan(patient.id);
      }

      // If we still have no nav context (arrived from dashboard/direct link),
      // load the full patient list in background and update the nav bar once ready.
      if (BemorKartaPage._navIndex < 0) {
        BemorKartaPage._loadNavAndUpdate(kt_no, type);
      }
    } catch(err) {
      const inner = document.getElementById('karta-inner');
      if (inner) {
        inner.innerHTML = `
          <div class="card p-12 text-center max-w-lg mx-auto mt-10">
            <div class="text-red-500 mb-4">${icon('alert-circle', 48, 'mx-auto')}</div>
            <h3 class="text-xl font-bold text-gray-900 mb-2">Xatolik yuz berdi</h3>
            <p class="text-gray-500 mb-6">${err.message}</p>
            <button class="btn btn-primary" onclick="Router.go('bemorlar')">Orqaga qaytish</button>
          </div>`;
        initIcons();
      }
    }
  },

  // Fetch full patient list in background (used when arriving from dashboard/direct link)
  async _loadNavAndUpdate(kt_no, type) {
    try {
      const profile = BemorKartaPage._profile;
      const viloyatFilter = profile?.role === 'super_admin' ? undefined : (profile?.viloyat || undefined);
      const fObj = { pageSize: 200, viloyat: viloyatFilter };
      const [infRes, insRes] = await Promise.all([
        DB.infarktList(fObj),
        DB.insultList(fObj)
      ]);
      const combined = [
        ...(infRes.data || []).map(p => ({ ...p, _type: 'infarkt' })),
        ...(insRes.data || []).map(p => ({ ...p, _type: 'insult' }))
      ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      BemorKartaPage._navList = combined;
      BemorKartaPage._navIndex = combined.findIndex(
        p => String(p.kt_no) === String(kt_no) && p._type === type
      );
      // Update just the nav bar in the DOM (no full re-render)
      BemorKartaPage._updateNavBar();
    } catch(e) {
      console.warn('Nav list background load failed:', e.message);
    }
  },

  // Update only the navigation bar portion of the DOM
  _updateNavBar() {
    const navEl = document.getElementById('karta-nav-bar');
    if (!navEl) return;
    const navList = BemorKartaPage._navList;
    const navIdx  = BemorKartaPage._navIndex;
    const hasPrev = navIdx > 0;
    const hasNext = navIdx >= 0 && navIdx < navList.length - 1;
    navEl.innerHTML = BemorKartaPage._renderNavButtons(navList, navIdx, hasPrev, hasNext);
    initIcons();
  },

  // Render the prev/next nav buttons HTML
  _renderNavButtons(navList, navIdx, hasPrev, hasNext) {
    if (navList.length === 0) {
      // Still loading
      return `<div class="flex items-center gap-2 text-slate-400 text-xs">
        <div class="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin"></div>
        Ro'yxat yuklanmoqda...
      </div>`;
    }
    return `
      <div class="flex items-center gap-1.5">
        <button
          class="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-bold transition-all active:scale-95 shadow-sm ${hasPrev ? 'bg-white border-gray-200 text-gray-800 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 cursor-pointer' : 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'}" 
          ${hasPrev ? 'onclick="BemorKartaPage.navPrev()"' : 'disabled'}>
          ${icon('chevron-left', 18)} ${t('card.previous')}
        </button>

        <span class="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-500 shadow-sm min-w-[60px] text-center">
          ${navIdx >= 0 ? `${navIdx + 1} / ${navList.length}` : `— / ${navList.length}`}
        </span>

        <button
          class="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-sm font-bold transition-all active:scale-95 shadow-sm ${hasNext ? 'bg-white border-gray-200 text-gray-800 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 cursor-pointer' : 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'}"
          ${hasNext ? 'onclick="BemorKartaPage.navNext()"' : 'disabled'}>
          ${t('card.next')} ${icon('chevron-right', 18)}
        </button>
      </div>`;
  },

  renderContent(p, type) {
    const age = Utils.calculateAge(p.tugilgan_sana || p.tugilgan_yil);
    const inner = document.getElementById('karta-inner');
    if (!inner) return;

    const bgGradient = type === 'infarkt' ? 'from-red-600 to-red-800' : 'from-purple-600 to-purple-800';
    const initial = p.fio ? p.fio.charAt(0).toUpperCase() : '?';
    const isRahbar = BemorKartaPage._profile?.real_role === 'rahbar';
    const canEdit = !isRahbar && (BemorKartaPage._profile?.role === 'admin' || BemorKartaPage._profile?.role === 'super_admin');
    const isSuperAdmin = !isRahbar && BemorKartaPage._profile?.role === 'super_admin';

    const navList = BemorKartaPage._navList;
    const navIdx  = BemorKartaPage._navIndex;
    const hasPrev = navIdx > 0;
    const hasNext = navIdx >= 0 && navIdx < navList.length - 1;

    inner.innerHTML = `
      <!-- Nav bar -->
      <div class="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <button class="flex items-center gap-2 px-4 py-2.5 bg-white rounded-xl shadow-sm border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 active:scale-95 transition-all" onclick="Router.go('bemorlar')">
          ${icon('arrow-left', 16)} Bemorlar ro'yxati
        </button>

        <div id="karta-nav-bar" class="flex items-center gap-1.5">
          ${BemorKartaPage._renderNavButtons(navList, navIdx, hasPrev, hasNext)}
        </div>
      </div>

      <!-- Header Banner -->
      <div class="bg-gradient-to-r ${bgGradient} rounded-2xl p-6 sm:p-8 mb-6 text-white shadow-lg relative overflow-hidden">
        <div class="absolute top-0 right-0 w-64 h-64 bg-white opacity-5 rounded-full -translate-y-1/2 translate-x-1/4 blur-2xl pointer-events-none"></div>
        <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div class="flex items-center gap-5">
            <div class="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center text-3xl font-bold border-2 border-white/30 shadow-inner backdrop-blur-sm">
              ${initial}
            </div>
            <div>
              <div class="flex items-center gap-3 mb-1 flex-wrap">
                <h2 class="text-2xl font-bold m-0">${p.fio||'Ism kiritilmagan'}</h2>
                ${p.status==='active'
                  ? `<span class="bg-green-500/20 text-green-100 border border-green-400/50 px-2 py-0.5 rounded text-xs font-bold tracking-wide">${t('card.activeUpper')}</span>`
                  : p.status==='chiqarildi'
                  ? `<span class="bg-blue-500/20 text-blue-100 border border-blue-400/50 px-2 py-0.5 rounded text-xs font-bold tracking-wide">${t('card.dischargedUpper')}</span>`
                  : p.status==='otkazildi'
                  ? `<span class="bg-orange-500/30 text-orange-100 border border-orange-400/50 px-2 py-0.5 rounded text-xs font-bold tracking-wide">${t('card.transferredUpper')}</span>`
                  : `<span class="bg-gray-500/50 text-gray-100 border border-gray-400/50 px-2 py-0.5 rounded text-xs font-bold tracking-wide">${t('card.deceasedUpper')}</span>`}
              </div>
              <p class="text-white/80 text-sm font-medium mb-1">
                K/T: <span class="font-bold text-white">${p.kt_no}</span> &nbsp;&bull;&nbsp; ${age ? t('dashboard.ageYears', { age }) : t('card.ageUnknown')} &nbsp;&bull;&nbsp; ${p.viloyat ? esc(I18n.translateText(p.viloyat)) : t('card.regionUnknown')}
              </p>
              <p class="text-white/60 text-xs flex items-center gap-1 mt-2">
                ${icon('clock', 12)} ${t('card.admittedLabel')}: ${Utils.formatDateTime(p.qabul_vaqt)}
              </p>
              ${(p.status === 'chiqarildi' || p.status === 'otkazildi' || p.status === 'vafot') && p._chiqarish?.chiqish_sana ? `
              <p class="text-white/60 text-xs flex items-center gap-1 mt-1">
                ${icon(p.status === 'vafot' ? 'x-circle' : p.status === 'otkazildi' ? 'arrow-right-circle' : 'log-out', 12)}
                ${p.status === 'chiqarildi' ? t('status.discharged') : p.status === 'otkazildi' ? t('status.transferred') : t('status.dead')}: <span class="text-white/80 font-semibold">${Utils.formatDateTime(p._chiqarish.chiqish_sana)}</span>
                ${p._chiqarish.natija ? `<span class="ml-1 opacity-70">— ${esc(I18n.translateText(p._chiqarish.natija))}</span>` : ''}
              </p>` : (p.status === 'chiqarildi' || p.status === 'vafot') ? `
              <p class="text-xs flex items-center gap-1 mt-1 font-bold" style="color:#fde047">
                ⚠️ Chiqarish varaqasi to'ldirilmagan —
                <span class="underline cursor-pointer" onclick="BemorKartaPage.switchTab(5)">Chiqarish tabini to'ldiring</span>
              </p>` : ''}
            </div>
          </div>
          <div class="flex items-center gap-3 flex-wrap">
            ${canEdit ? `
              <button class="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg text-sm font-medium transition-colors flex items-center gap-2" onclick="BemorKartaPage.editPatient()">
                ${icon('edit-3', 16)} Tahrirlash
              </button>` : ''}
            ${type === 'insult' && p.id && !isRahbar && ['user','admin','super_admin'].includes(BemorKartaPage._profile?.role) ? `<span id="bot-yuborish-wrap"></span>` : ''}
            ${p.status==='active' && canEdit ?`
              <button class="px-5 py-2 bg-white text-gray-900 hover:bg-gray-50 rounded-lg text-sm font-bold shadow-md transition-colors flex items-center gap-2" onclick="BemorKartaPage.chiqarishModal()">
                ${icon('log-out', 16)} ${t('card.dischargeAction')}
              </button>
            `:''}
            ${isSuperAdmin ? `
              <button class="px-4 py-2 bg-red-600/90 text-white hover:bg-red-600 rounded-lg text-sm font-bold shadow-md transition-colors flex items-center gap-2" onclick="BemorKartaPage.deletePatient()">
                ${icon('trash-2', 16)} O'chirish
              </button>
            `:''}
          </div>
        </div>
      </div>

      <!-- Status-muolaja nomuvofiqlik ogohlantirishi -->
      ${(p.status === 'vafot' && p.muolaja_turi?.includes("o'tkazildi")) || (p.status === 'otkazildi' && p.muolaja_turi?.toLowerCase().includes('vafot')) ? `
      <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:12px;padding:12px 16px;margin-bottom:16px;color:#92400e;display:flex;gap:10px;align-items:center">
        <span style="font-size:20px">⚠️</span>
        <span>${esc(t('card.statusTreatmentMismatch', { status: I18n.translateText(p.status === 'vafot' ? 'Vafot' : "O'tkazildi"), treatment: I18n.translateText(p.muolaja_turi || '') }))}</span>
      </div>` : ''}

      <!-- Tabs Navigation -->
      <div class="flex items-center gap-2 mb-6 overflow-x-auto pb-2 border-b border-gray-200">
        ${['card.tabOverview', 'card.tabTreatment', 'card.tabCondition', 'card.tabMedia', 'card.tabHandover', 'card.tabDischarge', 'card.tabFollowup', 'card.tabMovement', ...(type === 'insult' && p.id ? ['card.tabNazorat'] : [])].map((key, i) => `
          <button onclick="BemorKartaPage.switchTab(${i})" id="tab-btn-${i}" class="px-5 py-2.5 rounded-full text-sm font-semibold transition-all whitespace-nowrap ${BemorKartaPage._activeTab === i ? 'bg-blue-600 text-white shadow-md' : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'}">
            ${t(key)}${key === 'card.tabNazorat' ? '<span id="nz-tab-badge" style="display:none;background:#ef4444;color:white;font-size:11px;font-weight:800;border-radius:999px;padding:1px 6px;margin-left:6px;line-height:16px"></span>' : ''}
          </button>
        `).join('')}
      </div>

      <!-- Tab Contents -->
      <div id="tab-content" class="min-h-[400px]"></div>
    `;
    BemorKartaPage.loadTab(0);
    initIcons();
    BemorKartaPage._bindKeyNav();
  },

  _bindKeyNav() {
    // Remove any previous listener to avoid duplicates
    if (BemorKartaPage._keyHandler) {
      document.removeEventListener('keydown', BemorKartaPage._keyHandler);
    }
    BemorKartaPage._keyHandler = (e) => {
      // Only fire when no input/textarea/select is focused
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft')  BemorKartaPage.navPrev();
      if (e.key === 'ArrowRight') BemorKartaPage.navNext();
    };
    document.addEventListener('keydown', BemorKartaPage._keyHandler);
  },

  switchTab(idx) {
    // Update buttons
    for (let i=0; i<9; i++) {
      const btn = document.getElementById(`tab-btn-${i}`);
      if (btn) {
        if (i === idx) {
          btn.className = 'px-5 py-2.5 rounded-full text-sm font-semibold transition-all whitespace-nowrap bg-blue-600 text-white shadow-md';
        } else {
          btn.className = 'px-5 py-2.5 rounded-full text-sm font-semibold transition-all whitespace-nowrap bg-white text-gray-600 hover:bg-gray-100 border border-gray-200';
        }
      }
    }
    BemorKartaPage._activeTab = idx;
    BemorKartaPage.loadTab(idx);
  },

  loadTab(idx) {
    const cont = document.getElementById('tab-content');
    if (!cont) return;
    const p = BemorKartaPage._patient;
    const type = BemorKartaPage._type;
    
    // Add fade out/in effect
    cont.classList.remove('animate-fadein');
    void cont.offsetWidth; // trigger reflow
    cont.classList.add('animate-fadein');

    if      (idx===0) BemorKartaPage.renderUmumiy(cont, p, type);
    else if (idx===1) BemorKartaPage.renderDavolash(cont, p, type);
    else if (idx===2) BemorKartaPage.renderHolat(cont, p, type);
    else if (idx===3) BemorKartaPage.renderMultimedia(cont, p, type);
    else if (idx===4) BemorKartaPage.renderShift(cont, p, type);
    else if (idx===5) BemorKartaPage.renderChiqarish(cont, p, type);
    else if (idx===6) BemorKartaPage.renderKuzatuv(cont, p, type);
    else if (idx===7) BemorKartaPage.renderHarakat(cont, p, type);
    else if (idx===8 && type === 'insult') BemorKartaPage.renderNazorat(cont, p);

    initIcons();
  },

  renderUmumiy(el, p, type) {
    const row = (label, val) => `
      <div class="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
        <span class="text-sm text-gray-500">${I18n.translateText(label)}</span>
        <span class="text-sm font-semibold text-gray-900 text-right max-w-[60%]">${val||'—'}</span>
      </div>`;

    // NSTEMI PCI vaqt oynasi (GRACE bo'yicha): yuqori xavf <24 soat, o'rta <72 soat
    const pciWindowHtml = (() => {
      if (type !== 'infarkt') return '';
      const isNSTEMI = (p.infarkt_turi || '').toUpperCase().includes('NSTEMI');
      if (!isNSTEMI || !p.qabul_vaqt) return '';
      const grace = parseInt(p.grace_bali);
      if (isNaN(grace)) return '';
      // Kerakli muddat (soat)
      const limitH = grace > 140 ? 24 : (grace > 108 ? 72 : null);
      if (limitH === null) return ''; // past xavf — invaziv shart emas
      const deadline = new Date(new Date(p.qabul_vaqt).getTime() + limitH*3600000);
      let statusHtml;
      if (p.pci_vaqt) {
        const pciDt = new Date(p.pci_vaqt);
        const onTime = pciDt <= deadline;
        const diffH = ((pciDt - new Date(p.qabul_vaqt)) / 3600000).toFixed(1);
        statusHtml = onTime
          ? `<span style="color:var(--color-success);font-weight:700">✓ ${t('card.pciOnTime', { hours: diffH })}</span>`
          : `<span style="color:#dc2626;font-weight:700">✗ ${t('card.pciLate', { hours: diffH })}</span>`;
      } else {
        const now = new Date();
        const overdue = now > deadline;
        const leftH = ((deadline - now) / 3600000).toFixed(1);
        statusHtml = overdue
          ? `<span style="color:#dc2626;font-weight:700">⚠️ ${t('card.pciOverdue')}</span>`
          : `<span style="color:var(--color-warning);font-weight:700">⏳ ${t('card.pciRemaining', { hours: leftH })}</span>`;
      }
      const riskLabel = grace > 140 ? t('card.highRisk') : t('card.mediumRisk');
      return `
        <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:14px 16px;margin-bottom:16px">
          <div style="font-size:12px;font-weight:800;color:#c2410c;margin-bottom:8px;display:flex;align-items:center;gap:6px">
            ${icon('activity',14)} ${t('card.pciWindowTitle')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px">
            <div><span style="color:#78716c">GRACE:</span> <b>${grace}</b> (${riskLabel})</div>
            <div><span style="color:#78716c">${t('card.pciRequiredWindow')}:</span> <b>&lt; ${t('card.pciHours', { hours: limitH })}</b></div>
            <div style="grid-column:1/3"><span style="color:#78716c">${t('card.pciDeadline')}:</span> <b>${Utils.formatDateTime(deadline.toISOString())}</b></div>
            <div style="grid-column:1/3;padding-top:4px;border-top:1px solid #fed7aa">${statusHtml}</div>
          </div>
        </div>`;
    })();

    // Tug'ilgan sanasini to'g'ri o'qish
    const tugilgan = p.tugilgan_sana || p.tugilgan_yil || '';
    const tugilganDisplay = tugilgan
      ? (tugilgan.includes('-') && tugilgan.length >= 10
          ? new Date(tugilgan).toLocaleDateString('uz-UZ', {day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'})
          : tugilgan)
      : null;

    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="card !mb-0">
          <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0"><h3 class="card-title text-gray-900 flex items-center gap-2">${icon('user', 18)} Shaxsiy ma'lumotlar</h3></div>
          <div class="card-body p-5">
            ${row('Tug\'ilgan sanasi', tugilganDisplay)}
            ${row('Jinsi', p.jins)}
            ${row('Tana vazni', p.vazn ? p.vazn + ' kg' : null)}
            ${row('Bo\'y uzunligi', p.boy ? p.boy + ' sm' : null)}
            ${row('Fuqarolik', p.fuqarolik === 'Chet el' ? '🌍 Chet el fuqarosi' : (p.fuqarolik || null))}
            ${p.fuqarolik === 'Chet el'
              ? row('Doimiy yashash manzili', p.chet_el_davlati ? `🌍 ${esc(p.chet_el_davlati)}` : null)
              : row('Doimiy yashash manzili', (p.yashash_viloyat || p.yashash_tuman)
                  ? `${esc(p.yashash_viloyat || '')}${p.yashash_tuman ? ', ' + esc(p.yashash_tuman) : ''}`
                  : null)}
            ${row('Viloyat', p.viloyat)}
            ${row('Muassasa', I18n.facilityName(p.muassasa))}
            ${row('Murojaat yo\'li', p.murojaat_yoli)}
            ${row('Yuborgan muassasa', I18n.facilityName(p.yuborgan_muassasa))}
          </div>
        </div>
        <div class="card !mb-0">
          <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0"><h3 class="card-title text-gray-900 flex items-center gap-2">${icon('activity', 18)} ${t('card.overviewClinical')}</h3></div>
          <div class="card-body p-5">
            ${row('Qon bosimi', p.qon_bosimi)}
            ${type==='infarkt'?`
              ${row('Infarkt turi', (() => { const t = p.infarkt_turi; if (!t) return null; if (t === 'STEMI' || t.toUpperCase() === 'STEMI') return "O'KS ST elevatsiya bilan (STEMI)"; if (t === 'NSTEMI' || t.toUpperCase() === 'NSTEMI') return "O'KS ST elevatsiyasiz (NSTEMI)"; if (t.includes("O'tkir miokard infarkti")) return "O'tkir miokard infarkti (AMI)"; return t; })())}
              ${row('Killip klassifikatsiyasi', p.killip)}
              ${row('Troponin', p.troponin)}
              ${row('KFK-MB', p.kkfmb)}
              ${row('Puls', p.puls || null)}
              ${row('Savolnoma bali', p.aha_bali ? Calculators.ahaText(p.aha_bali) : null)}
              ${(p.infarkt_turi || '').toUpperCase().includes('NSTEMI') ? row('GRACE Score', (() => {
                const gb = parseInt(p.grace_bali);
                if (isNaN(gb)) return `<span class="text-orange-600">${t('common.notSpecified')}</span>`;
                const r = gb > 140 ? [t('card.highRisk'), '#b91c1c'] : (gb >= 109 ? [t('card.mediumRisk'), '#b45309'] : [t('card.lowRisk'), '#15803d']);
                return `${t('card.scorePoints', { score: gb })} <span style="color:${r[1]}">(${r[0]})</span>`;
              })()) : ''}
            `: `
              ${row('Insult turi', p.insult_turi ? `${esc(I18n.translateText(p.insult_turi))} ${p.mskt ? (Utils.msktDone(p.mskt)
                ? `<span style="background:#dcfce7;color:#166534;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;margin-left:4px;white-space:nowrap">✓ ${t('imaging.confirmed')}</span>`
                : `<span style="background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;margin-left:4px;white-space:nowrap">! ${t('imaging.unconfirmed')}</span>`) : ''}` : null)}
              ${row('NIHSS (qabul)', p.nihss_qabul!=null ? p.nihss_qabul+' ball' : null)}
              ${p.nihss_qabul!=null ? Calculators.tavsiyaHtml(Calculators.nihssTavsiya(p.nihss_qabul, p.insult_turi, p.gcs_bali), p.nihss_qabul, 'NIHSS') : ''}
              ${row('GCS (Glazgo)', p.gcs_bali!=null ? p.gcs_bali+' ball' : null)}
              ${p.gcs_bali!=null ? Calculators.tavsiyaHtml(Calculators.gcsTavsiya(p.gcs_bali), p.gcs_bali, 'Glazgo (GCS)') : ''}
              ${row('Puls', p.puls || null)}
              ${row('Savolnoma bali', p.aha_bali!=null ? Calculators.ahaText(p.aha_bali) : null)}
              ${row(t('imaging.editBlock'), p.mskt ? `${I18n.translateText(p.mskt)}${Utils.msktDone(p.mskt) ? ` (${p.tasvir_turi === 'MRT' ? t('imaging.mri') : t('imaging.ct')})` : (p.tasvir_yoq_sababi ? ' — ' + esc(I18n.translateText(p.tasvir_yoq_sababi)) : '')}` : null)}
              ${p.mskt_angiografiya ? row('MSKT angiografiya', p.mskt_angiografiya) : ''}
              ${p.aspects_ball!=null ? row('ASPECTS', p.aspects_ball + ' / 10') : ''}
              ${p.okklyuziya_segmenti ? row('Okklyuziya segmenti', p.okklyuziya_segmenti) : ''}
              ${Calculators.tavsiyaHtml(
                  Calculators.taktikaTavsiya(p.aspects_ball, p.okklyuziya_segmenti, p.insult_turi, p.mskt_angiografiya),
                  '', 'Davolash taktikasi')}
            `}
            ${row('Asosiy muolaja', p.muolaja_turi)}
            ${p.otkazilgan_muassasa ? row('O\'tkazilgan muassasa', I18n.facilityName(p.otkazilgan_muassasa)) : ''}
          </div>
        </div>
        <div class="card !mb-0">
          <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0"><h3 class="card-title text-gray-900 flex items-center gap-2">${icon('clock', 18)} ${t('card.overviewTimes')}</h3></div>
          <div class="card-body p-5">
            ${row('Kasallik turi', p.birlamchi_yoki_takroriy)}
            ${row('Simptomlar boshlanishi', p.simptom_vaqt)}
            ${p.reperfuziya_rad_sababi ? row(t('card.reperfusionReason'), esc(p.reperfuziya_rad_sababi)) : ''}
            ${row('Shifoxonaga keldi', Utils.formatDateTime(p.qabul_vaqt))}
            ${type==='infarkt' ? `
              ${row('Tez yordam yetib keldi', Utils.formatDateTime(p.tez_yordam_kelgan_vaqt))}
              ${p.ekg_vaqti_ts ? row('EKG o\'tkazildi', Utils.formatDateTime(p.ekg_vaqti_ts)) : (p.ekg_vaqti ? row('EKG vaqti', p.ekg_vaqti) : '')}
              ${p.tlt_vaqt ? row('TLT o\'tkazildi', Utils.formatDateTime(p.tlt_vaqt)) : ''}
              ${p.pci_vaqt ? row('PCI/Groin vaqti', Utils.formatDateTime(p.pci_vaqt)) : ''}
            ` : `
              ${row('Tez yordam yetib keldi', Utils.formatDateTime(p.tez_yordam_kelgan_vaqt))}
              ${p.kt_vaqti ? row('KT/MSKT o\'tkazildi', Utils.formatDateTime(p.kt_vaqti)) : ''}
              ${p.trombolizis_vaqti ? row('Trombolizis o\'tkazildi', Utils.formatDateTime(p.trombolizis_vaqti)) : ''}
              ${p.trombektomiya_vaqti ? row('Trombektomiya o\'tkazildi', Utils.formatDateTime(p.trombektomiya_vaqti)) : ''}
            `}
            ${p.reabilitatsiya_boshlangan_vaqt ? row('Reabilitatsiya boshlandi', Utils.formatDateTime(p.reabilitatsiya_boshlangan_vaqt)) : ''}
          </div>
          ${pciWindowHtml ? `<div class="px-5 pb-5">${pciWindowHtml}</div>` : ''}
        </div>
        <div class="card !mb-0 lg:col-span-2">
          <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0"><h3 class="card-title text-gray-900 flex items-center gap-2">${icon('alert-triangle', 18)} Xavf omillari</h3></div>
          <div class="card-body p-5">
            <div class="mb-4">
              <span class="text-sm text-gray-500 block mb-2">Qayd etilgan xavf omillari:</span>
              <div class="flex flex-wrap gap-2">
                ${(() => {
                  let xavfRaw = p.xavf_omil || p.xavf_omillari;
                  let xavf = [];
                  if (Array.isArray(xavfRaw)) {
                    xavf = xavfRaw;
                  } else if (typeof xavfRaw === 'string') {
                    if (xavfRaw.startsWith('[')) {
                      try { xavf = JSON.parse(xavfRaw); } 
                      catch(e) { xavf = xavfRaw.split(',').map(s=>s.trim()); }
                    } else if (xavfRaw.startsWith('{')) {
                      // Postgres array syntax support e.g. "{item1, item2}"
                      xavf = xavfRaw.replace(/^{|}$/g, '').split(',').map(s=>s.trim());
                    } else {
                      xavf = xavfRaw.split(',').map(s=>s.trim()).filter(Boolean);
                    }
                  }
                  
                  return xavf.length > 0
                    ? xavf.map(o => `<span class="px-3 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs font-semibold">${o}</span>`).join('')
                    : '<span class="text-sm text-gray-400">Hech qanday xavf omili kiritilmagan</span>';
                })()}
              </div>
            </div>
            
            ${p.otkazilgan_muassasa ? `
            <div class="mt-4 p-5 bg-blue-50 border border-blue-200 rounded-2xl">
              <h4 class="text-sm font-bold text-blue-800 mb-4 flex items-center gap-2">${icon('git-branch', 18)} Bemor xarakati (Flow)</h4>
              <div class="relative pl-6 border-l-2 border-blue-200 space-y-6">
                <div class="relative">
                  <div class="absolute -left-[31px] top-1 w-4 h-4 bg-blue-500 rounded-full border-2 border-white shadow-sm"></div>
                  <div class="font-bold text-gray-900 text-sm">Qabul qilindi</div>
                  <div class="text-xs text-gray-500">${I18n.facilityName(p.muassasa)} (${Utils.formatDateTime(p.qabul_vaqt)})</div>
                </div>
                <div class="relative">
                  <div class="absolute -left-[31px] top-1 w-4 h-4 bg-orange-500 rounded-full border-2 border-white shadow-sm"></div>
                  <div class="font-bold text-gray-900 text-sm">Yo'naltirildi</div>
                  <div class="text-xs text-gray-500">${I18n.facilityName(p.otkazilgan_muassasa)}${p._chiqarish?.chiqish_sana ? ` (${Utils.formatDateTime(p._chiqarish.chiqish_sana)})` : ''}</div>
                </div>
              </div>
            </div>
            ` : ''}

            ${p.asoratlar ? `
            <div class="mt-4 p-4 bg-red-50 border border-red-100 rounded-xl">
              <span class="text-sm text-red-800 font-bold block mb-1 flex items-center gap-2">${icon('alert-circle', 16)} Kuzatilgan asoratlar:</span>
              <span class="text-sm text-red-700">${Array.isArray(p.asoratlar) ? p.asoratlar.join(', ') : p.asoratlar}</span>
            </div>` : ''}

            ${p.shifokor_fio ? `
            <div class="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
              <span class="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 flex-shrink-0">${icon('stethoscope', 18)}</span>
              <div>
                <div class="text-xs text-gray-500 font-medium">Ro'yxatga olgan shifokor</div>
                <div class="text-sm font-bold text-gray-900">${esc(p.shifokor_fio)}</div>
                ${p.shifokor_tel ? `<div class="text-xs text-blue-600 mt-0.5"><a href="tel:${esc(p.shifokor_tel)}">${esc(p.shifokor_tel)}</a></div>` : ''}
              </div>
            </div>` : ''}
          </div>
        </div>
      </div>
    `;
  },

  // ===== Sana/soat tanlash yordamchilari (retro kiritilgan bemorlar uchun) =====
  // Ketgan bemorda kataklar bo'sh boshlanadi — operator majburan tanlaydi
  vaqtInputsHtml(p, prefix) {
    const ketgan = ['chiqarildi', 'otkazildi', 'vafot'].includes(p.status);
    const chiqRaw = p._chiqarish?.chiqish_sana ? String(p._chiqarish.chiqish_sana) : '';
    const nowTk = new Date(Date.now() + 5*3600000).toISOString();
    const maxSana = ketgan && chiqRaw
      ? (chiqRaw.length <= 10 ? chiqRaw : new Date(new Date(chiqRaw).getTime() + 5*3600000).toISOString().slice(0,10))
      : nowTk.slice(0,10);
    return `
      <div class="form-group">
        <label class="form-label ${ketgan ? 'required' : ''}">Sana va soat</label>
        <div class="grid grid-cols-2 gap-2">
          <input id="${prefix}-sana" type="date" class="form-input"
            value="${ketgan ? '' : nowTk.slice(0,10)}"
            min="${p.qabul_vaqt ? new Date(new Date(p.qabul_vaqt).getTime() + 5*3600000).toISOString().slice(0,10) : ''}"
            max="${maxSana}">
          <input id="${prefix}-soat" type="time" class="form-input" value="${ketgan ? '' : nowTk.slice(11,16)}">
        </div>
        ${ketgan ? `<p class="text-xs text-orange-600 font-medium mt-1">Bemor ketgan — yozuvning haqiqiy sanasi va soatini tanlang</p>` : ''}
      </div>`;
  },

  // Tanlangan vaqtni o'qib tekshiradi. Xatolikda toast ko'rsatib null qaytaradi.
  readVaqt(prefix) {
    const sanaVal = document.getElementById(`${prefix}-sana`)?.value || '';
    const soatVal = document.getElementById(`${prefix}-soat`)?.value || '';
      if (!sanaVal || !soatVal) { showToast(t('validation.dateTimeRequired'), 'warning'); return null; }
    const vaqtDate = new Date(`${sanaVal}T${soatVal}:00+05:00`);
      if (vaqtDate > new Date()) { showToast(t('validation.timeFuture'), 'warning'); return null; }
    const p = BemorKartaPage._patient;
    if (p?.qabul_vaqt && vaqtDate < new Date(p.qabul_vaqt)) {
        showToast(t('validation.timeBeforeAdmission'), 'warning'); return null;
    }
    if (['chiqarildi', 'otkazildi', 'vafot'].includes(p?.status) && p?._chiqarish?.chiqish_sana) {
      const raw = String(p._chiqarish.chiqish_sana);
      const chiqLimit = raw.length <= 10 ? new Date(raw + 'T23:59:59+05:00') : new Date(raw);
      if (vaqtDate > chiqLimit) {
        showToast(t('validation.timeAfterDischarge'), 'warning'); return null;
      }
    }
    return vaqtDate.toISOString();
  },

  async renderHolat(el, p, type) {
    const HOLATLAR = ['Yaxshi', 'Qoniqarli', "Og'ir", "Juda og'ir", 'Kritik'];
    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-1">
          <div class="card sticky top-6 border-t-4 border-t-blue-500">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('plus-circle', 18)} ${t('card.newMeasurement')}</h3>
            </div>
            <div class="card-body p-5">
              <div class="form-group">
                <label class="form-label required">Bemor holati</label>
                <select id="holat-holat" class="form-select">
              <option value="">${t('select.placeholder')}</option>
                  ${HOLATLAR.map(h => `<option value="${esc(h)}">${esc(I18n.translateText(h))}</option>`).join('')}
                </select>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div class="form-group">
                  <label class="form-label">Qon bosimi</label>
                  <input id="holat-qb" class="form-input font-mono" placeholder="120/80"/>
                </div>
                <div class="form-group">
                  <label class="form-label">Puls</label>
                  <input id="holat-puls" type="number" class="form-input" placeholder="72"/>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Harorat (°C)</label>
                <input id="holat-temp" type="number" step="0.1" class="form-input" placeholder="36.6"/>
              </div>
              ${BemorKartaPage.vaqtInputsHtml(p, 'holat')}
              <div class="form-group">
                <label class="form-label">Izoh</label>
            <textarea id="holat-izoh" class="form-textarea" rows="2" placeholder="${t('patientCard.notesPlaceholder')}"></textarea>
              </div>
              <button class="btn btn-primary w-full mt-2 flex items-center justify-center gap-2" id="btn-holat-save" onclick="BemorKartaPage.saveHolat()">
                ${icon('save', 18)} ${t('common.save')}
              </button>
            </div>
          </div>
        </div>
        <div class="lg:col-span-2">
          <div class="card">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('activity', 18)} ${t('card.conditionHistory')}</h3>
            </div>
            <div class="card-body p-0" id="holat-history">
              <div class="flex justify-center py-8"><div class="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>
            </div>
          </div>
        </div>
      </div>`;
    try {
      const records = await DB.getHolatDinamikasi(p.kt_no, p.id);
      const el2 = document.getElementById('holat-history');
      if (!el2) return;
      if (records.length === 0) {
        el2.innerHTML = `<div class="py-10 text-center text-gray-400">${icon('inbox', 32, 'mx-auto mb-2')}<p class="text-sm mt-2">${t('card.noMeasurements')}</p></div>`;
        initIcons(); return;
      }
      const holatColor = { 'Yaxshi':'text-green-600 bg-green-50 border-green-200', 'Qoniqarli':'text-blue-600 bg-blue-50 border-blue-200', "Og'ir":'text-orange-600 bg-orange-50 border-orange-200', "Juda og'ir":'text-red-600 bg-red-50 border-red-200', 'Kritik':'text-red-800 bg-red-100 border-red-300' };
      el2.innerHTML = `<table class="w-full text-sm">
        <thead class="bg-gray-50 border-b border-gray-100">
          <tr>
            <th class="p-3 text-left text-xs font-bold text-gray-500 uppercase">${t('card.dateTime')}</th>
            <th class="p-3 text-left text-xs font-bold text-gray-500 uppercase">${t('card.condition')}</th>
            <th class="p-3 text-left text-xs font-bold text-gray-500 uppercase">${t('card.bp')}</th>
            <th class="p-3 text-left text-xs font-bold text-gray-500 uppercase">${t('card.pulse')}</th>
            <th class="p-3 text-left text-xs font-bold text-gray-500 uppercase">${t('card.temperature')}</th>
            <th class="p-3 text-left text-xs font-bold text-gray-500 uppercase">${t('card.doctorName')}</th>
          </tr>
        </thead>
        <tbody>
          ${records.map(r => `
            <tr class="border-b border-gray-50 hover:bg-gray-50">
              <td class="p-3 text-xs text-gray-500 whitespace-nowrap">${Utils.formatDateTime(r.created_at)}</td>
              <td class="p-3"><span class="px-2 py-0.5 rounded-lg border text-xs font-bold ${holatColor[r.holat]||'text-gray-600 bg-gray-50 border-gray-200'}">${r.holat ? esc(I18n.translateText(r.holat)) : '—'}</span></td>
              <td class="p-3 font-mono text-xs">${esc(r.qon_bosimi||'—')}</td>
              <td class="p-3 text-xs">${r.puls ? esc(r.puls) + ' ' + t('units.bpm') : '—'}</td>
              <td class="p-3 text-xs">${r.temperatura ? esc(r.temperatura) + '°C' : '—'}</td>
              <td class="p-3 text-xs text-gray-500">${esc(r.shifokor_fio||'—')}</td>
            </tr>
            ${r.izoh ? `<tr class="border-b border-gray-50 bg-gray-50/50"><td colspan="6" class="px-3 pb-2 text-xs text-gray-500 italic">"${esc(r.izoh)}"</td></tr>` : ''}
          `).join('')}
        </tbody>
      </table>`;
      initIcons();
    } catch(err) {
      const el2 = document.getElementById('holat-history');
      if (el2) el2.innerHTML = `<div class="p-6 text-center text-red-500">Xatolik: ${esc(err.message)}</div>`;
    }
  },

  async saveHolat() {
    const holat = document.getElementById('holat-holat')?.value;
    if (!holat) { showToast(t('patientCard.selectCondition'), 'warning'); return; }
    const vaqt = BemorKartaPage.readVaqt('holat');
    if (!vaqt) return;
    const btn = document.getElementById('btn-holat-save');
    setLoading(btn, true);
    try {
      const profile = await Profile.getCurrent();
      await DB.addHolatDinamikasi({
        kt_no: BemorKartaPage._patient.kt_no,
        qabul_id: BemorKartaPage._patient.id || null,
        registr_turi: BemorKartaPage._type,
        created_at: vaqt,
        holat,
        qon_bosimi: document.getElementById('holat-qb')?.value || null,
        puls: document.getElementById('holat-puls')?.value ? parseInt(document.getElementById('holat-puls').value) : null,
        temperatura: document.getElementById('holat-temp')?.value ? parseFloat(document.getElementById('holat-temp').value) : null,
        izoh: document.getElementById('holat-izoh')?.value || null,
        shifokor_fio: await Profile.currentName()
      });
      showToast(t('patientCard.measurementSaved'), 'success');
      BemorKartaPage.loadTab(2);
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  async renderDavolash(el, p, type) {
    const muolajaList = type === 'infarkt'
      ? APP_CONFIG.DINAMIKA_MUOLAJALAR
      : APP_CONFIG.DINAMIKA_MUOLAJALAR_INSULT;
    const activeClass = type === 'infarkt'
      ? 'border-red-500 bg-red-50 text-red-700'
      : 'border-purple-500 bg-purple-50 text-purple-700';
    const dotClass = type === 'infarkt'
      ? 'bg-red-500 border-red-500'
      : 'bg-purple-500 border-purple-500';
    const borderColor = type === 'infarkt' ? 'border-t-red-500' : 'border-t-purple-500';

    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-1">
          <div class="card sticky top-6 border-t-4 ${borderColor}">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('plus-circle', 18)} ${t('card.addTreatment')}</h3>
            </div>
            <div class="card-body p-5">
              <div class="grid grid-cols-1 gap-2 mb-4" id="din-muolaja-list">
                ${muolajaList.map(item => `
                  <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all border-gray-200 hover:bg-gray-50 text-gray-600">
                    <input type="radio" name="din-muolaja" value="${item}" class="hidden">
                    <div class="w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 border-gray-300 bg-white"></div>
                    <span class="text-sm">${I18n.translateText(item)}</span>
                  </label>`).join('')}
              </div>
              <div id="din-otkazish-div" class="form-group mt-3 p-3 bg-orange-50 border border-orange-200 rounded-xl" style="display:none">
                <label class="form-label required text-orange-900" id="din-otkazish-label">Qaysi muassasaga o'tkaziladi?</label>
                <select id="din-otkazilgan-muassasa" class="form-select mt-1">
                <option value="">${t('institution.choose')}</option>
                  ${Object.values(APP_CONFIG.MUASSASALAR).flat().sort().map(m=>`<option value="${m}">${I18n.facilityName(m)}</option>`).join('')}
                <option value="__boshqa__">${t('institution.notListed')}</option>
                </select>
                <small id="din-otkaz-hint" class="text-xs text-blue-700 block mt-1"></small>
              <input id="din-otkazilgan-muassasa-custom" type="text" class="form-input mt-2" placeholder="${t('institution.enterName')}" style="display:none">
              </div>
              ${(() => {
                // Ketgan bemor uchun sana bo'sh qoladi — operator majburan tanlaydi
                const ketgan = ['chiqarildi', 'otkazildi', 'vafot'].includes(p.status);
                const chiqRaw = p._chiqarish?.chiqish_sana ? String(p._chiqarish.chiqish_sana) : '';
                const maxSana = ketgan && chiqRaw
                  ? (chiqRaw.length <= 10 ? chiqRaw : new Date(new Date(chiqRaw).getTime() + 5*3600000).toISOString().slice(0,10))
                  : new Date(Date.now() + 5*3600000).toISOString().slice(0,10);
                return `
                <div class="form-group mt-3">
                  <label class="form-label ${ketgan ? 'required' : ''}">Muolaja sanasi va soati</label>
                  <div class="grid grid-cols-2 gap-2">
                    <input id="din-sana" type="date" class="form-input"
                      value="${ketgan ? '' : new Date(Date.now() + 5*3600000).toISOString().slice(0,10)}"
                      min="${p.qabul_vaqt ? new Date(new Date(p.qabul_vaqt).getTime() + 5*3600000).toISOString().slice(0,10) : ''}"
                      max="${maxSana}">
                    <input id="din-soat" type="time" class="form-input"
                      value="${ketgan ? '' : new Date(Date.now() + 5*3600000).toISOString().slice(11,16)}">
                  </div>
                  <p class="text-xs ${ketgan ? 'text-orange-600 font-medium' : 'text-gray-400'} mt-1">
                    ${ketgan
                      ? t('card.treatmentAfterDeparture', { status: p.status === 'vafot' ? t('status.dead') : p.status === 'otkazildi' ? t('status.transferred') : t('status.discharged') })
                      : t('card.treatmentActualTime')}
                  </p>
                </div>`;
              })()}
              <div class="form-group mt-3">
                <label class="form-label">Qo'shimcha izoh</label>
            <textarea id="din-izoh" class="form-textarea" rows="2" placeholder="${t('common.optional')}"></textarea>
              </div>
              <button class="btn btn-primary w-full mt-4 flex items-center justify-center gap-2" id="btn-davolash-save" onclick="BemorKartaPage.saveDavolash()">
                ${icon('save', 18)} Saqlash
              </button>
            </div>
          </div>
        </div>
        <div class="lg:col-span-2">
          <div class="card">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('history', 18)} ${t('card.treatmentHistory')}</h3>
            </div>
            <div class="card-body p-5 bg-gray-50/50 min-h-[300px]" id="din-history">
              <div class="flex justify-center py-8"><div class="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>
            </div>
          </div>
        </div>
      </div>`;

    // Radio vizual
    el.querySelectorAll('input[name="din-muolaja"]').forEach(input => {
      input.addEventListener('change', () => {
        el.querySelectorAll('input[name="din-muolaja"]').forEach(r => {
          const lbl = r.closest('label');
          lbl.className = 'flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all border-gray-200 hover:bg-gray-50 text-gray-600';
          lbl.querySelector('div').className = 'w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 border-gray-300 bg-white';
          lbl.querySelector('div').innerHTML = '';
        });
        const lbl = input.closest('label');
        lbl.className = `flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all ${activeClass} font-medium shadow-sm`;
        const dot = lbl.querySelector('div');
        dot.className = `w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 ${dotClass} text-white`;
        dot.innerHTML = '<div class="w-2 h-2 bg-white rounded-full"></div>';

        BemorKartaPage.onDinMuolajaChange(input.value);
      });
    });

    // Muassasa "Boshqa" tanlanganda qo'lda kiritish maydonini ko'rsatish
    const muassasaSelect = document.getElementById('din-otkazilgan-muassasa');
    if (muassasaSelect) {
      muassasaSelect.addEventListener('change', () => {
        const customInput = document.getElementById('din-otkazilgan-muassasa-custom');
        if (customInput) {
          const isBoshqa = muassasaSelect.value === '__boshqa__';
          customInput.style.display = isBoshqa ? 'block' : 'none';
          if (!isBoshqa) customInput.value = '';
        }
      });
    }

    // Tarixni yuklash
    try {
      const records = await DB.getDinamikaMuolajalar(p.kt_no, p.id);
      const histEl = document.getElementById('din-history');
      if (!histEl) return;
      if (records.length === 0 && !p.muolaja_turi) {
        histEl.innerHTML = `<div class="text-center py-10 text-gray-400">${icon('inbox', 32, 'mx-auto mb-2')} <p class="text-sm">${t('card.noProcedures')}</p></div>`;
        initIcons();
        return;
      }
      // Qabul muolajasini birinchi yozuv sifatida ko'rsatish
      const initial = p.muolaja_turi ? `
        <div class="flex gap-4 ${records.length ? 'mb-4' : ''}">
          <div class="flex flex-col items-center">
            <div class="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">1</div>
            ${records.length ? '<div class="w-0.5 bg-gray-200 flex-1 mt-1"></div>' : ''}
          </div>
          <div class="pb-4 flex-1">
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-bold text-blue-600 uppercase">${t('card.admissionTreatment')}</span>
              <span class="text-xs text-gray-400">${Utils.formatDateTime(p.qabul_vaqt)}</span>
            </div>
            <p class="text-sm font-semibold text-gray-800">${esc(I18n.translateText(p.muolaja_turi))}</p>
          </div>
        </div>` : '';
      // Tahrirlash huquqi — admin va super_admin
      const canEdit = BemorKartaPage._profile?.real_role !== 'rahbar' && ['admin','super_admin'].includes(BemorKartaPage._profile?.role);
      histEl.innerHTML = initial + records.map((r, i) => `
        <div class="flex gap-4 ${i < records.length - 1 ? 'mb-4' : ''}">
          <div class="flex flex-col items-center">
            <div class="w-9 h-9 rounded-full ${type==='infarkt'?'bg-red-500':'bg-purple-500'} flex items-center justify-center text-white text-xs font-bold flex-shrink-0">${i + 2}</div>
            ${i < records.length - 1 ? '<div class="w-0.5 bg-gray-200 flex-1 mt-1"></div>' : ''}
          </div>
          <div class="pb-4 flex-1 group">
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-bold ${type==='infarkt'?'text-red-600':'text-purple-600'} uppercase">${t('card.followupTreatment')}</span>
              <span class="text-xs text-gray-400">${Utils.formatDateTime(r.created_at)}</span>
              ${canEdit ? `
                <div class="ml-auto flex gap-1">
                  <button onclick="BemorKartaPage.editDinamika('${r.id}')" title="${t('common.edit')}"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 transition-colors">${icon('pencil',14)}</button>
                  <button onclick="BemorKartaPage.deleteDinamika('${r.id}')" title="${t('common.delete')}"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 border border-slate-200 transition-colors">${icon('trash-2',14)}</button>
                </div>` : ''}
            </div>
            <p class="text-sm font-semibold text-gray-800">${esc(I18n.translateText(r.muolaja_turi))}</p>
            ${r.izoh ? `<p class="text-xs text-gray-500 mt-1 italic">"${esc(r.izoh)}"</p>` : ''}
            <p class="text-xs text-gray-400 mt-1">— ${esc(BemorKartaPage._drName(r.shifokor_fio))}</p>
          </div>
        </div>`).join('');
      // Tahrirlash uchun yozuvlarni saqlab qo'yamiz
      BemorKartaPage._dinRecords = records;
      initIcons();
    } catch(err) {
      const histEl = document.getElementById('din-history');
      if (histEl) histEl.innerHTML = `<div class="p-6 text-center text-red-500">Xatolik: ${esc(err.message)}</div>`;
    }
  },

  // Tahrirlash oynasidan GRACE kalkulyatorini ochish.
  // Kalkulyator avtomatik to'ldirish uchun InfarktYangiPage._data ni o'qiydi —
  // shuning uchun unga joriy bemor qiymatlarini beramiz (forma qayta ochilganda o'zi tozalanadi).
  openGraceCalc() {
    const p = BemorKartaPage._patient || {};
    if (typeof InfarktYangiPage !== 'undefined') {
      InfarktYangiPage._data = {
        tugilgan_sana: p.tugilgan_sana || p.tugilgan_yil || '',
        killip:        p.killip || '',
        qon_bosimi:    document.getElementById('edit-qb')?.value || p.qon_bosimi || '',
        puls:          document.getElementById('edit-puls')?.value || p.puls || '',
        troponin:      document.getElementById('edit-troponin')?.value || p.troponin || '',
        kkfmb:         document.getElementById('edit-kkfmb')?.value || p.kkfmb || '',
        ekg_natija:    p.ekg_natija || []
      };
    }
    Calculators.openGRACE('edit-grace');
  },

  // Shifokor ismini ko'rsatish — "Dr." ikki marta chiqmasin
  _drName(v) {
    const s = (v || '').trim();
    if (!s) return 'Noma\'lum';
    return /^dr\.?\s/i.test(s) ? s : 'Dr. ' + s;
  },

  // Dinamik muolaja tanlanganda: o'tkazish oynasini boshqarish.
  // Agar muolaja apparat talab qilsa-yu, bemor yotgan muassasada u bo'lmasa —
  // bloklamaymiz, balki imkoniyati bor muassasaga yo'naltirish oynasini ochamiz.
  async onDinMuolajaChange(value) {
    const otkazDiv = document.getElementById('din-otkazish-div');
    const saveBtn  = document.getElementById('btn-davolash-save');
    const labelEl  = document.getElementById('din-otkazish-label');
    const isOtkTanlov = value.includes("Boshqa muassasaga o'tkazildi");
    BemorKartaPage._dinTalab = null;

    // Qaysi apparat kerak: MSKT yoki angiografiya
    let talab = null;
    if (!isOtkTanlov) {
      const v = (value || '').toLowerCase();
      if (v.includes('mskt')) talab = 'mskt';
      else if (DB.muolajaAngioKerak(value)) talab = 'angiografiya';
    }

    let majburiy = false;
    let joyMuassasa = '';
    if (talab) {
      const p = BemorKartaPage._patient;
      joyMuassasa = p?.otkazilgan_muassasa || p?.muassasa || '';
      const imk = await DB.getMuassasaImkoniyat(joyMuassasa).catch(() => null);
      const bor = talab === 'mskt' ? imk?.mskt_bor : imk?.angiografiya_bor;
      if (imk && bor === false) {
        majburiy = true;
        BemorKartaPage._dinTalab = talab;
      }
    }

    const apparat = talab === 'mskt' ? 'MSKT' : t('capabilities.angiography');
    const koretish = isOtkTanlov || majburiy;
    if (otkazDiv) otkazDiv.style.display = koretish ? 'block' : 'none';
    if (labelEl) {
      labelEl.innerHTML = majburiy
        ? `⚠️ <b>${esc(I18n.facilityName(joyMuassasa))}</b> ${t('card.deviceUnavailableAtFacility', {device: apparat})}<br>${t('card.transferDestinationQuestion')}`
        : t('card.transferDestinationQuestion');
    }
    if (majburiy) {
      showToast(t('facility.treatmentUnavailable', { institution: I18n.facilityName(joyMuassasa), equipment: apparat, treatment: I18n.translateText(value) }) + ' ' +
        t('card.selectCapableFacility'), 'warning', 9000);
      otkazDiv?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (koretish) BemorKartaPage.refreshDinMuassasa(majburiy ? talab : value);

    if (saveBtn) {
      saveBtn.className = `${koretish ? 'btn btn-warning' : 'btn btn-primary'} w-full mt-4 flex items-center justify-center gap-2`;
      saveBtn.innerHTML = `${icon(koretish ? 'log-out' : 'save', 18)} ${koretish ? 'Yo\'naltirish' : 'Saqlash'}`;
      initIcons();
    }
  },

  // Dinamik o'tkazishda muassasa ro'yxatini imkoniyat bo'yicha filtrlash.
  // sabab — muolaja matni yoki to'g'ridan-to'g'ri talab kodi ('mskt' | 'angiografiya')
  async refreshDinMuassasa(sabab) {
    const sel = document.getElementById('din-otkazilgan-muassasa');
    if (!sel) return;
    const talab = (sabab === 'mskt' || sabab === 'angiografiya') ? sabab : DB.muassasaTalab(sabab);
    const current = sel.value || '';
    let names = null;
    if (talab) {
      try {
        const list = await DB.getMuassasalarFiltered(talab, null);
        if (list.length) names = list.map(x => x.nomi);
      } catch (e) { /* jadval hali yaratilmagan — to'liq ro'yxat */ }
    }
    const filtered = !!names;
    if (!names) names = Object.values(APP_CONFIG.MUASSASALAR).flat().sort();
    if (current && current !== '__boshqa__' && !names.includes(current)) names = [current, ...names];
      sel.innerHTML = `<option value="">${t('institution.choose')}</option>` +
      names.map(m => `<option value="${esc(m)}" ${current === m ? 'selected' : ''}>${esc(I18n.facilityName(m))}</option>`).join('') +
        `<option value="__boshqa__" ${current === '__boshqa__' ? 'selected' : ''}>${t('institution.notListed')}</option>`;
    const hint = document.getElementById('din-otkaz-hint');
    if (hint) hint.textContent = (talab && filtered)
      ? `Faqat ${talab === 'mskt' ? 'MSKT' : 'angiografiya'} imkoniyati bor ${names.length} ta muassasa ko'rsatilmoqda`
      : '';
  },

  async saveDavolash() {
    const selected = document.querySelector('input[name="din-muolaja"]:checked')?.value;
    if (!selected) { showToast(t('treatment.select'), 'warning'); return; }
    // Majburiy yo'naltirish — muassasada kerakli apparat yo'q (onDinMuolajaChange aniqlaydi)
    const talabMajburiy = BemorKartaPage._dinTalab || null;
    const isOtk = selected.includes("Boshqa muassasaga o'tkazildi") || !!talabMajburiy;
    const muassasaSelectVal = document.getElementById('din-otkazilgan-muassasa')?.value || '';
    const otkazilganMuassasa = muassasaSelectVal === '__boshqa__'
      ? (document.getElementById('din-otkazilgan-muassasa-custom')?.value || '').trim()
      : muassasaSelectVal;
    if (isOtk && !otkazilganMuassasa) {
      showToast(talabMajburiy
        ? `Bemor yuboriladigan muassasani tanlang (${talabMajburiy === 'mskt' ? 'MSKT' : 'angiografiya'} imkoniyati bor)`
        : 'Muassasa nomini kiriting', 'warning');
      return;
    }
    const izoh = document.getElementById('din-izoh')?.value || '';
    // Tanlangan sana+soat Toshkent (+05:00) vaqti sifatida qabul qilinadi
    const sanaVal = document.getElementById('din-sana')?.value || '';
    const soatVal = document.getElementById('din-soat')?.value || '';
    if (!sanaVal || !soatVal) { showToast(t('treatment.dateTime'), 'warning'); return; }
    const vaqtVal = `${sanaVal}T${soatVal}`;
    const vaqtDate = new Date(vaqtVal + ':00+05:00');
    if (vaqtDate > new Date()) {
      showToast(t('treatment.future'), 'warning'); return;
    }
    const pQabul = BemorKartaPage._patient?.qabul_vaqt;
    if (pQabul && vaqtDate < new Date(pQabul)) {
      showToast(t('treatment.beforeAdmission'), 'warning'); return;
    }
    // Ketgan bemor uchun — chiqarilgan vaqtdan keyingi muolaja taqiqlanadi
    const pStatus = BemorKartaPage._patient?.status;
    const chiqRaw = BemorKartaPage._patient?._chiqarish?.chiqish_sana;
    if (['chiqarildi', 'otkazildi', 'vafot'].includes(pStatus) && chiqRaw) {
      const raw = String(chiqRaw);
      const chiqLimit = raw.length <= 10 ? new Date(raw + 'T23:59:59+05:00') : new Date(raw);
      if (vaqtDate > chiqLimit) {
        showToast(t('treatment.afterDischarge'), 'warning'); return;
      }
    }
    const muolajaVaqti = vaqtDate.toISOString();
    const btn = document.getElementById('btn-davolash-save');
    setLoading(btn, true);
    try {
      const p = BemorKartaPage._patient;
      const profile = await Profile.getCurrent();
      // Majburiy yo'naltirishda yozuv "o'tkazildi" sifatida saqlanadi —
      // muolaja bu muassasada bajarilmagan, faqat rejalashtirilgan
      const otkazOption = (BemorKartaPage._type === 'infarkt'
        ? APP_CONFIG.DINAMIKA_MUOLAJALAR : APP_CONFIG.DINAMIKA_MUOLAJALAR_INSULT)
        .find(m => m.startsWith("Boshqa muassasaga o'tkazildi"));
      const saqlanMuolaja = talabMajburiy ? (otkazOption || selected) : selected;
      const finalIzoh = talabMajburiy
        ? `${selected} uchun yo'naltirildi | O'tkazilgan: ${otkazilganMuassasa}${izoh ? ' | ' + izoh : ''}`
        : (isOtk
            ? `O'tkazilgan: ${otkazilganMuassasa}${izoh ? ' | ' + izoh : ''}`
            : (izoh || null));
      await DB.addDinamikaMuolaja({
        kt_no: p.kt_no,
        qabul_id: p.id || null,
        registr_turi: BemorKartaPage._type,
        muolaja_turi: saqlanMuolaja,
        izoh: finalIzoh,
        shifokor_fio: await Profile.currentName(),
        ...(muolajaVaqti ? { created_at: muolajaVaqti } : {})
      });
      if (isOtk) {
        // Bemorning joriy (oxirgi) muassasasi — undan yangi muassasaga o'tkaziladi
        const oldTransfers = await TransferLog.getByKtNo(p.kt_no, p.id).catch(() => []);
        const currentMuassasa = oldTransfers.length
          ? oldTransfers[oldTransfers.length - 1].muassasa_ga
          : (p.otkazilgan_muassasa || p.muassasa);
        // transfer_log ga yozamiz — marshrutizatsiya (harakat) sahifasida ko'rinadi
        const tRec = {
          kt_no: p.kt_no,
          qabul_id: p.id || null,
          muassasa_dan: currentMuassasa,
          muassasa_ga: otkazilganMuassasa,
          sana: vaqtVal ? vaqtVal.slice(0,10) : new Date(Date.now() + 5*3600000).toISOString().slice(0,10),
          vaqt: soatVal || null
        };
        // vaqt ustuni hali qo'shilmagan bo'lsa — usiz yozamiz
        await TransferLog.add(tRec).catch(() => {
          const { vaqt, ...noVaqt } = tRec;
          return TransferLog.add(noVaqt).catch(() => {});
        });
        // Boshqa muassasaga o'tkazish ham chiqarish oqimiga kiradi — shifokorda
        // jadvalni to'g'ridan-to'g'ri tahrirlash ruxsati yo'q, RPC orqali bajariladi.
        // Birinchi o'tkazish manzili saqlanadi (keyingilari uni almashtirmaydi).
        await DB.bemorChiqarish(
          BemorKartaPage._type, p.kt_no, 'otkazildi',
          p.otkazilgan_muassasa || otkazilganMuassasa, null, p.id
        );
        BemorKartaPage._patient.status = 'otkazildi';
        // Telegram xabar — o'tkazish
        // O'CHIRILDI: dinamika_muolajalar jadvaliga yozuv tushganda server-bot ("DINAMIKA YANGILANDI")
        // avtomatik xabar yuboradi. Bu qatorni qoldirsak, bitta hodisaga ikkita xabar ketadi (dublikat).
        // Telegram.notifyDinamika(p, BemorKartaPage._type, selected, profile?.fio, otkazilganMuassasa).catch(()=>{});
        showToast(talabMajburiy
          ? `✅ Bemor ${otkazilganMuassasa}ga "${selected}" uchun yo'naltirildi`
          : `✅ Bemor ${otkazilganMuassasa}ga o'tkazildi`, 'success', 6000);
        setTimeout(() => Router.go('bemorlar'), 1500);
      } else {
        // Telegram xabar — yangi dinamik muolaja
        // O'CHIRILDI: dinamika_muolajalar jadvaliga yozuv tushganda server-bot ("DINAMIKA YANGILANDI")
        // avtomatik xabar yuboradi. Bu qatorni qoldirsak, bitta hodisaga ikkita xabar ketadi (dublikat).
        // Telegram.notifyDinamika(p, BemorKartaPage._type, selected, profile?.fio).catch(()=>{});
      showToast(t('treatment.saved'), 'success');
        BemorKartaPage.loadTab(1);
      }
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  // ===== Dinamik muolajani tahrirlash =====
  editDinamika(id) {
    const r = (BemorKartaPage._dinRecords || []).find(x => String(x.id) === String(id));
    if (!r) { showToast(t('common.recordNotFound'), 'error'); return; }
    const type = BemorKartaPage._type;
    const muolajaList = type === 'infarkt'
      ? APP_CONFIG.DINAMIKA_MUOLAJALAR
      : APP_CONFIG.DINAMIKA_MUOLAJALAR_INSULT;
    showModal({
      title: 'Dinamik muolajani tahrirlash',
      body: `
        <div class="space-y-4">
          <div>
            <label class="form-label">Muolaja turi</label>
            <select id="edit-din-muolaja" class="form-select">
              ${muolajaList.map(m => `<option value="${esc(m)}" ${r.muolaja_turi===m?'selected':''}>${esc(m)}</option>`).join('')}
              ${!muolajaList.includes(r.muolaja_turi) ? `<option value="${esc(r.muolaja_turi)}" selected>${esc(r.muolaja_turi)} (eski)</option>` : ''}
            </select>
          </div>
          <div>
            <label class="form-label">Izoh</label>
          <textarea id="edit-din-izoh" class="form-textarea" rows="3" placeholder="${t('common.optional')}">${esc(r.izoh || '')}</textarea>
          </div>
          <div>
            <label class="form-label">Shifokor F.I.O</label>
            <input id="edit-din-shifokor" class="form-input" value="${esc(r.shifokor_fio || '')}"/>
          </div>
          <div>
            <label class="form-label">Muolaja sanasi va soati</label>
            <div class="grid grid-cols-2 gap-2">
              <input id="edit-din-sana" type="date" class="form-input"
                value="${r.created_at ? new Date(new Date(r.created_at).getTime() + 5*3600000).toISOString().slice(0,10) : ''}"
                min="${BemorKartaPage._patient?.qabul_vaqt ? new Date(new Date(BemorKartaPage._patient.qabul_vaqt).getTime() + 5*3600000).toISOString().slice(0,10) : ''}"
                max="${new Date(Date.now() + 5*3600000).toISOString().slice(0,10)}">
              <input id="edit-din-soat" type="time" class="form-input"
                value="${r.created_at ? new Date(new Date(r.created_at).getTime() + 5*3600000).toISOString().slice(11,16) : ''}">
            </div>
          </div>
        </div>`,
      footer: `
        <button class="btn btn-secondary" onclick="closeModal()">Bekor qilish</button>
        <button class="btn btn-primary" id="btn-din-edit-save" onclick="BemorKartaPage.saveDinamikaEdit('${id}')">Saqlash</button>`
    });
  },

  async saveDinamikaEdit(id) {
    const muolaja = document.getElementById('edit-din-muolaja')?.value;
    if (!muolaja) { showToast(t('treatment.select'), 'warning'); return; }
    const sanaVal = document.getElementById('edit-din-sana')?.value || '';
    const soatVal = document.getElementById('edit-din-soat')?.value || '';
    const vaqtVal = sanaVal && soatVal ? `${sanaVal}T${soatVal}` : '';
    if (vaqtVal) {
      const vaqtDate = new Date(vaqtVal + ':00+05:00');
      if (vaqtDate > new Date()) {
      showToast(t('treatment.future'), 'warning'); return;
      }
      const pQabul = BemorKartaPage._patient?.qabul_vaqt;
      if (pQabul && vaqtDate < new Date(pQabul)) {
      showToast(t('treatment.beforeAdmission'), 'warning'); return;
      }
      const pStatus = BemorKartaPage._patient?.status;
      const chiqRaw = BemorKartaPage._patient?._chiqarish?.chiqish_sana;
      if (['chiqarildi', 'otkazildi', 'vafot'].includes(pStatus) && chiqRaw) {
        const raw = String(chiqRaw);
        const chiqLimit = raw.length <= 10 ? new Date(raw + 'T23:59:59+05:00') : new Date(raw);
        if (vaqtDate > chiqLimit) {
        showToast(t('treatment.afterDischarge'), 'warning'); return;
        }
      }
    }
    const btn = document.getElementById('btn-din-edit-save');
    setLoading(btn, true);
    try {
      await DB.updateDinamikaMuolaja(id, {
        muolaja_turi: muolaja,
        izoh: document.getElementById('edit-din-izoh')?.value || null,
        shifokor_fio: document.getElementById('edit-din-shifokor')?.value || null,
        ...(vaqtVal ? { created_at: new Date(vaqtVal + ':00+05:00').toISOString() } : {})
      });
      closeModal();
      showToast(t('treatment.updated'), 'success');
      BemorKartaPage.loadTab(1);
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  async deleteDinamika(id) {
    const r = (BemorKartaPage._dinRecords || []).find(x => String(x.id) === String(id));
    if (!confirm(t('treatment.deleteConfirm', { treatment: r?.muolaja_turi || t('treatment.defaultName') }))) return;
    try {
      await DB.deleteDinamikaMuolaja(id);
      showToast(t('treatment.deleted'), 'success');
      BemorKartaPage.loadTab(1);
    } catch(err) {
      showToast(err.message, 'error');
    }
  },

  async renderKuzatuv(el, p, type) {
    el.innerHTML = `<div class="flex justify-center p-10"><div class="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div></div>`;
    
    try {
      const records = await DB.getKuzatuv(p.kt_no, p.id);
      
      let recordsHtml = records.length === 0 
        ? `<div class="text-center py-10 text-gray-400">${t('card.noFollowup')}</div>`
        : records.map(r => `
            <div class="p-4 border border-gray-100 rounded-xl mb-3 bg-white hover:shadow-sm transition-shadow">
              <div class="flex justify-between items-start mb-2">
                <span class="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs font-bold">${esc(I18n.translateText(r.kuzatuv_davri))}</span>
                <span class="text-xs text-gray-400">${Utils.formatDateTime(r.created_at)}</span>
              </div>
              <div class="flex items-center gap-2 mb-2">
                <div class="w-2 h-2 rounded-full ${r.holati==='Vafot etdi'?'bg-red-500':'bg-green-500'}"></div>
                <span class="font-bold text-gray-800">${esc(I18n.translateText(r.holati))}</span>
                ${r.qayta_xuruj ? `<span class="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded font-bold">${t('card.recurrence')}</span>` : ''}
              </div>
              ${r.nogironlik_guruhi ? `<div class="text-xs text-gray-600 mb-1"><b>${t('card.disability')}</b> ${esc(I18n.translateText(r.nogironlik_guruhi))}</div>` : ''}
              ${r.izoh ? `<p class="text-sm text-gray-600 mt-2 italic">"${esc(r.izoh)}"</p>` : ''}
              <div class="text-xs text-gray-400 mt-2 text-right">— ${esc(BemorKartaPage._drName(r.shifokor_fio))}</div>
            </div>
          `).join('');

      el.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-1">
            <div class="card sticky top-6">
              <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
                <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('plus-circle', 18)} ${t('card.newFollowup')}</h3>
              </div>
              <div class="card-body p-5">
                <div class="form-group">
                  <label class="form-label">Kuzatuv davri</label>
                  <select id="k-davri" class="form-select">
                    ${APP_CONFIG.KUZATUV_DAVRLARI.map(d=>`<option value="${d}">${I18n.translateText(d)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Bemor holati</label>
                  <select id="k-holati" class="form-select">
                    ${APP_CONFIG.KUZATUV_HOLATLARI.map(h=>`<option value="${h}">${I18n.translateText(h)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group flex items-center gap-2 py-2">
                  <input type="checkbox" id="k-xuruj" class="w-4 h-4 text-red-600 border-gray-300 rounded focus:ring-red-500">
                  <label for="k-xuruj" class="text-sm font-medium text-gray-700">Qayta xuruj (insult/infarkt)</label>
                </div>
                <div class="form-group">
                  <label class="form-label">Nogironlik guruhi</label>
                  <select id="k-nogironlik" class="form-select">
                    <option value="">${t('disability.noneUnknown')}</option>
                    <option value="1-guruh">${t('disability.group1')}</option>
                    <option value="2-guruh">${t('disability.group2')}</option>
                    <option value="3-guruh">${t('disability.group3')}</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Qo'shimcha izoh</label>
                  <textarea id="k-izoh" class="form-textarea" rows="3" placeholder="${t('common.detailsPlaceholder')}"></textarea>
                </div>
                <button class="btn btn-primary w-full mt-4 flex items-center justify-center gap-2" id="save-kuzatuv-btn" onclick="BemorKartaPage.saveKuzatuv()">
                  ${icon('save', 18)} Saqlash
                </button>
              </div>
            </div>
          </div>
          <div class="lg:col-span-2">
            <div class="card">
              <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
                <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('history', 18)} ${t('card.followupHistory')}</h3>
              </div>
              <div class="card-body p-5 bg-gray-50/50 min-h-[300px]">
                ${recordsHtml}
              </div>
            </div>
          </div>
        </div>
      `;
      initIcons();
    } catch(err) {
      el.innerHTML = `<div class="p-10 text-center text-red-500">Xatolik: ${esc(err.message)}</div>`;
    }
  },

  async saveKuzatuv() {
    const btn = document.getElementById('save-kuzatuv-btn');
    const data = {
      registr_turi: BemorKartaPage._type,
      kt_no: BemorKartaPage._patient.kt_no,
      kuzatuv_davri: document.getElementById('k-davri').value,
      holati: document.getElementById('k-holati').value,
      qayta_xuruj: document.getElementById('k-xuruj').checked,
      nogironlik_guruhi: document.getElementById('k-nogironlik').value,
      izoh: document.getElementById('k-izoh').value,
      shifokor_fio: await Profile.currentName()
    };

    setLoading(btn, true);
    try {
      data.qabul_id = BemorKartaPage._patient?.id || null;
      await DB.addKuzatuv(data);
      showToast(t('patientCard.followupSaved'), 'success');
      BemorKartaPage.loadTab(6); // Reload tab
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  async renderShift(el, p, type) {
    const HOLATLAR = ['Barqaror', 'Yaxshilangan', 'Yomonlashgan', 'Kritik'];
    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-1">
          <div class="card sticky top-6 border-t-4 border-t-indigo-500">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('users', 18)} ${t('card.handoverHeading')}</h3>
            </div>
            <div class="card-body p-5">
              <div class="form-group">
                <label class="form-label required">Bemor holati baholash</label>
                <select id="shift-holat" class="form-select">
                  <option value="">${t('select.placeholder')}</option>
                  ${HOLATLAR.map((h, i) => `<option value="${h}">${t(['card.handoverStable', 'card.handoverImproved', 'card.handoverWorsened', 'card.handoverCritical'][i])}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Keyingi navbat shifokor</label>
                <input id="shift-keyingi" class="form-input" placeholder="${t('shift.nextDoctorPlaceholder')}"/>
              </div>
              <div class="form-group">
                <label class="form-label">Topshirish qo'shimchasi / Ko'rsatmalar</label>
                <textarea id="shift-izoh" class="form-textarea" rows="4" placeholder="${t('shift.notesPlaceholder')}"></textarea>
              </div>
              ${BemorKartaPage.vaqtInputsHtml(p, 'shift')}
              <button class="btn btn-primary w-full mt-2 flex items-center justify-center gap-2" id="btn-shift-save" onclick="BemorKartaPage.saveShift()">
                ${icon('save', 18)} ${t('card.handoverAction')}
              </button>
            </div>
          </div>
        </div>
        <div class="lg:col-span-2">
          <div class="card">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('history', 18)} ${t('card.handoverHistory')}</h3>
            </div>
            <div class="card-body p-5 bg-gray-50/50 min-h-[300px]" id="shift-history">
              <div class="flex justify-center py-8"><div class="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div></div>
            </div>
          </div>
        </div>
      </div>`;
    try {
      const records = await DB.getNavbatchiJurnal(p.kt_no, p.id);
      const el2 = document.getElementById('shift-history');
      if (!el2) return;
      if (records.length === 0) {
        el2.innerHTML = `<div class="py-10 text-center text-gray-400">${icon('book-open', 32, 'mx-auto mb-2')}<p class="text-sm mt-2">${t('card.noHandover')}</p></div>`;
        initIcons(); return;
      }
      const hColor = { 'Barqaror':'text-green-700 bg-green-50 border-green-200', 'Yaxshilangan':'text-blue-700 bg-blue-50 border-blue-200', 'Yomonlashgan':'text-orange-700 bg-orange-50 border-orange-200', 'Kritik':'text-red-700 bg-red-50 border-red-200' };
      el2.innerHTML = records.map(r => `
        <div class="p-4 border border-gray-100 rounded-xl mb-3 bg-white hover:shadow-sm transition-shadow">
          <div class="flex items-start justify-between mb-2">
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-lg border text-xs font-bold ${hColor[r.holat_baholash]||'text-gray-600 bg-gray-50 border-gray-200'}">${I18n.translateText(r.holat_baholash||'—')}</span>
              ${r.keyingi_shifokor ? `<span class="text-xs text-indigo-600 font-medium">${icon('arrow-right', 12)} ${esc(r.keyingi_shifokor)}</span>` : ''}
            </div>
            <span class="text-xs text-gray-400">${Utils.formatDateTime(r.created_at)}</span>
          </div>
          ${r.izoh ? `<p class="text-sm text-gray-700 mt-2">${esc(r.izoh)}</p>` : ''}
          <div class="text-xs text-gray-400 mt-2 text-right">— ${esc(BemorKartaPage._drName(r.shifokor_fio))}</div>
        </div>`).join('');
      initIcons();
    } catch(err) {
      const el2 = document.getElementById('shift-history');
      if (el2) el2.innerHTML = `<div class="p-6 text-center text-red-500">Xatolik: ${esc(err.message)}</div>`;
    }
  },

  async saveShift() {
    const holat = document.getElementById('shift-holat')?.value;
    if (!holat) { showToast(t('shift.selectAssessment'), 'warning'); return; }
    const vaqt = BemorKartaPage.readVaqt('shift');
    if (!vaqt) return;
    const btn = document.getElementById('btn-shift-save');
    setLoading(btn, true);
    try {
      const profile = await Profile.getCurrent();
      await DB.addNavbatchiJurnal({
        kt_no: BemorKartaPage._patient.kt_no,
        qabul_id: BemorKartaPage._patient.id || null,
        registr_turi: BemorKartaPage._type,
        created_at: vaqt,
        holat_baholash: holat,
        keyingi_shifokor: document.getElementById('shift-keyingi')?.value || null,
        izoh: document.getElementById('shift-izoh')?.value || null,
        shifokor_fio: await Profile.currentName()
      });
      showToast(t('shift.handoverSaved'), 'success');
      BemorKartaPage.loadTab(4);
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  renderMultimedia(el, p, type) {
    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-1">
          <div class="card sticky top-6">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('upload-cloud', 18)} ${t('file.uploadHeading')}</h3>
            </div>
            <div class="card-body p-5">
              <div class="form-group">
                <label class="form-label">${t('card.documentType')}</label>
                <select id="mm-type" class="form-select">
                  <option value="KT Natijasi">${t('file.ctMriResult')}</option>
                  <option value="EKG">${t('file.ecgImage')}</option>
                  <option value="Tahlil">${t('file.labResults')}</option>
                  <option value="Boshqa">${t('file.otherDocument')}</option>
                </select>
              </div>
              <div class="form-group mt-3">
                <label class="form-label">${t('card.additionalNote')}</label>
                <input type="text" id="mm-izoh" class="form-input" placeholder="${t('file.shortNote')}"/>
              </div>
              <div class="form-group mt-4">
                <label class="block w-full text-center border-2 border-dashed border-gray-300 rounded-xl p-6 cursor-pointer hover:bg-gray-50 hover:border-blue-500 transition-all">
                  <input type="file" id="mm-file" class="hidden" onchange="document.getElementById('mm-filename').textContent = this.files[0] ? this.files[0].name : t('file.noneSelected')">
                  ${icon('image', 32, 'mx-auto text-gray-400 mb-2')}
                  <span class="text-sm font-bold text-gray-600 block">${t('file.dropHint')}</span>
                  <span id="mm-filename" class="text-xs text-gray-400 mt-1 block">${t('file.noneSelected')}</span>
                </label>
              </div>
              <button class="btn btn-primary w-full mt-4 flex items-center justify-center gap-2" onclick="BemorKartaPage.uploadMultimedia()">
                ${icon('upload', 18)} ${t('file.uploadAction')}
              </button>
            </div>
          </div>
        </div>
        <div class="lg:col-span-2">
          <div class="card">
            <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0 flex justify-between items-center">
              <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('folder-open', 18)} ${t('file.patientFiles')}</h3>
            </div>
            <div class="card-body p-5 min-h-[300px]">
              <div class="text-center py-16 text-gray-400" id="mm-list">
                ${icon('images', 48, 'mx-auto text-gray-200 mb-3')}
                ${t('file.empty')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    BemorKartaPage.loadMultimedia();
  },

  async loadMultimedia() {
    const el = document.getElementById('mm-list');
    if (!el) return;
    try {
      const sb = getSupabase();
      let fq = sb.from('bemor_fayllari').select('*').eq('kt_no', BemorKartaPage._patient.kt_no);
      if (BemorKartaPage._patient.id) fq = fq.or(`qabul_id.eq.${BemorKartaPage._patient.id},qabul_id.is.null`);
      const { data, error } = await fq;
      if (error || !data || data.length === 0) {
        return; // Default bo'sh holat qoladi
      }

      // Private bucket: URL faqat vakolatli foydalanuvchi uchun 1 soatga beriladi.
      const paths = data.map(f => f.path).filter(Boolean);
      const { data: signedRows, error: signedError } = await sb.storage
        .from('multimedia')
        .createSignedUrls(paths, 60 * 60);
      if (signedError) throw signedError;
      const signedByPath = new Map((signedRows || []).map(row => [row.path, row.signedUrl]));

      el.innerHTML = '<div class="grid grid-cols-2 md:grid-cols-3 gap-4">' + data.map(f => `
        <div class="border border-gray-200 rounded-xl overflow-hidden hover:shadow-md transition-all group">
          <div class="h-32 bg-gray-100 relative">
            <img src="${esc(signedByPath.get(f.path) || '')}" alt="${esc(f.nomi || t('file.patientFile'))}" class="w-full h-full object-cover" onerror="this.src=''; this.parentElement.innerHTML='<div class=\\'flex items-center justify-center h-full text-gray-400\\'>${icon('file-text', 32)}</div>'">
            <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none flex items-center justify-center gap-3">
              <a href="${esc(signedByPath.get(f.path) || '')}" target="_blank" rel="noopener noreferrer" aria-label="${t('file.view')}" class="w-8 h-8 bg-white rounded-full flex items-center justify-center text-blue-600 hover:scale-110 transition-transform pointer-events-auto">${icon('eye', 16)}</a>
              <button onclick="BemorKartaPage.deleteMultimedia('${f.id}', decodeURIComponent('${encodeURIComponent(f.path)}'))" aria-label="${t('file.delete')}" class="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center text-white hover:scale-110 transition-transform pointer-events-auto">${icon('trash-2', 16)}</button>
            </div>
          </div>
          <div class="p-3">
            <span class="text-xs font-bold text-blue-600 uppercase block mb-1">${esc(({ 'KT Natijasi': t('file.ctMriResult'), 'EKG': t('file.ecgImage'), 'Tahlil': t('file.labResults'), 'Boshqa': t('file.otherDocument') })[f.tur] || f.tur)}</span>
            <p class="text-xs font-medium text-gray-800 line-clamp-2" title="${esc(f.nomi)}">${esc(f.nomi)}</p><!-- i18n-audit-allow: escaped uploaded file name -->
            ${f.izoh ? `<p class="text-xs text-gray-500 mt-1 line-clamp-1">${esc(f.izoh)}</p>` : ''}
          </div>
        </div>
      `).join('') + '</div>';
      initIcons();
    } catch(err) {
      console.warn("Multimedia load error", err);
    }
  },

  async uploadMultimedia() {
    const fileInput = document.getElementById('mm-file');
    const type = document.getElementById('mm-type').value;
    const izoh = document.getElementById('mm-izoh').value;
    const file = fileInput.files[0];
    
    if (!file) {
      showToast(t('file.select'), 'warning');
      return;
    }
    
    const kt_no = BemorKartaPage._patient.kt_no;
    const ext = (file.name.split('.').pop() || 'bin')
      .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
    const filePath = kt_no + '/' + Date.now() + '.' + ext;
    
    showToast(t('file.uploading'), 'info', 2000);
    try {
      const sb = getSupabase();
      
      // 1. Upload to Storage
      const { data: uploadData, error: uploadErr } = await sb.storage
        .from('multimedia')
        .upload(filePath, file);
        
      if (uploadErr) throw uploadErr;
      
      // 2. Metadata bazaga yoziladi; ko'rishda signed URL yaratiladi.
      const { error: dbErr } = await sb.from('bemor_fayllari').insert({
        kt_no: kt_no,
        qabul_id: BemorKartaPage._patient?.id || null,
        registr_turi: BemorKartaPage._type,
        tur: type,
        nomi: file.name,
        izoh: izoh,
        path: filePath,
        url: ''
      });

      // Metadata yozilmasa private bucketda yetim fayl qoldirmaymiz.
      if (dbErr) {
        await sb.storage.from('multimedia').remove([filePath]);
        throw dbErr;
      }
      
      showToast(t('file.uploaded'), 'success');
      fileInput.value = '';
      document.getElementById('mm-filename').textContent = t('file.noneSelected');
      document.getElementById('mm-izoh').value = '';
      
      BemorKartaPage.loadMultimedia();
      
    } catch(err) {
      showToast(t('file.uploadError', { error: err.message }), 'error');
    }
  },

  async deleteMultimedia(id, path) {
    if(!confirm(t('file.deleteConfirm'))) return;
    try {
      const sb = getSupabase();
      await sb.storage.from('multimedia').remove([path]);
      await sb.from('bemor_fayllari').delete().eq('id', id);
      showToast(t('file.deleted'), 'success');
      BemorKartaPage.loadMultimedia();
    } catch(err) {
      showToast(t('common.errorPrefix', { error: err.message }), 'error');
    }
  },

  renderChiqarish(el, p, type) {
    // Status "chiqarildi/vafot" deb belgilangan-u varaqa yo'q bo'lsa — formani ochamiz (retro to'ldirish)
    const varaqaYoq = (p.status === 'chiqarildi' || p.status === 'vafot') && !p._chiqarish?.chiqish_sana;
    if (p.status !== 'active' && !varaqaYoq) {
      const statusLabels = {
        chiqarildi: { icon: 'log-out', color: 'blue', label: t('card.dischargedTitle'), desc: t('card.dischargedDescription') },
        otkazildi: { icon: 'share-2', color: 'orange', label: t('card.transferredTitle'), desc: t('card.transferredDescription') },
        vafot: { icon: 'x-circle', color: 'red', label: t('card.deceasedTitle'), desc: t('card.deceasedDescription') },
      };
      const s = statusLabels[p.status] || { icon: 'info', color: 'gray', label: p.status, desc: '' };
      el.innerHTML = `
        <div class="card p-10 text-center">
          <div class="w-16 h-16 rounded-full bg-${s.color}-100 text-${s.color}-500 flex items-center justify-center mx-auto mb-4">
            ${icon(s.icon, 32)}
          </div>
          <h3 class="text-xl font-bold text-gray-900 mb-2">${esc(s.label)}</h3>
          <p class="text-gray-500">${esc(s.desc)}</p>
        </div>
      `;
      return;
    }

    const borderColor = type === 'insult' ? 'border-t-purple-500' : 'border-t-red-500';
    const radioColor  = type === 'insult' ? 'text-purple-600' : 'text-red-600';
    const hoverColor  = type === 'insult' ? 'hover:border-purple-400 hover:bg-purple-50' : 'hover:border-red-300 hover:bg-red-50';

    const mrsBlock = type === 'insult' ? `
      <div class="form-group mt-4">
        <label class="form-label required">NIHSS ball chiqarishda</label>
        <div class="flex gap-2 items-center">
              <input type="number" id="ch-nihss" min="0" max="42" class="form-input w-full" placeholder="${t('validation.nihssRange')}"/>
          <button type="button" class="flex-shrink-0 bg-blue-100 text-blue-700 hover:bg-blue-200 px-3 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors border border-blue-200 flex items-center gap-1" onclick="Calculators.openNIHSS('ch-nihss')">${t('forms.calculate')}</button>
        </div>
      </div>
      <div class="form-group mt-4">
        <label class="form-label required">Insultdan keyingi nogironlik darajasini baholash shkalasi (mRS darajalari)</label>
        <div class="grid grid-cols-1 gap-2 mt-2">
          ${APP_CONFIG.MRS_DARAJALAR.map(item => `
            <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer ${hoverColor} transition-colors">
              <input type="radio" name="ch-mrs" value="${item}" class="w-4 h-4 ${radioColor}">
              <span class="text-sm text-gray-700">${I18n.translateText(item)}</span>
            </label>
          `).join('')}
        </div>
      </div>
    ` : `
      <div class="form-group mt-4">
        <label class="form-label required">${t('card.complications')}</label>
        <div class="grid grid-cols-1 gap-2 mt-2">
          ${APP_CONFIG.CHIQARISH_ASORATLAR.map(item => `
            <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer hover:bg-gray-50 transition-colors">
              <input type="checkbox" name="ch-asorat" value="${item}" class="w-4 h-4 text-blue-600 rounded">
              <span class="text-sm text-gray-700">${I18n.translateText(item)}</span>
            </label>
          `).join('')}
        </div>
      </div>
    `;

    el.innerHTML = `
      <div class="max-w-2xl mx-auto">
        ${varaqaYoq ? `
        <div class="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 text-sm">
          ${t('card.retrospectiveDischarge', { status: p.status === 'vafot' ? t('card.statusDeceased') : t('card.statusDischarged') })}
        </div>` : ''}
        <div class="card border-t-4 ${borderColor}">
          <div class="card-header bg-gray-50 border-b border-gray-100 p-5 !mb-0">
            <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('log-out', 18)} ${t('card.dischargeHeading')}</h3>
          </div>
          <div class="card-body p-6">

            <div class="form-group">
              <label class="form-label required">Chiqarilgan sana</label>
              <div class="grid grid-cols-2 gap-3">
                <input type="date" id="ch-sana" class="form-input" required value="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}"/>
                <input type="time" id="ch-vaqt" class="form-input" required value="${new Date(Date.now()+5*3600000).toISOString().slice(11,16)}"/>
              </div>
            </div>

            ${mrsBlock}

            <div class="form-group mt-4">
              <label class="form-label required">Natija</label>
              <div class="grid grid-cols-1 gap-2 mt-2">
                ${APP_CONFIG.CHIQARISH_NATIJALARI.map(item => `
                  <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer ${hoverColor} transition-all">
                    <input type="radio" name="ch-natija" value="${item}" class="w-4 h-4 ${radioColor} ch-natija-radio">
                    <span class="text-sm font-medium text-gray-700">${t(['card.outcomeRecovered', 'card.outcomeUnchanged', 'card.outcomeRehabilitation', 'card.outcomeTransferred', 'card.outcomeDied'][APP_CONFIG.CHIQARISH_NATIJALARI.indexOf(item)])}</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div id="ch-boshqa-div" class="form-group mt-4 p-4 bg-blue-50 border border-blue-200 rounded-xl" style="display:none">
              <label class="form-label required text-blue-900">${t('card.transferredTo')}</label>
              <select id="ch-boshqa-shifoxona" class="form-select mt-1" onchange="BemorKartaPage.onMuassasaSelect(this)">
                <option value="">${t('institution.choose')}</option>
                ${Object.entries(APP_CONFIG.MUASSASALAR).map(([vil, list]) =>
                  `<optgroup label="${esc(I18n.translateText(vil))}">${list.map(m => `<option value="${esc(m)}">${esc(I18n.facilityName(m))}</option>`).join('')}</optgroup>`
                ).join('')}
                <option value="__boshqa__">${t('institution.otherManualShort')}</option>
              </select>
              <input type="text" id="ch-boshqa-qolda" class="form-input mt-2" placeholder="${t('institution.enterName')}" style="display:none"/>
              <label class="form-label required text-blue-900 mt-3">${t('discharge.transferReason')}</label>
              <select id="ch-otkaz-sabab" class="form-select mt-1">
                <option value="">${t('discharge.transferReasonChoose')}</option>
                ${BemorKartaPage.otkazSabablar(type).map(([v, key]) => `<option value="${esc(v)}">${t(key)}</option>`).join('')}
              </select>
            </div>

            <div id="ch-reabil-div" class="form-group mt-4" style="display:none">
              <label class="form-label required">${t('card.rehabCentre')}</label>
              <input type="text" id="ch-reabil-markaz" class="form-input" placeholder="${t('institution.enterCentre')}"/>
            </div>

            <div class="mt-6 flex justify-end">
              <button class="btn btn-primary px-8" id="btn-chiqarish" onclick="BemorKartaPage.chiqarishSave()">${t('card.saveDischarge')}</button>
            </div>
          </div>
        </div>
      </div>
    `;
    initIcons();
    BemorKartaPage.initChiqarishRadio();
  },

  chiqarishModal() {
    this.switchTab(5);
  },

  onNatijaChange(natija) {
    const boshqaDiv = document.getElementById('ch-boshqa-div');
    const reabilDiv = document.getElementById('ch-reabil-div');
    if (boshqaDiv) boshqaDiv.style.display = natija === "Boshqa shifoxonaga o'tkazildi" ? '' : 'none';
    if (reabilDiv) reabilDiv.style.display = natija === 'Reabilitatsiyaga yuborildi' ? '' : 'none';
  },

  initChiqarishRadio() {
    document.querySelectorAll('.ch-natija-radio').forEach(radio => {
      radio.addEventListener('change', function() {
        BemorKartaPage.onNatijaChange(this.value);
      });
    });
  },

  onMuassasaSelect(sel) {
    const qolda = document.getElementById('ch-boshqa-qolda');
    if (!qolda) return;
    if (sel.value === '__boshqa__') {
      qolda.style.display = '';
      qolda.focus();
    } else {
      qolda.style.display = 'none';
      qolda.value = '';
    }
  },

  // O'tkazish sababi — qabul jadvalidagi otkazish_sababi ga yoziladi
  // (davolash oqimi diagrammasi "Marshrutizatsiya bo'yicha" shu qiymatdan oladi).
  otkazSabablar(type) {
    return type === 'insult'
      ? [["MSKT (tekshiruv) uchun", 'discharge.reasonCt'],
         ["angiografiya va endovaskulyar muolaja uchun", 'discharge.reasonAngioStroke'],
         ["stabillashgandan so'ng davolash uchun", 'discharge.reasonStable'],
         ["boshqa sabab", 'discharge.reasonOther']]
      : [["KAG/angiografiya uchun", 'discharge.reasonCoronary'],
         ["stabillashgandan so'ng davolash uchun", 'discharge.reasonStable'],
         ["boshqa sabab", 'discharge.reasonOther']];
  },

  getChiqarishMuassasa() {
    const sel = document.getElementById('ch-boshqa-shifoxona');
    if (!sel) return '';
    if (sel.value === '__boshqa__') {
      return document.getElementById('ch-boshqa-qolda')?.value?.trim() || '';
    }
    return sel.value;
  },

  editPatient() {
    if (BemorKartaPage._profile?.real_role === 'rahbar') {
      showToast(t('access.readOnlyRole'), 'warning');
      return;
    }
    const p = BemorKartaPage._patient;
    const type = BemorKartaPage._type;
    const isInf = type === 'infarkt';
    const viloyatlar = Object.keys(APP_CONFIG.MUASSASALAR);
    const muassasalar = APP_CONFIG.MUASSASALAR[p.viloyat] || [];

    // Status-muolaja nomuvofiqlik tekshiruvi
    const mismatch = (p.status === 'vafot' && p.muolaja_turi?.toLowerCase().includes('o\'tkazildi')) ||
                     (p.status === 'otkazildi' && p.muolaja_turi?.toLowerCase().includes('vafot'));
    const mismatchWarn = mismatch ? `<div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:10px;padding:10px 14px;margin-bottom:12px;color:#92400e;font-size:13px;display:flex;gap:8px;align-items:center">
      <span style="font-size:18px">⚠️</span>
      <span><b>Diqqat:</b> Status va muolaja mos kelmaydi — iltimos to'g'rilang</span>
    </div>` : '';

    showModal({
      title: 'Bemor ma\'lumotlarini tahrirlash',
      size: 'lg',
      body: `
        ${mismatchWarn}
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="form-group col-span-2">
            <label class="form-label">Kasallik tarixi raqami (K/T No)</label>
            <input id="edit-kt-no" class="form-input font-mono" value="${esc(p.kt_no||'')}"
              ${['admin','super_admin'].includes(BemorKartaPage._profile?.role) ? '' : `readonly style="opacity:0.6;cursor:not-allowed" title="${t('admin.onlyAdminEdit')}"`}/>
            <small class="text-xs text-slate-400">O'zgartirilsa barcha bog'liq yozuvlar (muolajalar, chiqarish varaqasi, fayllar, harakat) yangi raqamga ko'chiriladi</small>
          </div>
          <div class="form-group col-span-2">
            <label class="form-label required">F.I.O</label>
            <input id="edit-fio" class="form-input" value="${esc(p.fio||'')}"/>
          </div>
          <div class="form-group">
            <label class="form-label">Kasalxonaga yotgan sana/vaqt</label>
            <div class="flex gap-2">
              <input id="edit-qabul-vaqt-d" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}"
                value="${Utils.formatDateInput(p.qabul_vaqt)?.slice(0,10)||''}"/>
              <input id="edit-qabul-vaqt-t" type="time" class="form-input"
                value="${Utils.formatDateInput(p.qabul_vaqt)?.slice(11,16)||''}"/>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Tug'ilgan sanasi</label>
            <input id="edit-tugilgan" type="date" class="form-input" value="${p.tugilgan_sana||p.tugilgan_yil||''}"/>
          </div>
          <div class="form-group">
            <label class="form-label">Jinsi</label>
            <select id="edit-jins" class="form-select">
              <option value="Erkak" ${p.jins==='Erkak'?'selected':''}>${t('common.male')}</option>
              <option value="Ayol" ${p.jins==='Ayol'?'selected':''}>${t('common.female')}</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Tana vazni (kg)</label>
            <input id="edit-vazn" type="number" min="2" max="350" step="0.1" class="form-input" value="${p.vazn||''}" placeholder="${t('placeholder.weightExample')}" oninput="this.value=this.value.replace(/[^0-9.]/g,'')"/>
          </div>
          <div class="form-group">
            <label class="form-label">Bo'y uzunligi (sm)</label>
            <input id="edit-boy" type="number" min="100" max="230" class="form-input" value="${p.boy||''}" placeholder="${t('placeholder.heightExample')}"/>
            <div class="text-xs text-slate-400 mt-1">Santimetrda, butun son — metrda EMAS</div>
          </div>
          <div class="form-group">
            <label class="form-label">Viloyat</label>
            <select id="edit-viloyat" class="form-select" onchange="BemorKartaPage._updateMuassasaOptions()">
              ${viloyatlar.map(v => `<option value="${v}" ${p.viloyat===v?'selected':''}>${v}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Muassasa</label>
            <select id="edit-muassasa" class="form-select">
              ${muassasalar.map(m => `<option value="${esc(m)}" ${p.muassasa===m?'selected':''}>${esc(I18n.facilityName(m))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Murojaat yo'li</label>
            <select id="edit-murojaat" class="form-select">
              ${BemorKartaPage._joriyOpt(APP_CONFIG.MUROJAAT_YOLLARI, p.murojaat_yoli)}${APP_CONFIG.MUROJAAT_YOLLARI.map(m => `<option value="${m}" ${p.murojaat_yoli===m?'selected':''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Holat (status)</label>
            <select id="edit-status" class="form-select"
              onchange="var w=document.getElementById('edit-chiqish-wrap'); if(w) w.style.display=(this.value==='active')?'none':''">
              <option value="active" ${p.status==='active'?'selected':''}>${t('status.activeTreatment')}</option>
              <option value="chiqarildi" ${p.status==='chiqarildi'?'selected':''}>${t('status.discharged')}</option>
              <option value="otkazildi" ${p.status==='otkazildi'?'selected':''}>${t('status.transferred')}</option>
              <option value="vafot" ${p.status==='vafot'?'selected':''}>${t('status.dead')}</option>
            </select>
          </div>
          <div class="form-group" id="edit-chiqish-wrap" ${p.status==='active' ? 'style="display:none"' : ''}>
            <label class="form-label">Chiqarilgan sana/vaqt</label>
            <div class="flex gap-2">
              <input id="edit-chiqish-d" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}"
                value="${p._chiqarish?.chiqish_sana ? new Date(new Date(p._chiqarish.chiqish_sana).getTime()+5*3600000).toISOString().slice(0,10) : ''}"/>
              <input id="edit-chiqish-t" type="time" class="form-input"
                value="${p._chiqarish?.chiqish_sana ? new Date(new Date(p._chiqarish.chiqish_sana).getTime()+5*3600000).toISOString().slice(11,16) : ''}"/>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Qon bosimi</label>
            <input id="edit-qb" class="form-input font-mono" value="${p.qon_bosimi||''}" placeholder="120/80"/>
          </div>
          <div class="form-group">
            <label class="form-label">Puls</label>
            <input id="edit-puls" type="number" class="form-input" value="${p.puls||''}" min="20" max="300" oninput="this.value=this.value.replace(/[^0-9]/g,'')"/>
          </div>
          <div class="form-group">
            <label class="form-label">Savolnoma bali</label>
            <input id="edit-aha" type="number" class="form-input" value="${p.aha_bali??''}" min="0" max="18"/>
          </div>
          <div class="form-group">
            <label class="form-label">Simptom vaqti</label>
            ${(() => {
              // Aniq soat ("8 soat") saqlanadi. Oldin bu yerda faqat oraliqlar ro'yxati bo'lib,
              // tahrirlashda aniq soat jimgina birinchi oraliqqa almashib qolardi.
              const m = /^\s*(\d+)\s*soat\s*$/i.exec(p.simptom_vaqt || '');
              const maxsus = isInf ? ["24 soatdan ko'p", "Noma'lum"] : ["24 soatdan ortiq", "Uyquda boshlangan"];
              const joriy = (!m && p.simptom_vaqt && !maxsus.includes(p.simptom_vaqt)) ? p.simptom_vaqt : '';
              return `<div class="flex gap-2">
                <input id="edit-simptom-soat" type="number" min="1" max="999" class="form-input" style="max-width:110px" value="${m ? m[1] : ''}" placeholder="${t('placeholder.hour')}"
                  oninput="if(this.value){var s=document.getElementById('edit-simptom'); if(s) s.value='';}"/>
                <select id="edit-simptom" class="form-select" aria-label="${t('edit.symptomOther')}"
                  onchange="if(this.value){var i=document.getElementById('edit-simptom-soat'); if(i) i.value='';}">
                  <option value="" ${m || !p.simptom_vaqt ? 'selected' : ''}>${t('edit.symptomByHours')}</option>
                  ${joriy ? `<option value="${esc(joriy)}" selected>${esc(joriy)}</option>` : ''}
                  ${maxsus.map(x => `<option value="${esc(x)}" ${p.simptom_vaqt===x?'selected':''}>${esc(x)}</option>`).join('')}
                </select>
              </div>`;
            })()}
          </div>
          <div class="form-group">
            <label class="form-label">Birlamchi yoki takroriy?</label>
            <select id="edit-birlamchi" class="form-select">
                <option value="">${t('common.notSelected')}</option>
              ${APP_CONFIG.BIRLAMCHI_TAKROIRIY.map(b => `<option value="${b}" ${p.birlamchi_yoki_takroriy===b?'selected':''}>${b}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">${isInf ? 'Infarkt turi' : 'Insult turi'}</label>
            <select id="edit-turi" class="form-select">
              ${BemorKartaPage._joriyOpt((isInf ? APP_CONFIG.INFARKT_TURLARI : APP_CONFIG.INSULT_TURLARI), (isInf?p.infarkt_turi:p.insult_turi))}${(isInf ? APP_CONFIG.INFARKT_TURLARI : APP_CONFIG.INSULT_TURLARI).map(x => `<option value="${x}" data-nom="${x}" ${(isInf?p.infarkt_turi:p.insult_turi)===x?'selected':''}>${x}${!isInf && !Utils.msktDone(p.mskt) ? ` (${t('imaging.unconfirmedSuffix')})` : ''}</option>`).join('')}
            </select>
          </div>
          ${isInf ? '' : `<div class="form-group">
            <label class="form-label" for="edit-tasvir">${t('imaging.editBlock')}</label>
            <select id="edit-tasvir" class="form-select" onchange="BemorKartaPage.onEditTasvir(this.value)">
              <option value="yoq" ${Utils.msktDone(p.mskt) ? '' : 'selected'}>${t('imaging.notDone')}</option>
              <option value="MSKT" ${Utils.msktDone(p.mskt) && p.tasvir_turi !== 'MRT' ? 'selected' : ''}>${t('imaging.done')} — ${t('imaging.ct')}</option>
              <option value="MRT" ${Utils.msktDone(p.mskt) && p.tasvir_turi === 'MRT' ? 'selected' : ''}>${t('imaging.done')} — ${t('imaging.mri')}</option>
            </select>
            <div id="edit-tasvir-vaqt" class="flex gap-2 mt-2" style="display:${Utils.msktDone(p.mskt) || p.kt_vaqti ? 'flex' : 'none'}">
              <input id="edit-kt-vaqti-d" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${Utils.formatDateInput(p.kt_vaqti)?.slice(0,10)||''}" aria-label="${t('imaging.date')}"/>
              <input id="edit-kt-vaqti-t" type="time" class="form-input" value="${Utils.formatDateInput(p.kt_vaqti)?.slice(11,16)||''}" aria-label="${t('imaging.time')}"/>
            </div>
            <div id="edit-tasvir-sabab" class="mt-2" style="display:${Utils.msktDone(p.mskt) ? 'none' : 'block'}">
              <select id="edit-tasvir-yoq-sababi" class="form-select" aria-label="${t('imaging.whyNot')}">
                <option value="">${t('imaging.whyNot')}</option>
                ${APP_CONFIG.TASVIR_YOQ_SABABLARI.map(x => `<option value="${x}" ${p.tasvir_yoq_sababi===x?'selected':''}>${esc(I18n.translateText(x))}</option>`).join('')}
              </select>
            </div>
          </div>`}
          <div class="form-group">
            <label class="form-label">Muolaja turi</label>
            <select id="edit-muolaja" class="form-select">
              ${BemorKartaPage._joriyOpt((isInf ? APP_CONFIG.INFARKT_MUOLAJALARI : APP_CONFIG.INSULT_MUOLAJALARI), p.muolaja_turi)}${(isInf ? APP_CONFIG.INFARKT_MUOLAJALARI : APP_CONFIG.INSULT_MUOLAJALARI).map(m => `<option value="${m}" ${p.muolaja_turi===m?'selected':''}>${m}</option>`).join('')}
            </select>
          </div>
          ${isInf ? `
          <div class="form-group">
            <label class="form-label">Killip klassifikatsiyasi</label>
            <select id="edit-killip" class="form-select">
              ${BemorKartaPage._joriyOpt(APP_CONFIG.KILLIP_KLASSLAR, p.killip)}${APP_CONFIG.KILLIP_KLASSLAR.map(k => `<option value="${k}" ${p.killip===k?'selected':''}>${k}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Troponin</label>
              <input id="edit-troponin" class="form-input" value="${p.troponin||''}" placeholder="${t('common.notMeasured')}"/>
          </div>
          <div class="form-group">
            <label class="form-label">KFK-MB</label>
              <input id="edit-kkfmb" class="form-input" value="${p.kkfmb||''}" placeholder="${t('common.notMeasured')}"/>
          </div>
          <div class="form-group col-span-2" id="edit-grace-wrap" style="display:${(p.infarkt_turi||'').toUpperCase().includes('NSTEMI') ? '' : 'none'}">
            <label class="form-label">GRACE Score (NSTEMI xavf baholash)</label>
            <div class="flex gap-2 items-center">
              <input id="edit-grace" type="number" min="0" max="400" class="form-input w-full" value="${p.grace_bali||''}" placeholder="${t('placeholder.calculate')}"/>
              <button type="button" class="flex-shrink-0 bg-indigo-100 text-indigo-700 hover:bg-indigo-200 px-3 py-2 rounded-lg text-sm font-bold border border-indigo-200"
                onclick="BemorKartaPage.openGraceCalc()">🧮 Hisoblash</button>
            </div>
            <div id="grace-result-box">${p.grace_bali ? Calculators.graceResultBadgeHtml(parseInt(p.grace_bali)) : ''}</div>
          </div>
          <div class="form-group">
            <label class="form-label">EKG vaqti</label>
            <div class="flex gap-2">
              <input id="edit-ekg-vaqti-d" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${p.ekg_vaqti_ts ? new Date(new Date(p.ekg_vaqti_ts).getTime()+5*3600000).toISOString().slice(0,10) : (p.qabul_vaqt ? new Date(new Date(p.qabul_vaqt).getTime()+5*3600000).toISOString().slice(0,10) : '')}"/>
              <input id="edit-ekg-vaqti-t" type="time" class="form-input" value="${p.ekg_vaqti_ts ? new Date(new Date(p.ekg_vaqti_ts).getTime()+5*3600000).toISOString().slice(11,16) : (p.ekg_vaqti||'')}"/>
            </div>
          </div>
          ${(()=>{
            const mt = (p.muolaja_turi||'').toLowerCase();
            const showTlt = mt.includes('tlt') || mt.includes('trombolitik');
            const showPci = mt.includes('pci') || mt.includes('stentlash') || mt.includes('kag') || mt.includes('tlbap') || mt.includes('ballon') || mt.includes('angioplastika');
            const today = new Date(Date.now()+5*3600000).toISOString().slice(0,10);
            return `
          ${showTlt ? `<div class="form-group">
            <label class="form-label">TLT vaqti</label>
            <div class="flex gap-2">
              <input id="edit-tlt-vaqt-d" type="date" class="form-input" max="${today}" value="${Utils.formatDateInput(p.tlt_vaqt)?.slice(0,10)||''}"/>
              <input id="edit-tlt-vaqt-t" type="time" class="form-input" value="${Utils.formatDateInput(p.tlt_vaqt)?.slice(11,16)||''}"/>
            </div>
          </div>` : ''}
          ${showPci ? `<div class="form-group">
            <label class="form-label">PCI/Groin vaqti</label>
            <div class="flex gap-2">
              <input id="edit-pci-vaqt-d" type="date" class="form-input" max="${today}" value="${Utils.formatDateInput(p.pci_vaqt)?.slice(0,10)||''}"/>
              <input id="edit-pci-vaqt-t" type="time" class="form-input" value="${Utils.formatDateInput(p.pci_vaqt)?.slice(11,16)||''}"/>
            </div>
          </div>` : ''}`;
          })()}
          ` : `
          <div class="form-group">
            <label class="form-label">NIHSS (qabul)</label>
            <input id="edit-nihss" type="number" class="form-input" value="${p.nihss_qabul||''}" min="0" max="42"/>
          </div>
          <div class="form-group">
            <label class="form-label">GCS bali</label>
            <input id="edit-gcs" type="number" class="form-input" value="${p.gcs_bali||p.gcs_qabul||''}" min="3" max="15"/>
          </div>
          ${(()=>{
            const mt = (p.muolaja_turi||'').toLowerCase();
            const showTlt = mt.includes('trombolizis') || mt.includes('tlt') || mt.includes('trombolitik');
            const showTromb = mt.includes('trombektomiya') || mt.includes('tromboekstraksiya') || mt.includes('tromboaspiratsiya') || mt.includes('kombinatsiyalangan');
            const today2 = new Date(Date.now()+5*3600000).toISOString().slice(0,10);
            return `
          ${showTlt ? `<div class="form-group">
            <label class="form-label">Trombolizis vaqti</label>
            <div class="flex gap-2">
              <input id="edit-trombolizis-vaqti-d" type="date" class="form-input" max="${today2}" value="${Utils.formatDateInput(p.trombolizis_vaqti)?.slice(0,10)||''}"/>
              <input id="edit-trombolizis-vaqti-t" type="time" class="form-input" value="${Utils.formatDateInput(p.trombolizis_vaqti)?.slice(11,16)||''}"/>
            </div>
          </div>` : ''}
          ${showTromb ? `<div class="form-group">
            <label class="form-label">Trombektomiya vaqti</label>
            <div class="flex gap-2">
              <input id="edit-trombektomiya-vaqti-d" type="date" class="form-input" max="${today2}" value="${Utils.formatDateInput(p.trombektomiya_vaqti)?.slice(0,10)||''}"/>
              <input id="edit-trombektomiya-vaqti-t" type="time" class="form-input" value="${Utils.formatDateInput(p.trombektomiya_vaqti)?.slice(11,16)||''}"/>
            </div>
          </div>` : ''}`;
          })()}
          `}
        </div>`,
      footer: `
        <button class="btn btn-secondary" onclick="closeModal()">Bekor qilish</button>
        <button class="btn btn-primary" id="btn-edit-save" onclick="BemorKartaPage.saveEdit()">
          ${icon('save', 16)} Saqlash
        </button>`
    });
    initIcons();
  },

  _updateMuassasaOptions() {
    const vil = document.getElementById('edit-viloyat')?.value;
    const sel = document.getElementById('edit-muassasa');
    if (!vil || !sel) return;
    const list = APP_CONFIG.MUASSASALAR[vil] || [];
    sel.innerHTML = list.map(m => `<option value="${esc(m)}">${esc(I18n.facilityName(m))}</option>`).join('');
  },

  async saveEdit() {
    if (BemorKartaPage._profile?.real_role === 'rahbar') {
      showToast(t('access.readOnlyRole'), 'warning');
      return;
    }
    const p = BemorKartaPage._patient;
    const type = BemorKartaPage._type;
    const isInf = type === 'infarkt';
    const fio = Utils.toTitleCase(document.getElementById('edit-fio')?.value?.trim());
    if (!fio) { showToast(t('patientCard.nameRequired'), 'warning'); return; }
    // K/T raqami o'zgarishi — faqat admin/super_admin, tasdiq bilan
    const newKtRaw = (document.getElementById('edit-kt-no')?.value || '').trim();
    const ktChanged = !!newKtRaw && newKtRaw !== p.kt_no;
    if (ktChanged && !['admin', 'super_admin'].includes(BemorKartaPage._profile?.role)) {
      showToast(t('patientCard.ktAdminOnly'), 'error'); return;
    }
    if (ktChanged && !confirm(t('patientCard.ktChangeConfirm', { old: p.kt_no, new: newKtRaw }))) return;
    const g = id => document.getElementById(id);
    const now = new Date();
    const qabulD = g('edit-qabul-vaqt-d')?.value;
    const qabulT = g('edit-qabul-vaqt-t')?.value;
    const qv = (qabulD && qabulT) ? new Date(`${qabulD}T${qabulT}:00+05:00`) : null;
    if (qv && qv > now) {
      showToast(t('validation.admissionFuture'), 'error', 5000);
      return;
    }
    // Simptom vaqti: soat kiritilgan bo'lsa "N soat"; maxsus qiymat tanlangan bo'lsa o'sha; aks holda o'zgarmaydi
    let simptomYangi = p.simptom_vaqt || null;
    if (g('edit-simptom') || g('edit-simptom-soat')) {
      const ss = (g('edit-simptom-soat')?.value || '').trim();
      if (ss !== '') {
        const n = parseInt(ss);
        if (!(n >= 1 && n <= 999)) { g('edit-simptom-soat')?.classList.add('border-red-500'); showToast(t('validation.symptomZero'), 'error', 5000); return; }
        simptomYangi = n > 24 ? (isInf ? "24 soatdan ko'p" : "24 soatdan ortiq") : `${n} soat`;
      } else if (g('edit-simptom')?.value) {
        simptomYangi = g('edit-simptom').value;
      }
    }
    // Sana+vaqt inputlardan UTC ISO string olish
    const splitToUTC = (dId, tId) => {
      const d = g(dId)?.value, t = g(tId)?.value;
      if (!d || !t) return null;
      return new Date(`${d}T${t}:00+05:00`).toISOString();
    };
    // Insult: tasvir (MSKT/MRT) va insult turi mosligi
    if (!isInf && g('edit-tasvir')) {
      const tv = g('edit-tasvir').value;
      if (tv === 'MSKT' || tv === 'MRT') {
        if (!g('edit-kt-vaqti-d')?.value) { g('edit-kt-vaqti-d')?.classList.add('border-red-500'); showToast(t('validation.ctDate'), 'error', 5000); return; }
        if (!g('edit-kt-vaqti-t')?.value) { g('edit-kt-vaqti-t')?.classList.add('border-red-500'); showToast(t('validation.ctTime'), 'error', 5000); return; }
        // MSKT deb belgilash uchun muassasada apparat bo'lishi kerak (avval "Yo'q" yoki MRT bo'lgan bo'lsa)
        if (tv === 'MSKT' && !(Utils.msktDone(p.mskt) && p.tasvir_turi !== 'MRT')) {
          const imk = await DB.getMuassasaImkoniyat(p.muassasa).catch(() => null);
          if (imk && imk.mskt_bor === false) { showToast(t('facility.msctSaveBlocked', { institution: p.muassasa }), 'error', 8000); return; }
        }
      }
    }
    // Vaqt mezonlari validatsiyasi (EKG ham qabul vaqtiga tekshiriladi)
    const vaqtFields = (isInf
      ? [['edit-ekg-vaqti-d','edit-ekg-vaqti-t','EKG vaqti'],['edit-tlt-vaqt-d','edit-tlt-vaqt-t','TLT vaqti'],['edit-pci-vaqt-d','edit-pci-vaqt-t','PCI vaqti']]
      : [['edit-kt-vaqti-d','edit-kt-vaqti-t','KT/MSKT vaqti'],['edit-trombolizis-vaqti-d','edit-trombolizis-vaqti-t','Trombolizis vaqti'],['edit-trombektomiya-vaqti-d','edit-trombektomiya-vaqti-t','Trombektomiya vaqti']]
    ).filter(([dId]) => !!g(dId));
    for (const [dId, tId, label] of vaqtFields) {
      const d = g(dId)?.value, timeValue = g(tId)?.value;
      if (!d && !timeValue) continue;
      if (d && !timeValue) { showToast(t('validation.labelTime', { label }), 'error', 4000); return; }
      if (!d && timeValue) { showToast(t('validation.labelDate', { label }), 'error', 4000); return; }
      const vt = new Date(`${d}T${timeValue}:00+05:00`);
      if (vt > now) { showToast(t('validation.labelFuture', { label }), 'error', 5000); return; }
      if (qv && vt < qv) { showToast(t('validation.labelBeforeAdmission', { label }), 'error', 5000); return; }
    }
    // Chiqarilgan sana/vaqt tekshiruvi
    const chiqishD = g('edit-chiqish-d')?.value, chiqishT = g('edit-chiqish-t')?.value;
    const newStatus = g('edit-status')?.value;
    let chiqishIso = null;
    if (newStatus !== 'active' && (chiqishD || chiqishT)) {
      if (!chiqishD) { showToast(t('discharge.dateRequired'), 'error', 4000); return; }
      if (!chiqishT) { showToast(t('discharge.timeRequired'), 'error', 4000); return; }
      const cd = new Date(`${chiqishD}T${chiqishT}:00+05:00`);
      if (cd > now) { showToast(t('discharge.future'), 'error', 5000); return; }
      if (qv && cd < qv) { showToast(t('discharge.beforeAdmission'), 'error', 5000); return; }
      chiqishIso = cd.toISOString();
    }
    // Insult: GCS ≤8 (koma) bo'lsa NIHSS kamida 7 bo'lishi kerak
    if (!isInf) {
      const gE = parseInt(g('edit-gcs')?.value), nE = parseInt(g('edit-nihss')?.value);
      if (gE >= 3 && gE <= 8 && nE >= 0 && nE < 7) {
        g('edit-gcs')?.classList.add('border-red-500');
        g('edit-nihss')?.classList.add('border-red-500');
        showToast(t('validation.gcsNihssMismatch'), 'error', 8000);
        return;
      }
    }
    // Bo'y — faqat santimetrda, butun son (metrda kiritilsa xato)
    const boyRawE = g('edit-boy')?.value || '';
    if (boyRawE) {
      const boyVE = parseFloat(boyRawE.replace(',', '.'));
      if (boyRawE.includes('.') || boyRawE.includes(',') || boyVE < 100 || boyVE > 230) {
        g('edit-boy')?.classList.add('border-red-500');
        showToast(t('validation.heightCentimetres'), 'error', 7000);
        return;
      }
    }
    const vaznRawE = g('edit-vazn')?.value || '';
    if (vaznRawE) {
      const vaznVE = parseFloat(vaznRawE);
      if (!(vaznVE >= 2 && vaznVE <= 350)) {
        g('edit-vazn')?.classList.add('border-red-500');
        showToast(t('validation.weightRange'), 'error', 6000);
        return;
      }
    }
    const ahaEl = g('edit-aha');
    if (ahaEl && ahaEl.value !== '' && ahaEl.value !== ahaEl.defaultValue) {
      const ahaV = Number(ahaEl.value);
      if (!(Number.isInteger(ahaV) && ahaV >= 0 && ahaV <= 18)) {
        ahaEl.classList.add('border-red-500');
        showToast(t('validation.ahaRange'), 'error', 6000);
        return;
      }
    }
    const btn = document.getElementById('btn-edit-save');
    setLoading(btn, true);
    const qabulVaqt = qv ? qv.toISOString() : null;
    const updates = {
      fio,
      jins:          g('edit-jins')?.value || null,
      vazn:          vaznRawE ? parseFloat(vaznRawE) : null,
      boy:           boyRawE ? parseInt(boyRawE) : null,
      viloyat:       g('edit-viloyat')?.value || null,
      muassasa:      g('edit-muassasa')?.value || null,
      murojaat_yoli: g('edit-murojaat')?.value || null,
      status:        g('edit-status')?.value || null,
      tugilgan_sana: g('edit-tugilgan')?.value || null,
      tugilgan_yil:  g('edit-tugilgan')?.value || null,
      qabul_vaqt:    qabulVaqt,
      qon_bosimi:    g('edit-qb')?.value || null,
      aha_bali:      g('edit-aha')?.value !== '' ? parseInt(g('edit-aha').value) : null,
      simptom_vaqt:  simptomYangi,
      muolaja_turi:  g('edit-muolaja')?.value || null,
      birlamchi_yoki_takroriy: g('edit-birlamchi')?.value || null,
    };
    if (isInf) {
      updates.puls         = g('edit-puls')?.value ? parseInt(g('edit-puls').value) : null;
      updates.infarkt_turi = g('edit-turi')?.value || null;
      updates.killip       = g('edit-killip')?.value || null;
      updates.troponin     = g('edit-troponin')?.value || null;
      updates.kkfmb        = g('edit-kkfmb')?.value || null;
      // GRACE — faqat NSTEMI uchun saqlanadi, boshqa turlarda tozalanadi
      updates.grace_bali   = (updates.infarkt_turi || '').toUpperCase().includes('NSTEMI')
        ? (g('edit-grace')?.value ? parseInt(g('edit-grace').value) : null)
        : null;
      const ekgD = g('edit-ekg-vaqti-d')?.value, ekgT = g('edit-ekg-vaqti-t')?.value;
      updates.ekg_vaqti    = ekgT || null;
      updates.ekg_vaqti_ts = (ekgD && ekgT) ? new Date(`${ekgD}T${ekgT}:00+05:00`).toISOString() : null;
      updates.tlt_vaqt     = splitToUTC('edit-tlt-vaqt-d', 'edit-tlt-vaqt-t');
      updates.pci_vaqt     = splitToUTC('edit-pci-vaqt-d', 'edit-pci-vaqt-t');
    } else {
      updates.insult_turi         = g('edit-turi')?.value || null;
      updates.puls                = g('edit-puls')?.value ? parseInt(g('edit-puls').value) : null;
      updates.nihss_qabul         = g('edit-nihss')?.value ? parseInt(g('edit-nihss').value) : null;
      updates.gcs_bali            = g('edit-gcs')?.value ? parseInt(g('edit-gcs').value) : null;
      updates.kt_vaqti            = splitToUTC('edit-kt-vaqti-d', 'edit-kt-vaqti-t');
      const tv = g('edit-tasvir')?.value;
      if (tv === 'MSKT' || tv === 'MRT') {
        updates.mskt = "Ha – o'tkazildi";
        updates.tasvir_turi = tv;
        updates.tasvir_yoq_sababi = null;
      } else if (tv === 'yoq') {
        updates.mskt = "Yo'q – boshqa sabab";
        updates.tasvir_turi = null;
        updates.tasvir_yoq_sababi = g('edit-tasvir-yoq-sababi')?.value || null;
      }
      updates.trombolizis_vaqti   = splitToUTC('edit-trombolizis-vaqti-d', 'edit-trombolizis-vaqti-t');
      updates.trombektomiya_vaqti = splitToUTC('edit-trombektomiya-vaqti-d', 'edit-trombektomiya-vaqti-t');
    }
    // Tahrirdan keyin bemor reperfuziyaga nomzod bo'lib qolsa (oynada kelgan, muolaja qilinmagan) —
    // yangi formadagi kabi sababi so'raladi. Oldin tahrirlash bu savolni chetlab o'tardi.
    if (!p.reperfuziya_rad_sababi) {
      const oldin = DB.reperfuziyaNomzodi(type, p);
      const keyin = DB.reperfuziyaNomzodi(type, { ...p, ...updates });
      if (keyin && !oldin) {
        const sabab = await reperfuziyaSababSora(keyin.nomi, keyin.oyna);
        if (!sabab) return;
        updates.reperfuziya_rad_sababi = sabab;
      }
    }
    try {
      // Avval K/T raqamini ko'chiramiz (band bo'lsa xato beradi va hech narsa o'zgarmaydi)
      if (ktChanged) await DB.renameKtNo(p.kt_no, newKtRaw, type, p.id);
      const ktNo = ktChanged ? newKtRaw : p.kt_no;
      const result = isInf
        ? await DB.infarktUpdate(ktNo, updates)
        : await DB.insultUpdate(ktNo, updates);
      // Chiqarilgan sana/vaqt — chiqarish jadvalidagi yozuvni yangilaymiz yoki yaratamiz
      if (chiqishIso && newStatus !== 'active') {
        const tbl = isInf ? 'infarkt_chiqarish' : 'insult_chiqarish';
        const sb = getSupabase();
        const fk = isInf ? 'infarkt_qabul_id' : 'insult_qabul_id';
        let { data: exRows } = p.id
          ? await sb.from(tbl).select('id').eq(fk, p.id).order('created_at', { ascending: false }).limit(1)
          : { data: [] };
        if (!exRows || exRows.length === 0) {
          ({ data: exRows } = await sb.from(tbl).select('id').eq('kt_no', ktNo).is(fk, null)
            .order('created_at', { ascending: false }).limit(1));
        }
        if (exRows && exRows.length > 0) {
          await sb.from(tbl).update({ chiqish_sana: chiqishIso }).eq('id', exRows[0].id);
        } else {
          const rec = { kt_no: ktNo, chiqish_sana: chiqishIso, ...(p.id ? { [fk]: p.id } : {}) };
          if (isInf) rec.chiqish_holat = newStatus === 'vafot' ? 'Vafot etdi' : null;
          else { rec.natija = newStatus === 'vafot' ? 'Vafot etdi' : null; rec.viloyat = updates.viloyat || p.viloyat || null; }
          await sb.from(tbl).insert(rec);
        }
        BemorKartaPage._patient = { ...p, ...result, kt_no: ktNo, _chiqarish: { ...(p._chiqarish || {}), chiqish_sana: chiqishIso } };
      } else {
        BemorKartaPage._patient = { ...p, ...result, kt_no: ktNo, _chiqarish: p._chiqarish };
      }
      closeModal();
      if (ktChanged) {
        showToast(t('patientCard.ktChanged', { kt: ktNo }), 'success', 5000);
        // URL va sahifani yangi raqam bilan qayta ochamiz
        Router.go('bemor-karta', { kt_no: ktNo, type, id: p.id });
        return;
      }
      showToast(t('patientCard.updated'), 'success');
      BemorKartaPage.renderContent(BemorKartaPage._patient, type);
      if (type === 'insult') BemorKartaPage.botHolatYukla();
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  // ===== INSULT NAZORAT botiga yuborish =====
  _botBusy: false,

  botTugmaHtml(h, yuklanmoqda = false) {
    const base = 'px-4 py-2 rounded-lg text-sm font-bold shadow-md transition-colors flex items-center gap-2';
    if (yuklanmoqda) {
      return `<button class="${base} bg-white/20 text-white opacity-70 cursor-wait" disabled>${t('bot.sending')}</button>`;
    }
    if (h && h.status === 'yuborilgan') {
      return `<span class="flex items-center gap-2 flex-wrap">
        <button class="${base} bg-emerald-600/90 text-white cursor-default" disabled title="${esc(Utils.formatDateTime(h.yuborilgan_vaqt))}">✓ ${t('bot.sent')}</button>
        <button class="${base} bg-white text-purple-800 hover:bg-purple-50" onclick="BemorKartaPage.botYangiKod()" title="${esc(t('bot.newCodeHint'))}">🔑 ${t('bot.newCode')}</button>
        <button class="${base} bg-white text-red-700 hover:bg-red-50" onclick="BemorKartaPage.botdanUzish()" title="${esc(t('bot.unlinkHint'))}">🔌 ${t('bot.unlink')}</button>
      </span>`;
    }
    if (h && h.status === 'xato') {
      return `<button class="${base} bg-red-600/90 hover:bg-red-600 text-white" onclick="BemorKartaPage.botgaYuborish()" title="${esc(h.xato_matn || '')}">${t('bot.retry')}</button>`;
    }
    return `<button class="${base} bg-white text-purple-800 hover:bg-purple-50" onclick="BemorKartaPage.botgaYuborish()">🧠 ${t('bot.send')}</button>`;
  },

  botTugmaYangila(h, yuklanmoqda = false) {
    const el = document.getElementById('bot-yuborish-wrap');
    if (el) el.innerHTML = BemorKartaPage.botTugmaHtml(h, yuklanmoqda);
  },

  async botHolatYukla() {
    const p = BemorKartaPage._patient;
    if (!p?.id) return;
    // «Nazorat yubora oladi» galochkasi yo'q shifokor va viloyat adminiga tugma ko'rsatilmaydi (server ham ruxsat
    // bermaydi). Ruxsat aniqlanmaguncha yoki tekshirib bo'lmasa ham tugma chiqmaydi.
    const ruxsat = await DB.insultNazoratRuxsatim().catch(() => false);
    if (BemorKartaPage._patient?.id !== p.id) return;
    if (!ruxsat) {
      document.getElementById('bot-yuborish-wrap')?.remove();
      return;
    }
    try {
      let h = await DB.insultBotHolat(p.id);
      if (h && h.status === 'yuborilgan') {
        // Shifokor botda bemorni nazoratdan chiqargan bo'lsa — yuborishdan oldingi holat (qayta yuborish mumkin)
        try {
          const nz = await DB.insultNazorat(p.id, 'holat');
          if (nz && nz.bemor_bor === false && nz.nazorat_tugadi) h = null;
        } catch (e) { /* bot holatini o'qib bo'lmasa registrdagi holat qoladi */ }
      }
      if (BemorKartaPage._patient?.id !== p.id) return;
      BemorKartaPage._botHolat = h;
      BemorKartaPage.botTugmaYangila(BemorKartaPage._botHolat);
    } catch (e) {
      // holat o'qib bo'lmasa tugma oddiy ko'rinishda chiqadi; yuborishda server qayta tekshiradi
      if (BemorKartaPage._patient?.id === p.id) BemorKartaPage.botTugmaYangila(null);
    }
  },

  async botgaYuborish() {
    const p = BemorKartaPage._patient;
    if (!p?.id || BemorKartaPage._botBusy) return;
    BemorKartaPage._botBusy = true;
    BemorKartaPage.botTugmaYangila(null, true);
    try {
      const r = await DB.insultBotYubor(p.id);
      BemorKartaPage._botHolat = { status: 'yuborilgan', yuborilgan_vaqt: r.yuborilgan_vaqt };
      BemorKartaPage.botTugmaYangila(BemorKartaPage._botHolat);
      showToast(t('bot.success'), 'success', 6000);
      BemorKartaPage.botKodOyna(r);
    } catch (e) {
      if (e.code === 'already_sent') {
        showToast(t('bot.alreadySent'), 'info', 6000);
        await BemorKartaPage.botHolatYukla();
      } else {
        showToast(e.message || t('bot.networkError'), 'error', 9000);
        await BemorKartaPage.botHolatYukla();
        if (!BemorKartaPage._botHolat || BemorKartaPage._botHolat.status !== 'xato') {
          BemorKartaPage._botHolat = { status: 'xato', xato_matn: e.message };
          BemorKartaPage.botTugmaYangila(BemorKartaPage._botHolat);
        }
      }
    } finally {
      BemorKartaPage._botBusy = false;
    }
  },

  // Yangi bog'lash kodi: bemor kodni yo'qotgan, muddati o'tgan yoki telefonini almashtirgan bo'lsa
  async botYangiKod() {
    const p = BemorKartaPage._patient;
    if (!p?.id || BemorKartaPage._botBusy) return;
    if (!confirm(t('bot.newCodeConfirm'))) return;
    BemorKartaPage._botBusy = true;
    try {
      const r = await DB.insultBotYangiKod(p.id);
      BemorKartaPage.botKodOyna(r);
    } catch (e) {
      showToast(e.message || t('bot.networkError'), 'error', 9000);
      if (e.code === 'removed' || e.code === 'not_sent') await BemorKartaPage.botHolatYukla();
    } finally {
      BemorKartaPage._botBusy = false;
    }
  },

  // «Botdan uzish»: bemor botdagi kuzatuvdan chiqariladi (dorilar to'xtaydi, navbatdagi xabarlar bekor bo'ladi).
  // Bemor ma'lumotlari va tarix o'chmaydi; tugma «Botga yuborish» holatiga qaytadi, keyin qayta yuborish mumkin.
  async botdanUzish() {
    const p = BemorKartaPage._patient;
    if (!p?.id || BemorKartaPage._botBusy) return;
    if (!confirm(t('bot.unlinkConfirm'))) return;
    BemorKartaPage._botBusy = true;
    try {
      const r = await DB.insultNazorat(p.id, 'botdan_uzish');
      const n = Number(r?.dorilar) || 0;
      showToast(n ? t('bot.unlinkedDrugs', { n }) : t('bot.unlinked'), 'success', 7000);
    } catch (e) {
      showToast(e.message || t('bot.networkError'), 'error', 9000);
    } finally {
      BemorKartaPage._botBusy = false;
    }
    if (BemorKartaPage._patient?.id !== p.id) return;
    await BemorKartaPage.botHolatYukla();
    if (BemorKartaPage._activeTab === 8) BemorKartaPage.loadTab(8);
  },

  // Bog'lash oynasi: QR kod (t.me/<bot>?start=KOD) + zaxira sifatida kodning o'zi.
  // QR brauzerda yasaladi; kod va havola hech qayerda saqlanmaydi.
  HAVOLA_RE: /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Z0-9]{4,16}$/,

  botKodOyna(r) {
    const old = document.getElementById('bot-kod-oyna');
    if (old) old.remove();
    const muddat = r.muddat ? Utils.formatDateTime(r.muddat) : '';
    const havola = BemorKartaPage.HAVOLA_RE.test(String(r.havola || '')) ? r.havola : '';
    BemorKartaPage._botKod = { kod: r.kod, havola, muddat };
    const el = document.createElement('div');
    el.id = 'bot-kod-oyna';
    el.innerHTML = `
      <div class="fixed inset-0 bg-gray-900/50 flex items-center justify-center z-[10000] p-4">
        <div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6" style="max-height:calc(100vh - 32px);overflow-y:auto">
          <h3 class="text-lg font-bold text-gray-900 mb-2">🧠 ${t('bot.qrTitle')}</h3>
          <p class="text-sm text-gray-600 mb-4">${t('bot.qrHelp')}</p>
          ${r.bog_langan ? `<p class="text-sm mb-4 p-2 rounded" style="background:#fefce8;border:1px solid #fde68a;color:#854d0e">${t('bot.newCodeLinked')}</p>` : ''}
          <div id="bot-qr" class="flex justify-center mb-3" style="min-height:120px"><span class="text-sm text-gray-400" style="align-self:center">…</span></div>
          <ol class="text-sm text-gray-700 mb-3" style="background:#f5f3ff;border:1px solid #ede9fe;border-radius:12px;padding:10px 14px 10px 32px;list-style:decimal;line-height:1.7">
            <li>${t('bot.qrStep1')}</li><li>${t('bot.qrStep2')}</li><li>${t('bot.qrStep3')}</li>
          </ol>
          <div class="text-center text-sm text-gray-500 mb-1">${t('bot.qrManual')}
            <span class="font-mono font-bold text-purple-700" style="user-select:all;font-size:20px;letter-spacing:.15em;margin-left:4px">${esc(r.kod)}</span></div>
          <p class="text-xs text-gray-500 text-center mb-2">${t('bot.codeExpires', { date: esc(muddat) })}</p>
          <p class="text-xs text-red-600 mb-4">${t('bot.qrOnce')}</p>
          <div class="flex gap-2 justify-end flex-wrap">
            <button id="bot-qr-print" class="btn btn-secondary" disabled onclick="BemorKartaPage.botQrChop()">🖨️ ${t('bot.print')}</button>
            ${havola ? `<button class="btn btn-secondary" onclick="BemorKartaPage.botKodNusxa('${esc(havola)}')">${t('bot.copyLink')}</button>` : ''}
            <button class="btn btn-primary" onclick="BemorKartaPage.botKodYop()">${t('common.close')}</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(el);
    BemorKartaPage._botQrChiz(havola);
  },

  botKodYop() {
    BemorKartaPage._botKod = null;
    document.getElementById('bot-kod-oyna')?.remove();
  },

  async _botQrChiz(havola) {
    const joy = () => document.getElementById('bot-qr');
    if (!havola) { if (joy()) joy().innerHTML = `<p class="text-sm text-amber-700">${t('bot.qrFail')}</p>`; return; }
    try {
      const qrcode = await AssetLoader.qrcode();
      const q = qrcode(0, 'M');
      q.addData(havola);
      q.make();
      const svg = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      if (!joy() || BemorKartaPage._botKod?.havola !== havola) return;
      joy().innerHTML = `<div style="width:240px;height:240px;border:1px solid #e5e7eb;border-radius:12px;padding:6px;background:#fff">${svg}</div>`;
      BemorKartaPage._botKod.svg = svg;
      const pb = document.getElementById('bot-qr-print');
      if (pb) pb.disabled = false;
    } catch (e) {
      if (joy()) joy().innerHTML = `<p class="text-sm text-amber-700">${t('bot.qrFail')}</p>`;
    }
  },

  // Bemorga beriladigan varaq: QR, qadamlar va zaxira kod (bemorning shaxsiy ma'lumoti yo'q)
  botQrChop() {
    const k = BemorKartaPage._botKod;
    if (!k?.svg) return;
    const w = window.open('', '_blank', 'width=600,height=800');
    if (!w) { showToast(t('bot.qrFail'), 'error', 6000); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>INSULT NAZORAT</title>
      <style>body{font-family:system-ui,sans-serif;text-align:center;padding:32px;color:#111}h1{font-size:22px;margin:0 0 12px}
      p{font-size:15px;line-height:1.5;margin:0 0 16px}.qr{width:300px;height:300px;margin:0 auto 16px}ol{display:inline-block;text-align:left;font-size:15px;line-height:1.8;margin:0 0 16px}
      .kod{font-family:monospace;font-size:26px;font-weight:700;letter-spacing:.2em}</style></head><body>
      <h1>🧠 ${esc(t('bot.qrTitle'))}</h1><p>${esc(t('bot.qrHelp'))}</p>
      <div class="qr">${k.svg}</div>
      <ol><li>${esc(t('bot.qrStep1'))}</li><li>${esc(t('bot.qrStep2'))}</li><li>${esc(t('bot.qrStep3'))}</li></ol>
      <p>${esc(t('bot.qrManual'))}<br><span class="kod">${esc(k.kod)}</span></p>
      <p style="font-size:13px;color:#555">${esc(t('bot.codeExpires', { date: k.muddat }))}</p>
      </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => { try { w.print(); } catch (e) {} }, 300);
  },

  botKodNusxa(havola) {
    const ok = () => showToast(t('bot.copied'), 'success', 2500);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(havola).then(ok, () => showToast(havola, 'info', 12000));
    else showToast(havola, 'info', 12000);
  },

  // ===== «Nazorat» tabi: dori tayinlash, bemorga xabar, bemor savollari, javoblar (bot bazasida) =====
  _nzBusy: false,
  _nzSavolId: null,
  JAVOB_MAX: 750,

  _nzBadgeQoy(n) {
    const b = document.getElementById('nz-tab-badge');
    if (!b) return;
    b.textContent = String(n || 0);
    b.style.display = n > 0 ? 'inline-block' : 'none';
  },

  // Tab tugmasidagi son: «Savollar» menyusi keshidan (qo'shimcha so'rovsiz); tab ochilganda aniq son bilan yangilanadi
  async _nzBadgeKeshdan(id) {
    try {
      const data = await Components.savollarOl();
      if (BemorKartaPage._patient?.id !== id) return;
      BemorKartaPage._nzBadgeQoy(data.filter(q => q.bemor_id === id).length);
    } catch (e) { /* badge ko'rsatilmaydi */ }
  },

  async renderNazorat(el, p) {
    el.innerHTML = `<div class="card p-6 text-gray-500">${t('nz.loading')}</div>`;
    let h;
    try {
      h = await DB.insultNazorat(p.id, 'holat');
    } catch (e) {
      if (BemorKartaPage._activeTab !== 8) return;
      el.innerHTML = `<div class="card p-6 text-red-700">${esc(e.message)}</div>`;
      return;
    }
    if (BemorKartaPage._activeTab !== 8 || BemorKartaPage._patient?.id !== p.id) return;
    BemorKartaPage._nzHolat = h;
    // Nazoratdan chiqarilgan bemor: avvalgi tarix faqat o'qish uchun ko'rsatiladi
    let chiqarilgan = null;
    if (!h.bemor_bor && h.nazorat_tugadi && h.tarix) {
      chiqarilgan = h.nazorat_tugadi;
      h = { ...h.tarix, bemor_bor: true, bog_langan: false, yoza_oladi: false };
    }
    if (!h.bemor_bor) {
      el.innerHTML = `<div class="card p-6"><h3 class="card-title mb-2">🧠 ${t('nz.title')}</h3><p class="text-sm text-gray-600">${t('nz.notSent')}</p></div>`;
      return;
    }
    const yoza = h.yoza_oladi === true;
    const fmt = (v) => v ? esc(Utils.formatDateTime(v)) : '—';
    const fmtSana = (v) => v ? esc(Utils.formatDate(v)) : '—';
    const inp = 'form-input w-full';
    const tayinlovlar = h.tayinlovlar || [];
    const xabarlar = h.xabarlar || [];
    const savollar = h.savollar || [];
    const ochiqSoni = chiqarilgan ? 0 : savollar.filter(q => !q.javob_vaqt).length;
    BemorKartaPage._nzBadgeQoy(ochiqSoni);
    BemorKartaPage._nzSavollar = savollar;
    BemorKartaPage._nzTayinlovlar = tayinlovlar;
    if (BemorKartaPage._nzSavolId && !savollar.some(q => q.id === BemorKartaPage._nzSavolId && !q.javob_vaqt)) BemorKartaPage._nzSavolId = null;
    const ertaga = new Date(Date.now() + 29 * 3600 * 1000).toISOString().slice(0, 10); // Toshkent; bugun tayinlangan dori ertadan boshlanadi

    const tayRows = tayinlovlar.map(d => `
      <tr class="border-b border-gray-100 ${d.faol ? '' : 'text-gray-400'}">
        <td class="py-2 px-1 font-semibold">${esc(d.dori_nomi)}</td>
        <td class="py-2 px-1">${esc(d.doza)}</td>
        <td class="py-2 px-1">${esc((d.vaqtlar || []).join(', '))} · ${t('nz.daysFrom', { days: d.kunlar, date: fmtSana(d.boshlanish) })}${d.izoh ? `<div class="text-xs text-gray-500">${esc(d.izoh)}</div>` : ''}</td>
        <td class="py-2 px-1">${esc(d.tayinlagan_fio || '—')}<div class="text-xs text-gray-500">${fmt(d.created_at)}</div></td>
        <td class="py-2 px-1 text-right">${d.faol
          ? (yoza ? `<button class="text-sm text-red-600 hover:underline" onclick="BemorKartaPage.nzDoriBekor('${esc(d.id)}')">${t('nz.cancel')}</button>` : `<span class="badge badge-green">${t('nz.active')}</span>`)
          : `<span class="text-xs">${t('nz.cancelled')}</span>`}</td>
      </tr>`).join('');

    const holatMatn = { kutilmoqda: t('nz.st.kutilmoqda'), yuborilmoqda: t('nz.st.yuborilmoqda'), yuborildi: t('nz.st.yuborildi'), xato: t('nz.st.xato') };
    const javobMatn = { ichdi: t('nz.ans.ichdi'), ichmadi: t('nz.ans.ichmadi') };
    const savolRow = (q) => `
      <tr class="border-b border-gray-100 align-top" style="background:#fefce8">
        <td class="py-2 px-1 whitespace-nowrap">${fmt(q.created_at)}</td>
        <td class="py-2 px-1"><span class="text-xs font-semibold" style="color:#a16207">${t('nz.q.label')}</span><div style="white-space:pre-wrap">${esc(q.matn)}</div></td>
        <td class="py-2 px-1 ${q.javob_vaqt ? 'text-green-600' : 'text-amber-600'}">${q.javob_vaqt
          ? `${t('nz.q.answered')}<div class="text-xs text-gray-500">${fmt(q.javob_vaqt)}${q.javob_bergan_fio ? ' · ' + esc(q.javob_bergan_fio) : ''}</div>`
          : t('nz.q.waiting')}</td>
        <td class="py-2 px-1">${!q.javob_vaqt && yoza && h.bog_langan
          ? `<button class="btn btn-primary" style="padding:4px 10px;font-size:13px" onclick="BemorKartaPage.nzJavobYoz('${esc(q.id)}')">${t('nz.q.reply')}</button>` : ''}</td>
      </tr>`;
    const xabRow = (x) => {
      const javob = x.turi !== 'dori' ? '' : (x.javob
        ? `<span class="font-semibold ${x.javob === 'ichdi' ? 'text-green-600' : 'text-red-600'}">${javobMatn[x.javob] || esc(x.javob)}</span>`
        : (x.holat === 'yuborildi' ? `<span class="text-gray-400">${t('nz.ans.none')}</span>` : ''));
      const holatRang = x.holat === 'xato' ? 'text-red-600' : (x.holat === 'yuborildi' ? 'text-gray-700' : 'text-amber-600');
      return `
      <tr class="border-b border-gray-100 align-top">
        <td class="py-2 px-1 whitespace-nowrap">${fmt(x.reja_vaqt)}</td>
        <td class="py-2 px-1"><span class="text-xs text-gray-500">${x.turi === 'dori' ? t('nz.reminder') : t('nz.fromDoctor') + (x.yaratgan_fio ? ' · ' + esc(x.yaratgan_fio) : '')}</span><div style="white-space:pre-wrap">${esc(x.matn)}</div></td>
        <td class="py-2 px-1 ${holatRang}">${holatMatn[x.holat] || esc(x.holat)}</td>
        <td class="py-2 px-1">${javob}</td>
      </tr>`;
    };
    const vaqtlar = [
      ...xabarlar.map(x => ({ v: x.reja_vaqt, html: () => xabRow(x) })),
      ...savollar.map(q => ({ v: q.created_at, html: () => savolRow(q) })),
    ].sort((a, b) => String(b.v || '').localeCompare(String(a.v || '')));
    const xabRows = vaqtlar.map(r => r.html()).join('');

    el.innerHTML = `
      <div class="card p-5 mb-4 flex items-center justify-between gap-3 flex-wrap">
        <div class="text-sm">
          ${chiqarilgan
            ? `<span class="inline-block rounded-full bg-gray-400 mr-2" style="width:10px;height:10px"></span>${t('nz.removedStatus', { date: fmtSana(chiqarilgan) })}`
            : (h.bog_langan
              ? `<span class="inline-block rounded-full bg-green-500 mr-2" style="width:10px;height:10px"></span>${t('nz.linked')} · ${fmt(h.bog_langan_vaqt)}`
              : `<span class="inline-block rounded-full bg-amber-500 mr-2" style="width:10px;height:10px"></span>${t('nz.notLinked')}`)}
          <div class="mt-2">📅 ${t('nz.nextVisit')}: <span class="font-semibold">${h.keyingi_tashrif ? fmtSana(h.keyingi_tashrif) : esc(t('nz.visitNotSet'))}</span></div>
        </div>
        <button class="btn btn-secondary" onclick="BemorKartaPage.loadTab(8)">${t('nz.refresh')}</button>
      </div>
      ${chiqarilgan
        ? `<div class="card p-4 mb-4 text-sm" style="background:#f8fafc;border:1px solid #e2e8f0">${t('nz.removedHistory')}</div>`
        : (yoza ? '' : `<div class="card p-4 mb-4 text-sm text-gray-600">${t('nz.readOnly')}</div>`)}

      <div class="card p-5 mb-4">
        <h3 class="card-title mb-3">💊 ${t('nz.drugs')}</h3>
        ${yoza ? `
        <div class="mb-3">
          <label class="form-label" for="nz-tanla">${t('nz.pickDrug')}</label>
          <select id="nz-tanla" class="${inp}" onchange="BemorKartaPage.nzDoriTanla(this.value)">
            <option value="">${t('nz.pickDrugPh')}</option>
            ${BemorKartaPage._nzGuruhlar().map(g => `<optgroup label="${esc(g.nom)}">${g.dorilar.map(d => `<option value="${esc(d[0])}">${esc(d[0])}</option>`).join('')}</optgroup>`).join('')}
          </select>
          <div id="nz-tez"></div>
        </div>
        <div class="mb-3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">
          <div><label class="form-label">${t('nz.drugName')}</label><input id="nz-dori" class="${inp}" maxlength="120" oninput="BemorKartaPage._nzTezChiz()"></div>
          <div><label class="form-label">${t('nz.dose')}</label><input id="nz-doza" class="${inp}" maxlength="60" placeholder="100 mg"></div>
          <div><label class="form-label">${t('nz.time1')}</label><input id="nz-vaqt1" type="time" class="${inp}"></div>
          <div><label class="form-label">${t('nz.time2')}</label><input id="nz-vaqt2" type="time" class="${inp}"></div>
          <div><label class="form-label">${t('nz.time3')}</label><input id="nz-vaqt3" type="time" class="${inp}"></div>
          <div><label class="form-label">${t('nz.days')}</label><input id="nz-kun" type="number" min="1" max="365" class="${inp}" value="30"></div>
          <div><label class="form-label">${t('nz.start')}</label><input id="nz-sana" type="date" class="${inp}" value="${ertaga}" min="${ertaga}"></div>
          <div style="grid-column:1/-1"><label class="form-label">${t('nz.note')}</label><input id="nz-izoh" class="${inp}" maxlength="300"></div>
        </div>
        <button id="nz-dori-btn" class="btn btn-primary" onclick="BemorKartaPage.nzDoriSaqla()">${t('nz.saveDrug')}</button>
        <p class="text-xs text-gray-500 mt-2">${t('nz.doctorOnly')}</p>` : ''}
        ${tayinlovlar.length ? `
        <div class="overflow-x-auto mt-4"><table class="w-full text-sm">
          <thead><tr class="text-left text-gray-500 border-b"><th class="py-2 px-1">${t('nz.drugName')}</th><th>${t('nz.dose')}</th><th>${t('nz.schedule')}</th><th>${t('nz.prescribedBy')}</th><th></th></tr></thead>
          <tbody>${tayRows}</tbody></table></div>` : `<p class="text-sm text-gray-500 mt-3">${t('nz.noDrugs')}</p>`}
      </div>

      ${yoza ? `
      <div class="card p-5 mb-4">
        <h3 class="card-title mb-3">✉️ ${t('nz.message')}</h3>
        <div id="nz-javob-info" class="text-sm mb-2 p-2 rounded" style="display:none;background:#fefce8;border:1px solid #fde68a"></div>
        <textarea id="nz-xabar" class="${inp}" rows="3" maxlength="1000" placeholder="${esc(t('nz.messagePh'))}"></textarea>
        <button id="nz-xabar-btn" class="btn btn-primary mt-3" ${h.bog_langan ? '' : 'disabled title="' + esc(t('nz.notLinked')) + '"'} onclick="BemorKartaPage.nzXabarYubor()">${t('nz.sendMessage')}</button>
      </div>` : ''}

      <div class="card p-5">
        <h3 class="card-title mb-3">📋 ${t('nz.answers')}</h3>
        ${xabRows ? `<div class="overflow-x-auto"><table class="w-full text-sm">
          <thead><tr class="text-left text-gray-500 border-b"><th class="py-2 px-1">${t('nz.colTime')}</th><th>${t('nz.colMessage')}</th><th>${t('nz.colStatus')}</th><th>${t('nz.colAnswer')}</th></tr></thead>
          <tbody>${xabRows}</tbody></table></div>` : `<p class="text-sm text-gray-500">${t('nz.noMessages')}</p>`}
      </div>`;
    BemorKartaPage._nzJavobInfo();
    BemorKartaPage._nzTezChiz();
  },

  // Tasdiqlangan dorilar ro'yxati. Botdagi dorilar.py bilan BIR XIL bo'lishi shart (insult-nazorat-bot).
  // Tavsiya emas: hech narsa oldindan tanlanmaydi, ro'yxatda yo'q dori yoki doza qo'lda yoziladi.
  _nzGuruhlar() {
    return [
      { nom: t('nz.gr.thinner'), dorilar: [['Aspirin', ['75 mg', '100 mg']], ['Klopidogrel', ['75 mg']], ['Rivaroksaban', ['15 mg', '20 mg']],
        ['Apiksaban', ['2,5 mg', '5 mg']], ['Dabigatran', ['110 mg', '150 mg']], ['Edoksaban', ['30 mg', '60 mg']], ['Varfarin', []]] },
      { nom: t('nz.gr.chol'), dorilar: [['Atorvastatin', ['10 mg', '20 mg', '40 mg', '80 mg']], ['Rozuvastatin', ['5 mg', '10 mg', '20 mg', '40 mg']], ['Ezetimib', ['10 mg']]] },
      { nom: t('card.bloodPressure'), dorilar: [['Amlodipin', ['5 mg', '10 mg']], ['Lizinopril', ['5 mg', '10 mg', '20 mg']], ['Perindopril', ['4 mg', '8 mg']], ['Losartan', ['50 mg', '100 mg']],
        ['Bisoprolol', ['2,5 mg', '5 mg', '10 mg']], ['Indapamid', ['1,5 mg', '2,5 mg']]] },
      { nom: t('risk.diabetes'), dorilar: [['Metformin', ['500 mg', '850 mg', '1000 mg']], ['Empagliflozin', ['10 mg']]] },
    ];
  },

  _nzNom: (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' '),

  // ===== Dori xavfsizligi ogohlantirishlari: botdagi dori_xavf.py bilan BIR XIL bo'lishi shart =====
  // Taqiqlamaydi va tavsiya bermaydi: sababni ko'rsatadi, qaror shifokorda.
  _nzXavf: {
    antiagregant: ['Aspirin', 'Klopidogrel', 'Tikagrelor', 'Prasugrel', 'Dipiridamol', 'Silostazol'],
    antikoagulyant: ['Rivaroksaban', 'Apiksaban', 'Dabigatran', 'Edoksaban', 'Varfarin', 'Enoksaparin', 'Geparin'],
    boshqa: ['Atorvastatin', 'Rozuvastatin', 'Amlodipin', 'Lizinopril', 'Losartan', 'Bisoprolol', 'Indapamid', 'Metformin',
      'Ezetimib', 'Perindopril', 'Empagliflozin'],
    savdo: { kardiomagnil: 'Aspirin', trombo: 'Aspirin', trombopol: 'Aspirin', ask: 'Aspirin', plaviks: 'Klopidogrel', ksarelto: 'Rivaroksaban',
      elikvis: 'Apiksaban', pradaksa: 'Dabigatran', brilinta: 'Tikagrelor', kleksan: 'Enoksaparin', heparin: 'Geparin' },
    // kunlik doza chegarasi, mg (super admin tasdiqlagan, 2026-12-22); varfarin INR bo'yicha
    chegaralar: { Aspirin: 150, Klopidogrel: 75, Rivaroksaban: 20, Apiksaban: 10, Dabigatran: 300, Atorvastatin: 80, Rozuvastatin: 40,
      Amlodipin: 10, Lizinopril: 40, Losartan: 100, Bisoprolol: 10, Indapamid: 2.5, Metformin: 2000,
      Ezetimib: 10, Perindopril: 8, Edoksaban: 60, Empagliflozin: 25 },
  },

  _nzSoz(s) {
    const k = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ';
    const l = 'a b v g d e e j z i y k l m n o p r s t u f h s ch sh sh - i - e yu ya o k g h'.split(' ');
    return [...s.toLowerCase()].map(h => (k.includes(h) ? l[k.indexOf(h)] : h)).join('').replace(/-/g, '').replace(/c(?=[eiy])/g, 's')
      .replace(/ph/g, 'f').replace(/ts/g, 's').replace(/x/g, 'ks').replace(/c/g, 'k').replace(/q/g, 'k').replace(/w/g, 'v').replace(/y/g, 'i')
      .replace(/(.)\1+/g, '$1');
  },

  // Bir xil yoki bitta harf farqi («Asperin»)
  _nzYaqin(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
  },

  _nzTani(nom) {
    const X = BemorKartaPage._nzXavf;
    const nomlar = [...X.antiagregant, ...X.antikoagulyant, ...X.boshqa].map(n => [n, n]).concat(Object.entries(X.savdo));
    const r = new Set();
    String(nom || '').split(/[^\p{L}\p{N}_]+/u).forEach(x => {
      const w = BemorKartaPage._nzSoz(x);
      if (!w) return;
      if (w.startsWith('asetilsalisil')) r.add('Aspirin');
      nomlar.forEach(([k, d]) => { if (BemorKartaPage._nzYaqin(w, BemorKartaPage._nzSoz(k))) r.add(d); });
    });
    return [...r].sort();
  },

  _nzMg(doza) {
    const m = String(doza || '').toLowerCase().match(/^\s*(\d+(?:[.,]\d+)?)\s*(mg|мг|g|г|gr|mkg|мкг)\.?\s*$/);
    if (!m) return null;
    return Number(m[1].replace(',', '.')) * ({ mg: 1, 'мг': 1, mkg: 0.001, 'мкг': 0.001 }[m[2]] || 1000);
  },

  _nzFaol() {
    const bugun = Date.parse(new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10));
    return (BemorKartaPage._nzTayinlovlar || []).filter(d => d.faol && Date.parse(String(d.boshlanish).slice(0, 10)) + d.kunlar * 86400000 > bugun);
  },

  // [{ tur, matn }] — faol: bemorning amaldagi dorilari
  _nzOgohlar(nom, doza, vaqtlar, faol, insultTuri) {
    const X = BemorKartaPage._nzXavf, tani = BemorKartaPage._nzTani, q = [];
    const bor = (a, b) => a.some(x => b.includes(x));
    const yangi = tani(nom), agr = bor(yangi, X.antiagregant), koa = bor(yangi, X.antikoagulyant);
    if ((agr || koa) && /gemorragik/i.test(insultTuri || '')) q.push({ tur: 'gem', matn: t('nz.warnHem') });
    const birXil = faol.filter(f => bor(yangi, tani(f.dori_nomi)) || BemorKartaPage._nzNom(f.dori_nomi) === BemorKartaPage._nzNom(nom));
    if (birXil.length) q.push({ tur: 'takror', matn: t('nz.dupWarn', { d: birXil.map(f => `${f.dori_nomi} ${f.doza}, ${(f.vaqtlar || []).join(', ')}`).join('; ') }) });
    const birga = faol.filter(f => (agr && bor(tani(f.dori_nomi), X.antikoagulyant)) || (koa && bor(tani(f.dori_nomi), X.antiagregant))).map(f => f.dori_nomi);
    if (birga.length || (agr && koa)) q.push({ tur: 'birga', matn: t('nz.warnCombo', { d: [...new Set([...birga, nom])].join(', ') }) });
    const chegara = yangi.length === 1 && vaqtlar.length ? X.chegaralar[yangi[0]] : null;
    const mg = BemorKartaPage._nzMg(doza);
    if (chegara && mg) {
      const kunlik = birXil.reduce((a, f) => a + (BemorKartaPage._nzMg(f.doza) || 0) * (f.vaqtlar || []).length, mg * vaqtlar.length);
      const son = (x) => String(Number(x.toFixed(3))).replace('.', ',');
      if (kunlik > chegara + 1e-9) q.push({ tur: 'doza', matn: t('nz.warnDose', { d: son(kunlik), m: son(chegara) }) });
    }
    return q;
  },

  // Boshqa dori tanlansa avvalgi dorining dozasi qolib ketmasin
  nzDoriTanla(nom) {
    if (!nom) return;
    const dori = document.getElementById('nz-dori');
    const doza = document.getElementById('nz-doza');
    if (dori.value !== nom) doza.value = '';
    dori.value = nom;
    BemorKartaPage._nzTezChiz();
  },

  nzTez(maydon, qiymat) {
    const qoy = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    if (maydon === 'vaqt') qiymat.split(',').concat('', '', '').slice(0, 3).forEach((v, i) => qoy('nz-vaqt' + (i + 1), v));
    else qoy('nz-' + maydon, qiymat);
    BemorKartaPage._nzTezChiz();
  },

  // Tanlangan dori bo'yicha doza, vaqt, kun va izoh tugmalari; tanlangani belgilanadi
  _nzTezChiz() {
    const el = document.getElementById('nz-tez');
    if (!el) return;
    const v = (id) => (document.getElementById(id)?.value || '').trim();
    const nom = v('nz-dori');
    const sel = document.getElementById('nz-tanla');
    const dori = BemorKartaPage._nzGuruhlar().flatMap(g => g.dorilar).find(d => BemorKartaPage._nzNom(d[0]) === BemorKartaPage._nzNom(nom));
    if (sel) sel.value = dori ? dori[0] : '';
    if (!nom) { el.innerHTML = ''; return; }
    const vaqt = ['nz-vaqt1', 'nz-vaqt2', 'nz-vaqt3'].map(id => v(id).slice(0, 5)).filter(Boolean).join(',');
    const qator = (yorliq, maydon, hozir, variantlar) => variantlar.length ? `
      <div class="flex items-center flex-wrap gap-2 mt-2"><span class="text-xs text-gray-500" style="min-width:90px">${yorliq}</span>
        ${variantlar.map(([yozuv, q]) => `<button type="button" class="btn ${q === hozir ? 'btn-primary' : 'btn-secondary'}" style="padding:4px 12px;font-size:13px" aria-pressed="${q === hozir}" onclick="BemorKartaPage.nzTez('${maydon}','${q}')">${esc(yozuv)}</button>`).join('')}</div>` : '';
    const ogoh = BemorKartaPage._nzOgohlar(nom, v('nz-doza'), vaqt ? vaqt.split(',') : [], BemorKartaPage._nzFaol(), BemorKartaPage._patient?.insult_turi);
    el.innerHTML = ogoh.map(o => `<div class="text-sm p-2 rounded mt-2" role="alert" style="${o.tur === 'takror' ? 'background:#fefce8;border:1px solid #fde68a;color:#854d0e' : 'background:#fef2f2;border:1px solid #fecaca;color:#991b1b'}">⚠️ ${esc(o.matn)}</div>`).join('')
      + qator(t('nz.dose'), 'doza', v('nz-doza'), (dori ? dori[1] : []).map(x => [x, x]))
      + qator(t('nz.time1'), 'vaqt', vaqt, [[t('nz.morning') + ' 08:00', '08:00'], [t('nz.evening') + ' 20:00', '20:00'], ['08:00, 20:00', '08:00,20:00'], ['08:00, 14:00, 20:00', '08:00,14:00,20:00']])
      + qator(t('nz.days'), 'kun', v('nz-kun'), ['7', '14', '30', '90'].map(x => [x, x]))
      + qator(t('ui.note'), 'izoh', v('nz-izoh'), [[t('nz.beforeMeal'), 'ovqatdan oldin'], [t('nz.afterMeal'), 'ovqatdan keyin'], [t('nz.noNote'), '']]);
  },

  // «Javob yozish»: xabar maydoni shu savolga javob rejimiga o'tadi
  nzJavobYoz(savolId) {
    BemorKartaPage._nzSavolId = savolId;
    BemorKartaPage._nzJavobInfo();
    const ta = document.getElementById('nz-xabar');
    if (ta) { ta.scrollIntoView({ behavior: 'smooth', block: 'center' }); ta.focus(); }
  },

  nzJavobBekor() {
    BemorKartaPage._nzSavolId = null;
    BemorKartaPage._nzJavobInfo();
  },

  _nzJavobInfo() {
    const info = document.getElementById('nz-javob-info');
    const ta = document.getElementById('nz-xabar');
    const btn = document.getElementById('nz-xabar-btn');
    if (!info || !ta || !btn) return;
    const q = (BemorKartaPage._nzSavollar || []).find(x => x.id === BemorKartaPage._nzSavolId);
    if (q) {
      const qisqa = q.matn.length > 120 ? q.matn.slice(0, 120) + '…' : q.matn;
      info.innerHTML = `${esc(t('nz.q.replyTo', { q: qisqa }))} <button class="text-sm text-gray-600 hover:underline" style="margin-left:8px" onclick="BemorKartaPage.nzJavobBekor()">${t('nz.cancel')}</button>`;
      info.style.display = 'block';
      ta.maxLength = BemorKartaPage.JAVOB_MAX;
      btn.textContent = t('nz.q.sendReply');
    } else {
      info.style.display = 'none';
      info.innerHTML = '';
      ta.maxLength = 1000;
      btn.textContent = t('nz.sendMessage');
    }
  },

  async _nzAmal(amal, extra, btnId) {
    const p = BemorKartaPage._patient;
    if (!p?.id || BemorKartaPage._nzBusy) return false;
    BemorKartaPage._nzBusy = true;
    const btn = btnId ? document.getElementById(btnId) : null;
    if (btn) btn.disabled = true;
    try {
      await DB.insultNazorat(p.id, amal, extra);
      return true;
    } catch (e) {
      showToast(e.message || t('bot.networkError'), 'error', 8000);
      return false;
    } finally {
      BemorKartaPage._nzBusy = false;
      if (btn) btn.disabled = false;
    }
  },

  async nzDoriSaqla() {
    const v = (id) => (document.getElementById(id)?.value || '').trim();
    const vaqtlar = [...new Set(['nz-vaqt1', 'nz-vaqt2', 'nz-vaqt3'].map(id => v(id).slice(0, 5)).filter(x => /^\d\d:\d\d$/.test(x)))];
    const kunlar = Number(v('nz-kun'));
    if (!v('nz-dori') || !v('nz-doza')) { showToast(t('nz.errNameDose'), 'error', 6000); return; }
    if (/^[\d\s.,/]+$/.test(v('nz-doza'))) { showToast(t('nz.errUnit'), 'error', 6000); return; } // «100» — birligi noma'lum
    if (!vaqtlar.length) { showToast(t('nz.errTime'), 'error', 6000); return; }
    if (!Number.isInteger(kunlar) || kunlar < 1 || kunlar > 365) { showToast(t('nz.errDays'), 'error', 6000); return; }
    const ogoh = BemorKartaPage._nzOgohlar(v('nz-dori'), v('nz-doza'), vaqtlar, BemorKartaPage._nzFaol(), BemorKartaPage._patient?.insult_turi);
    if (ogoh.length && !confirm(ogoh.map(o => '⚠️ ' + o.matn).join('\n\n') + '\n\n' + t('nz.warnConfirm'))) return;
    const ok = await BemorKartaPage._nzAmal('dori_qosh', {
      dori_nomi: v('nz-dori'), doza: v('nz-doza'), vaqtlar, kunlar,
      boshlanish: v('nz-sana') || null, izoh: v('nz-izoh') || null,
    }, 'nz-dori-btn');
    if (ok) { showToast(t('nz.saved'), 'success'); BemorKartaPage.loadTab(8); }
  },

  async nzDoriBekor(tayinlovId) {
    if (!confirm(t('nz.cancelConfirm'))) return;
    const ok = await BemorKartaPage._nzAmal('dori_bekor', { tayinlov_id: tayinlovId });
    if (ok) { showToast(t('nz.saved'), 'success'); BemorKartaPage.loadTab(8); }
  },

  async nzXabarYubor() {
    const matn = (document.getElementById('nz-xabar')?.value || '').trim();
    if (!matn) return;
    const savolId = BemorKartaPage._nzSavolId;
    if (savolId) {
      if (matn.length > BemorKartaPage.JAVOB_MAX) { showToast(t('nz.q.tooLong', { n: BemorKartaPage.JAVOB_MAX }), 'error', 6000); return; }
      const ok = await BemorKartaPage._nzAmal('savol_javob', { savol_id: savolId, matn }, 'nz-xabar-btn');
      if (ok) {
        BemorKartaPage._nzSavolId = null;
        showToast(t('nz.sent'), 'success', 6000);
        Components._loadSavolBadge(true);
        BemorKartaPage.loadTab(8);
      }
      return; // xato bo'lsa yozilgan matn o'chmaydi
    }
    const ok = await BemorKartaPage._nzAmal('xabar_yubor', { matn }, 'nz-xabar-btn');
    if (ok) { showToast(t('nz.sent'), 'success', 6000); BemorKartaPage.loadTab(8); }
  },

  async deletePatient() {
    if (BemorKartaPage._profile?.role !== 'super_admin' || BemorKartaPage._profile?.real_role === 'rahbar') {
      showToast(t('patientCard.deleteRestricted'), 'error');
      return;
    }
    if (!confirm(t('patientCard.deleteConfirm'))) return;
    try {
      const kt = BemorKartaPage._patient.kt_no;
      // Bemor va barcha bog'liq yozuvlarni o'chiradi (davolash, transfer, fayllar ham)
      await DB.deletePatientCascade(kt, BemorKartaPage._type, BemorKartaPage._patient.id);
      showToast(t('patientCard.deleted'), 'success');
      // Keshlarni tozalash — hisobot va bemorlar ro'yxati yangilansin
      if (window.HisobotPage) { HisobotPage._lastData = null; HisobotPage._lastListType = null; }
      BemorKartaPage._navList = [];
      BemorKartaPage._navIndex = -1;
      setTimeout(() => Router.go('bemorlar'), 1500);
    } catch(err) {
      showToast(t('patientCard.deleteError', { error: err.message }), 'error');
    }
  },

  navPrev() {
    const idx = BemorKartaPage._navIndex - 1;
    if (idx < 0) return;
    const p = BemorKartaPage._navList[idx];
    // Update router params silently, then render directly (no full page reload)
    Router._current = 'bemor-karta';
    Router._params = { kt_no: p.kt_no, type: p._type, id: p.id };
    BemorKartaPage.render({ kt_no: p.kt_no, type: p._type, id: p.id });
  },

  navNext() {
    const idx = BemorKartaPage._navIndex + 1;
    if (idx >= BemorKartaPage._navList.length) return;
    const p = BemorKartaPage._navList[idx];
    // Update router params silently, then render directly (no full page reload)
    Router._current = 'bemor-karta';
    Router._params = { kt_no: p.kt_no, type: p._type, id: p.id };
    BemorKartaPage.render({ kt_no: p.kt_no, type: p._type, id: p.id });
  },

  // Tahrirlash: tasvir tanlovi o'zgarganda vaqt / sabab maydonlarini ko'rsatish
  // Tahrirlash ro'yxatlarida bazadagi joriy qiymat saqlanadi: ro'yxatda yo'q (eski) qiymat yoki bo'sh
  // qiymat bo'lsa, brauzer jimgina birinchi variantni tanlab, saqlashda ma'lumotni o'zgartirib yubormasin.
  _joriyOpt(list, cur) {
    if (cur && list.includes(cur)) return '';
    return cur ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : `<option value="" selected>${t('common.notSelected')}</option>`;
  },

  onEditTasvir(v) {
    const done = v === 'MSKT' || v === 'MRT';
    const vq = document.getElementById('edit-tasvir-vaqt');
    const sb = document.getElementById('edit-tasvir-sabab');
    if (vq) vq.style.display = done ? 'flex' : 'none';
    if (sb) sb.style.display = done ? 'none' : 'block';
    // Tasvirsiz bo'lsa tur nomi yonida "(tasdiqlanmagan)"
    document.querySelectorAll('#edit-turi option[data-nom]').forEach(o => {
      o.textContent = o.dataset.nom + (done ? '' : ` (${t('imaging.unconfirmedSuffix')})`);
    });
  },

  async chiqarishSave() {
    const sana = document.getElementById('ch-sana')?.value;
    const vaqt = document.getElementById('ch-vaqt')?.value;
    const natija = document.querySelector('input[name="ch-natija"]:checked')?.value;
    const type = BemorKartaPage._type;

    // Insult uchun NIHSS va mRS
    const nihssChiqarish = document.getElementById('ch-nihss')?.value || null;
    const mrsDaraja = document.querySelector('input[name="ch-mrs"]:checked')?.value || null;

    // Infarkt uchun asoratlar
    const asoratlar = Array.from(document.querySelectorAll('input[name="ch-asorat"]:checked')).map(e => e.value);

    const boshqaShifoxona = BemorKartaPage.getChiqarishMuassasa();
    const reabilMarkaz   = document.getElementById('ch-reabil-markaz')?.value   || '';

    if (!sana) return showToast(t('discharge.dateRequired'), 'warning');
    if (!vaqt) return showToast(t('discharge.timeRequired'), 'warning');
    if (!natija) return showToast(t('discharge.selectOutcome'), 'warning');
    // Insult: vafotda mRS = 6, mRS 6 faqat vafotda
    if (type === 'insult' && mrsDaraja) {
      const vafotMrs = String(mrsDaraja).trim().startsWith('6');
      if (natija === 'Vafot etdi' && !vafotMrs) return showToast(t('validation.mrsDeath'), 'error', 7000);
      if (natija !== 'Vafot etdi' && vafotMrs) return showToast(t('validation.mrsNotDeath'), 'error', 7000);
    }
    if (type === 'infarkt' && asoratlar.length === 0) return showToast(t('discharge.selectComplications'), 'warning');
    if (type === 'insult' && !nihssChiqarish) return showToast(t('discharge.nihssRequired'), 'warning');
    if (type === 'insult' && !mrsDaraja) return showToast(t('discharge.mrsRequired'), 'warning');
    if (natija === "Boshqa shifoxonaga o'tkazildi" && !boshqaShifoxona.trim()) return showToast(t('discharge.otherHospital'), 'warning');
    const otkazSabab = document.getElementById('ch-otkaz-sabab')?.value || '';
    if (natija === "Boshqa shifoxonaga o'tkazildi" && !otkazSabab) return showToast(t('discharge.transferReasonRequired'), 'warning');
    if (natija === 'Reabilitatsiyaga yuborildi' && !reabilMarkaz.trim()) return showToast(t('discharge.rehabCentre'), 'warning');

    // Chiqish vaqti kelajakda bo'lmasligi kerak
    if (new Date(`${sana}T${vaqt || '00:00'}:00+05:00`) > new Date()) {
      return showToast(t('discharge.dateFuture'), 'error', 7000);
    }

    // Chiqish vaqti qabul vaqtidan oldin bo'lmasligi kerak
    const qabulVaqt = BemorKartaPage._patient?.qabul_vaqt;
    if (qabulVaqt) {
      const qabulDt = new Date(qabulVaqt);
      // Vaqt kiritilgan bo'lsa — aniq solishtir; kiritilmagan bo'lsa — faqat kun darajasida
      const chiqishDt = vaqt
        ? new Date(`${sana}T${vaqt}:00+05:00`)
        : new Date(`${sana}T00:00:00+05:00`);
      const qabulSana = new Date(qabulDt.getTime() + 5*3600000).toISOString().slice(0, 10);
      const chiqishSana = sana;
      // Faqat chiqish SANASI qabul SANASIDAN oldin bo'lsa xato
      if (chiqishSana < qabulSana) {
        const qabulStr = Utils.formatDateTime(qabulVaqt);
        return showToast(t('discharge.dateBefore', { date: sana, admission: qabulStr }), 'error', 7000);
      }
      // Bir xil sana bo'lsa va vaqt kiritilgan bo'lsa — vaqtni ham solishtir
      if (vaqt && chiqishSana === qabulSana && chiqishDt < qabulDt) {
        const qabulStr = Utils.formatDateTime(qabulVaqt);
        return showToast(t('discharge.timeBefore', { dateTime: `${sana} ${vaqt}`, admission: qabulStr }), 'error', 7000);
      }
    }

    if (!confirm(t('discharge.confirm'))) return;

    const btn = document.getElementById('btn-chiqarish');
    setLoading(btn, true);

    let status = 'chiqarildi';
    if (natija === 'Vafot etdi') status = 'vafot';
    else if (natija === "Boshqa shifoxonaga o'tkazildi") status = 'otkazildi';

    try {
      const kt_no = BemorKartaPage._patient.kt_no;
      const chiqish_sana = new Date(`${sana}T${vaqt || '00:00'}:00+05:00`).toISOString();

      const otkazilganMuassasa = natija === "Boshqa shifoxonaga o'tkazildi" ? boshqaShifoxona : null;

      // Chiqarish RPC orqali — shifokorda jadvalni tahrirlash ruxsati yo'q
      if (type === 'infarkt') {
        await DB.bemorChiqarish('infarkt', kt_no, status, otkazilganMuassasa, {
          chiqish_sana,
          chiqish_holat: natija,
          asoratlar: asoratlar,
          boshqa_shifoxona: boshqaShifoxona,
          reabil_markaz: reabilMarkaz,
          otkazish_sababi: status === 'otkazildi' ? otkazSabab : null,
          olim_sababi: natija === 'Vafot etdi' ? 'Vafot etdi' : null
        }, BemorKartaPage._patient.id);
      } else {
        await DB.bemorChiqarish('insult', kt_no, status, otkazilganMuassasa, {
          chiqish_sana,
          natija,
          nihss_chiqarish: nihssChiqarish,
          mrs_daraja: mrsDaraja,
          boshqa_shifoxona: boshqaShifoxona,
          reabil_markaz: reabilMarkaz,
          otkazish_sababi: status === 'otkazildi' ? otkazSabab : null
        }, BemorKartaPage._patient.id);
      }

      showToast(t('discharge.success'), 'success');
      setTimeout(() => Router.go('bemorlar'), 1500);
    } catch(err) {
      showToast(err.message, 'error');
      setLoading(btn, false);
    }
  },

  // ==================== HARAKAT TARIXI ====================
  async renderHarakat(el, p, type) {
    el.innerHTML = `<div class="flex justify-center py-12"><div class="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>`;
    try {
      const logs = await TransferLog.getByKtNo(p.kt_no, p.id);
      BemorKartaPage._transferLogs = logs;
      BemorKartaPage._buildHarakatUI(el, p, type, logs);
    } catch(e) {
      el.innerHTML = `<div class="text-red-500 p-6">Xato: ${e.message}</div>`;
    }
  },

  _buildHarakatUI(el, p, type, logs) {
    const fmtDate = dt => dt ? new Date(dt).toLocaleDateString('uz-UZ', { day:'2-digit', month:'2-digit', year:'numeric', timeZone:'Asia/Tashkent' }) : '—';
    const profile = BemorKartaPage._profile;
    const canEdit = profile?.real_role !== 'rahbar' && (profile?.role === 'admin' || profile?.role === 'super_admin');

    // Birinchi nuqta — qabul qilingan muassasa
    const firstEntry = {
      id: '__first__',
      muassasa_dan: '—',
      muassasa_ga: p.muassasa || '—',
      viloyat_ga: p.viloyat || '',
      sana: p.qabul_vaqt ? new Date(new Date(p.qabul_vaqt).getTime()+5*3600000).toISOString().slice(0,10) : null,
      sabab: 'Dastlabki qabul',
      _first: true
    };
    const allLogs = [firstEntry, ...logs];

    const timelineHtml = allLogs.map((log, idx) => {
      const isFirst = log._first;
      const isLast = idx === allLogs.length - 1;
      return `
        <div style="display:flex;gap:16px;position:relative">
          <!-- Chiziq -->
          <div style="display:flex;flex-direction:column;align-items:center;width:36px;flex-shrink:0">
            <div style="width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;
              background:${isFirst ? '#dbeafe' : '#f0fdf4'};border:2px solid ${isFirst ? '#3b82f6' : '#16a34a'}">
              ${isFirst ? '🏥' : '🚑'}
            </div>
            ${!isLast ? `<div style="width:2px;flex:1;min-height:24px;background:var(--border);margin:4px 0"></div>` : ''}
          </div>
          <!-- Karta -->
          <div style="flex:1;background:white;border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin-bottom:${isLast?'0':'8px'}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <div>
                <div style="font-size:12px;font-weight:700;color:var(--text-gray);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px">
                  ${isFirst ? 'Dastlabki qabul' : `${idx}-o'tkazish`}
                  ${log.sabab && !isFirst ? `· <span style="color:#059669">${esc(log.sabab)}</span>` : ''}
                </div>
                <div style="font-size:15px;font-weight:700;color:var(--slate-800)">${esc(I18n.facilityName(log.muassasa_ga))}</div>
                ${log.viloyat_ga ? `<div style="font-size:12px;color:var(--text-gray);margin-top:2px">${esc(log.viloyat_ga)}</div>` : ''}
              </div>
              <div style="text-align:right;flex-shrink:0">
                <div style="font-size:12px;font-weight:600;color:var(--text-body)">${fmtDate(log.sana)}</div>
                ${!isFirst && canEdit ? `<button onclick="BemorKartaPage._deleteTransfer('${log.id}')" style="margin-top:6px;font-size:12px;color:#ef4444;background:none;border:none;cursor:pointer;padding:0">O'chirish</button>` : ''}
              </div>
            </div>
            ${log.izoh ? `<div style="margin-top:8px;font-size:12px;color:var(--slate-600);background:var(--bg-main);border-radius:8px;padding:6px 10px">${esc(log.izoh)}</div>` : ''}
          </div>
        </div>`;
    }).join('');

    // Yangi o'tkazish formasi
    const viloyatOpts = Object.keys(APP_CONFIG.MUASSASALAR).map(v =>
      `<option value="${v}">${v}</option>`).join('');

    el.innerHTML = `
      <div class="space-y-2">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
          <div>
            <h3 style="font-size:16px;font-weight:800;color:var(--slate-800);margin:0">Bemor harakati tarixi</h3>
            <p style="font-size:12px;color:var(--text-gray);margin:4px 0 0">${allLogs.length} ta nuqta</p>
          </div>
          ${canEdit ? `<button onclick="BemorKartaPage._showAddTransferForm()" style="background:var(--primary);color:white;border:none;border-radius:10px;padding:8px 16px;font-size:13px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px">
            + O'tkazish qo'shish
          </button>` : ''}
        </div>

        <!-- O'tkazish formasi (yashirin) -->
        <div id="transfer-form" style="display:none;background:#f0f9ff;border:1px solid #bae6fd;border-radius:14px;padding:16px;margin-bottom:16px">
          <p style="font-size:13px;font-weight:700;color:#0369a1;margin:0 0 12px">Yangi o'tkazish yozuvi</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div>
              <label style="font-size:12px;font-weight:700;color:var(--text-gray);display:block;margin-bottom:4px">VILOYAT</label>
              <select id="tr-viloyat" onchange="BemorKartaPage._onTrViloyat(this.value)" class="form-select" style="font-size:13px;padding:7px 10px">
                <option value="">${t('select.placeholder')}</option>
                ${viloyatOpts}
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:700;color:var(--text-gray);display:block;margin-bottom:4px">MUASSASA</label>
              <select id="tr-muassasa" class="form-select" style="font-size:13px;padding:7px 10px">
                <option value="">${t('select.regionFirst')}</option>
              </select>
            </div>
            <div>
              <label style="font-size:12px;font-weight:700;color:var(--text-gray);display:block;margin-bottom:4px">SANA</label>
              <input id="tr-sana" type="date" class="form-input" style="font-size:13px;padding:7px 10px" value="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}">
            </div>
            <div>
              <label style="font-size:12px;font-weight:700;color:var(--text-gray);display:block;margin-bottom:4px">SABAB</label>
              <select id="tr-sabab" class="form-select" style="font-size:13px;padding:7px 10px">
                <option value="Angiografiya uchun">${t('transfer.angiography')}</option>
                <option value="Endovaskulyar muolaja">${t('transfer.endovascular')}</option>
                <option value="Reabilitatsiya">${t('transfer.rehabilitation')}</option>
                <option value="Ixtisoslashgan davolash">${t('transfer.specialised')}</option>
                <option value="Yaxshilanmadi">${t('transfer.notImproved')}</option>
                <option value="Boshqa sabab">${t('transfer.otherReason')}</option>
              </select>
            </div>
            <div style="grid-column:1/-1">
              <label style="font-size:12px;font-weight:700;color:var(--text-gray);display:block;margin-bottom:4px">IZOH (ixtiyoriy)</label>
              <input id="tr-izoh" type="text" class="form-input" placeholder="${t('transfer.notesPlaceholder')}" style="font-size:13px;padding:7px 10px">
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button onclick="BemorKartaPage._saveTransfer()" style="background:var(--primary);color:white;border:none;border-radius:8px;padding:8px 20px;font-size:13px;font-weight:700;cursor:pointer">Saqlash</button>
            <button onclick="document.getElementById('transfer-form').style.display='none'" style="background:var(--border-light);color:var(--text-gray);border:none;border-radius:8px;padding:8px 16px;font-size:13px;cursor:pointer">Bekor</button>
          </div>
        </div>

        <!-- Timeline -->
        <div>${timelineHtml}</div>
      </div>`;
    initIcons();
  },

  _showAddTransferForm() {
    const form = document.getElementById('transfer-form');
    if (form) { form.style.display = form.style.display === 'none' ? '' : 'none'; }
  },

  _onTrViloyat(v) {
    const sel = document.getElementById('tr-muassasa');
    if (!sel) return;
    const muassasalar = APP_CONFIG.MUASSASALAR[v] || [];
    sel.innerHTML = muassasalar.map(m => `<option value="${m}">${I18n.facilityName(m)}</option>`).join('');
  },

  async _saveTransfer() {
    const viloyat = document.getElementById('tr-viloyat')?.value;
    const muassasa = document.getElementById('tr-muassasa')?.value;
    const sana = document.getElementById('tr-sana')?.value;
    const sabab = document.getElementById('tr-sabab')?.value;
    const izoh = document.getElementById('tr-izoh')?.value?.trim();
    if (!muassasa || !sana) { showToast(t('transfer.institutionDateRequired'), 'warning'); return; }

    const p = BemorKartaPage._patient;
    const type = BemorKartaPage._type;
    const logs = BemorKartaPage._transferLogs || [];
    const prev = logs.length > 0 ? logs[logs.length-1].muassasa_ga : p.muassasa;

    try {
      await TransferLog.add({
        kt_no: p.kt_no,
        qabul_id: p.id || null,
        bemor_turi: type,
        muassasa_dan: prev || '',
        viloyat_dan: p.viloyat || '',
        muassasa_ga: muassasa,
        viloyat_ga: viloyat,
        sana,
        sabab,
        izoh: izoh || null
      });
      showToast(t('transfer.saved'), 'success');
      BemorKartaPage.renderHarakat(document.getElementById('tab-content'), p, type);
    } catch(e) {
      showToast(t('common.errorPrefix', { error: e.message }), 'error');
    }
  },

  async _deleteTransfer(id) {
    if (!confirm(t('common.deleteRecordConfirm'))) return;
    try {
      await TransferLog.remove(id);
      showToast(t('validation.deleted'), 'success');
      const p = BemorKartaPage._patient;
      const type = BemorKartaPage._type;
      BemorKartaPage.renderHarakat(document.getElementById('tab-content'), p, type);
    } catch(e) {
      showToast(t('common.errorPrefix', { error: e.message }), 'error');
    }
  }
};
