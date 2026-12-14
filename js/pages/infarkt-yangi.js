// ==================== INFARKT YANGI BEMOR SAHIFASI ====================
const InfarktYangiPage = {
  _step: 0,
  _data: {},
  STEPS: ['Muassasa', 'Bemor', 'Klinik', 'Muolaja'],

  async render({ preserveDraft = false } = {}) {
    const user = await Auth.getUser();
    const profile = await Profile.getCurrent();
    if (profile?.real_role === 'rahbar') {
      showToast(t('access.readOnlyRole'), 'warning');
      Router.go('dashboard');
      return;
    }
    InfarktYangiPage._profile = profile;
    InfarktYangiPage._saving = false;
    if (!preserveDraft) InfarktYangiPage._step = 0;
    // Viloyat va muassasa profildan avtomatik to'ladi. Admin/super_admin
    // bo'lsa bo'sh qoladi — ular istalgan joyni tanlashi mumkin.
    const oziniki = profile?.role !== 'admin' && profile?.role !== 'super_admin';
    if (!preserveDraft) InfarktYangiPage._data = {
      kt_no: Utils.generateKtNo(profile?.muassasa || ''),
      qabul_vaqt: Utils.formatDateInput(new Date()),
      viloyat:  oziniki ? (profile?.viloyat  || '') : '',
      muassasa: oziniki ? (profile?.muassasa || '') : '',
      fuqarolik: "O'zbekiston"
    };

    // "Qabul kutilmoqda" dan kelgan bo'lsa — shaxsiy ma'lumotlarni to'ldiramiz.
    // Tashxis, ballar va tekshiruvlar KO'CHIRILMAYDI (bu yerda qayta baholanadi).
    const manba = preserveDraft ? InfarktYangiPage._manba : await InfarktYangiPage._qabulManbasi();

    document.getElementById('app').innerHTML = Components.renderLayout(
      'infarkt-yangi', t('wizard.newInfarctPatient'),
      manba ? t('wizard.incomingFromFacility', {facility: I18n.facilityName(manba.muassasa)}) : 'Bemor qabul qilish formasi',
      `<div id="infarkt-form-wrap"></div>`, user
    );
    Components.startClock();
    InfarktYangiPage.renderStep();
  },

  // Router parametrlaridan yuboruvchi bemorni o'qiб _data ni to'ldiradi
  async _qabulManbasi() {
    const p = Router._params || {};
    InfarktYangiPage._manba = null;
    if (!p.qabul_kt || p.qabul_turi !== 'infarkt') return null;
    const src = await DB.yuborilganBemor(p.qabul_kt, 'infarkt', p.qabul_id).catch(() => null);
    if (!src) return null;
    const d = InfarktYangiPage._data;
    // Faqat shaxsiy ma'lumotlar
    ['fio','tugilgan_sana','tugilgan_yil','jins','vazn','boy','fuqarolik',
     'yashash_viloyat','yashash_tuman','chet_el_davlati'].forEach(k => {
      if (src[k] !== null && src[k] !== undefined && src[k] !== '') d[k] = src[k];
    });
    d.murojaat_yoli     = 'Boshqa muassasadan';
    d.yuborgan_muassasa = src.muassasa || '';
    if (p.kelish_vaqt) d.qabul_vaqt = p.kelish_vaqt;
    InfarktYangiPage._manba = src;
    return src;
  },

  renderStep() {
    const step = InfarktYangiPage._step;
    const wrap = document.getElementById('infarkt-form-wrap');
    const sectionIcons = ['building-2', 'user', 'activity', 'pill'];
    const sectionTitles = [
      t('wizard.institutionDetails'),
      t('wizard.patientDetails'),
      t('wizard.clinicalDetails'),
      t('wizard.infarctTreatment')
    ];
    const stepLabels = ['institution', 'patient', 'clinical', 'treatment'].map(key => t(`wizard.${key}`));

    wrap.innerHTML = `
      <div class="max-w-4xl mx-auto animate-fadein pb-20">
        <div class="mb-4 sm:mb-10">
          ${Components.renderSteps(stepLabels, step)}
        </div>

        <div class="bg-white rounded-2xl sm:rounded-[32px] shadow-xl sm:shadow-2xl border border-slate-100 overflow-hidden">
          <div class="p-4 sm:p-8 border-b border-slate-50 bg-slate-50/30 flex items-center justify-between">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 sm:w-14 sm:h-14 bg-red-50 text-red-600 rounded-xl sm:rounded-2xl flex items-center justify-center shadow-sm shrink-0">
                ${icon(sectionIcons[step], 24)}
              </div>
              <div>
                <p class="text-xs font-black text-red-600 uppercase tracking-widest mb-0.5">${t('wizard.section', { current: step + 1, total: 4 })}</p>
                <h3 class="text-base sm:text-xl font-black text-slate-800 tracking-tight">${sectionTitles[step]}</h3>
              </div>
            </div>
            <div class="hidden sm:block text-right">
              <div class="text-xs font-bold text-slate-400 uppercase mb-1">${t('wizard.completion')}</div>
              <div class="w-32 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div class="h-full bg-red-500" style="width: ${(step+1)/4*100}%"></div>
              </div>
            </div>
          </div>

          <div class="p-4 sm:p-8" id="step-body">
            ${InfarktYangiPage['renderStep' + step]()}
          </div>

          <div class="p-4 sm:p-8 border-t border-slate-50 bg-slate-50/50 flex justify-between items-center gap-2">
            <button class="flex items-center gap-1 px-3 py-2 sm:px-6 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-slate-500 hover:bg-slate-100 transition-all shrink-0" onclick="InfarktYangiPage.prevStep()" ${step===0?'disabled style="opacity:0"':''}>
              ${icon('arrow-left', 16)} <span class="hidden sm:inline">Orqaga</span>
            </button>
            <div class="flex gap-2 sm:gap-4">
              <button class="px-3 py-2 sm:px-6 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all hidden sm:block" onclick="Router.go('dashboard')">Bekor qilish</button>
              ${step < InfarktYangiPage.STEPS.length-1
                ? `<button class="flex items-center gap-1 px-4 py-2 sm:px-8 sm:py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95" onclick="InfarktYangiPage.nextStep()">Keyingi ${icon('arrow-right', 16)}</button>`
                : (() => {
                    const isOtk = (InfarktYangiPage._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi");
                    return `<button class="flex items-center gap-1 px-4 py-2 sm:px-8 sm:py-3 ${isOtk ? 'bg-orange-500 hover:bg-orange-600' : 'bg-green-600 hover:bg-green-700'} text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95" id="save-btn" onclick="InfarktYangiPage.save()">${icon(isOtk ? 'log-out' : 'save', 16)} ${isOtk ? 'Chiqarish' : 'Saqlash'}</button>`;
                  })()
              }
            </div>
          </div>
        </div>
      </div>
    `;
    initIcons();
    InfarktYangiPage._cdssTinglovchi();
    InfarktYangiPage.cdssYangilash();
  },

  field(id, label, inputHtml, required = false, hint = '') {
    return `
      <div class="form-group">
        <label class="form-label ${required ? 'required' : ''}" for="${id}">${label}</label>
        ${inputHtml}
        ${hint ? `<div class="text-xs text-gray-400 mt-1">${hint}</div>` : ''}
        <div class="form-error-msg hidden" id="err-${id}"></div>
      </div>
    `;
  },

  selectOptions(arr, selected) {
    return `<option value="">${t('select.placeholder')}</option>` + arr.map(a => `<option value="${a}" ${selected===a?'selected':''}>${I18n.translateText(a)}</option>`).join('');
  },

  checkboxGroup(name, arr, selectedArr = []) {
    return `
      <div id="${name}-group" class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
        ${arr.map(item => {
          const isSel = selectedArr.includes(item);
          return `
            <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all ${isSel ? 'border-red-500 bg-red-50 text-red-700 font-medium shadow-sm' : 'border-gray-200 hover:border-red-300 hover:bg-gray-50 text-gray-600'}">
              <input type="checkbox" name="${name}" value="${item}" class="hidden" ${isSel?'checked':''} onchange="InfarktYangiPage.toggleCheckbox(this)">
              <div class="w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${isSel ? 'bg-red-500 border-red-500 text-white' : 'border-gray-300 bg-white'}">
                ${isSel ? icon('check', 14) : ''}
              </div>
              <span class="text-sm">${I18n.translateText(item)}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
  },

  radioGroup(name, arr, selected) {
    return `
      <div id="${name}-group" class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
        ${arr.map(item => {
          const isSel = selected === item;
          return `
            <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all ${isSel ? 'border-red-500 bg-red-50 text-red-700 font-medium shadow-sm' : 'border-gray-200 hover:border-red-300 hover:bg-gray-50 text-gray-600'}">
              <input type="radio" name="${name}" value="${item}" class="hidden" ${isSel?'checked':''} onchange="InfarktYangiPage.onRadioChange(this)">
              <div class="w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors ${isSel ? 'bg-red-500 border-red-500 text-white' : 'border-gray-300 bg-white'}">
                ${isSel ? '<div class="w-2 h-2 bg-white rounded-full"></div>' : ''}
              </div>
              <span class="text-sm">${I18n.translateText(item)}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
  },

  onRadioChange(el) {
    const name = el.name;
    document.querySelectorAll(`input[name="${name}"]`).forEach(input => {
      const parent = input.closest('label');
      const box = parent.querySelector('div');
      parent.className = `flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all border-gray-200 hover:border-red-300 hover:bg-gray-50 text-gray-600`;
      box.className = `w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors border-gray-300 bg-white`;
      box.innerHTML = '';
    });
    const parent = el.closest('label');
    const box = parent.querySelector('div');
    parent.className = `flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all border-red-500 bg-red-50 text-red-700 font-medium shadow-sm`;
    box.className = `w-5 h-5 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors bg-red-500 border-red-500 text-white`;
    box.innerHTML = '<div class="w-2 h-2 bg-white rounded-full"></div>';
    this.saveCurrentStep();
  },

  getAllMuassasalar() {
    return Object.values(APP_CONFIG.MUASSASALAR).flat().sort();
  },

  // Kasallik tarixi raqami shu muassasada shu yilda band bo'lsa, saqlashdan oldin
  // ogohlantiradi va mavjud yozuvni ochish imkonini beradi.
  async checkKt() {
    const warn = document.getElementById('kt-dup-warn');
    const el = document.getElementById('kt_no');
    if (!warn || !el) return;
    const raqam = el.value.trim();
    if (el.value !== raqam) el.value = raqam;
    const d = InfarktYangiPage._data;
    const muassasa = document.getElementById('muassasa')?.value || d.muassasa;
    const sana = document.getElementById('qabul_sana')?.value || d.qabul_vaqt;
    if (!raqam || !muassasa || muassasa === 'Boshqa') { warn.innerHTML = ''; return; }
    const band = await DB.ktBandmi('infarkt', raqam, muassasa, sana);
    if (el.value.trim() !== raqam) return;   // tekshiruv davomida raqam o'zgardi
    if (!band) { warn.innerHTML = ''; return; }
    warn.innerHTML = `
      <div class="mt-2 p-3 bg-red-50 border border-red-300 rounded-xl text-sm text-red-800">
        ${esc(t('registry.ktTaken', { kt: raqam, year: DB._qabulYili(sana) || '' }))}
        <button type="button" class="underline font-semibold ml-1" data-id="${esc(band.id)}" data-kt="${esc(band.kt_no)}"
          onclick="Router.go('bemor-karta', { kt_no: this.dataset.kt, type: 'infarkt', id: this.dataset.id })">${esc(t('registry.openExisting'))}</button>
      </div>`;
  },

  _dupTimer: null,
  async checkDuplicate(fio) {
    clearTimeout(this._dupTimer);
    const warn = document.getElementById('fio-dup-warn');
    if (!warn) return;
    const q = Utils.normalizeFio((fio || '').trim());
    if (q.length < 3) { warn.innerHTML = ''; return; }
    this._dupTimer = setTimeout(async () => {
      try {
        const sb = getSupabase();
        const [{ data: inf }, { data: ins }] = await Promise.all([
          sb.from('infarkt_qabul').select('kt_no,fio,qabul_vaqt').ilike('fio', `%${q}%`).limit(5),
          sb.from('insult_qabul').select('kt_no,fio,qabul_vaqt').ilike('fio', `%${q}%`).limit(5)
        ]);
        const found = [
          ...(inf || []).map(p => ({ ...p, _t: 'Infarkt' })),
          ...(ins || []).map(p => ({ ...p, _t: 'Insult' }))
        ];
        if (found.length === 0) { warn.innerHTML = ''; return; }
        const rows = found.map(p => {
          const d = p.qabul_vaqt ? new Date(p.qabul_vaqt).toLocaleDateString('uz-UZ', { day:'2-digit', month:'2-digit', year:'numeric', timeZone:'Asia/Tashkent' }) : '—';
          return `<div class="flex items-center gap-2 text-xs py-1 border-b border-amber-100 last:border-0">
            <span class="font-bold text-amber-900">${esc(p.fio)}</span>
            <span class="text-amber-600">·</span>
            <span class="px-1.5 py-0.5 rounded text-xs font-bold ${p._t==='Infarkt'?'bg-red-100 text-red-700':'bg-purple-100 text-purple-700'}">${esc(p._t)}</span>
            <span class="text-amber-600">·</span>
            <span class="text-amber-700">${esc(d)} sanasida yotgan</span>
            <span class="text-amber-400">·</span>
            <span class="font-mono text-amber-500 text-xs">${esc(p.kt_no)}</span>
          </div>`;
        }).join('');
        warn.innerHTML = `
          <div class="mt-2 p-3 bg-amber-50 border border-amber-300 rounded-xl">
            <div class="flex items-center gap-2 font-bold text-amber-800 text-sm mb-2">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
              Bu bemor avval ham ro'yxatda bor!
            </div>
            ${rows}
          </div>`;
      } catch(e) { /* silent */ }
    }, 700);
  },

  toggleCheckbox(el) {
    const parent = el.closest('label');
    const isSel = el.checked;
    parent.className = `flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all ${isSel ? 'border-red-500 bg-red-50 text-red-700 font-medium shadow-sm' : 'border-gray-200 hover:border-red-300 hover:bg-gray-50 text-gray-600'}`;
    const box = parent.querySelector('div');
    box.className = `w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${isSel ? 'bg-red-500 border-red-500 text-white' : 'border-gray-300 bg-white'}`;
    box.innerHTML = isSel ? icon('check', 14) : '';
  },

  // ============ 1-BO'LIM: Muassasa ============
  // Muassasa profilda belgilangan bo'lsa — o'zgartirib bo'lmaydi (viloyat kabi).
  // Admin va super_admin uchun ochiq qoladi.
  _muassasaQulf() {
    const p = InfarktYangiPage._profile;
    if (p?.role === 'admin' || p?.role === 'super_admin') return false;
    return !!(p?.muassasa || '').trim();
  },

  renderStep0() {
    const d = InfarktYangiPage._data;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        ${this.field('viloyat','Viloyat / Shahar',`<select id="viloyat" class="form-select" onchange="InfarktYangiPage.onViloyatChange(this.value)" ${InfarktYangiPage._profile?.role !== 'admin' && InfarktYangiPage._profile?.role !== 'super_admin' ? 'disabled' : ''}><option value="">${t('select.placeholder')}</option>
          ${APP_CONFIG.VILOYATLAR.map((v,i)=>`<option value="${v}" ${d.viloyat===v?'selected':''}>${I18n.t('region.'+i)}</option>`).join('')}</select>`,true)}
        ${this.field('muassasa','Muassasa',`<select id="muassasa" class="form-select" onchange="InfarktYangiPage.onMuassasaChange(this.value)" ${this._muassasaQulf() ? 'disabled' : ''}><option value="">${t('select.placeholder')}</option>${(APP_CONFIG.MUASSASALAR[d.viloyat]||[]).map(m=>`<option value="${m}" ${d.muassasa===m?'selected':''}>${I18n.facilityName(m)}</option>`).join('')}<option value="Boshqa" ${d.muassasa==='Boshqa'?'selected':''}>${t('select.other')}</option></select>`,true,
          this._muassasaQulf() ? 'Profilingizdagi ish joyi' : '')}
        <div class="col-span-1 sm:col-span-2" id="boshqa-muassasa-div" style="display:${d.muassasa==='Boshqa'?'block':'none'}">
          ${this.field('boshqa_muassasa','Boshqa muassasa nomi',`<input id="boshqa_muassasa" class="form-input" value="${d.boshqa_muassasa||''}" placeholder="${t('institution.enterName')}"/>`,true)}
        </div>
        ${this.field('kt_no','Kasallik tarixi №',`<input id="kt_no" class="form-input font-mono bg-gray-50" value="${esc(d.kt_no||'')}" onblur="InfarktYangiPage.checkKt()"/><div id="kt-dup-warn" role="alert"></div>`,true,'Avtomatik yaratiladi')}
        ${this.field('qabul_vaqt','Bemor qabul qilingan sana va vaqt',`<div class="flex gap-2">
            <input id="qabul_sana" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.qabul_vaqt?.slice(0,10)||''}" onchange="InfarktYangiPage.onQabulVaqtChange()"/>
            <input id="qabul_soat" type="time" class="form-input" value="${d.qabul_vaqt?.slice(11,16)||''}" onchange="InfarktYangiPage.onQabulVaqtChange()"/>
          </div>`,true)}
        <div class="col-span-1 sm:col-span-2">
          ${this.field('murojaat_yoli','Murojaat yo\'li',`<select id="murojaat_yoli" class="form-select" onchange="InfarktYangiPage.onMurojaatChange(this.value)">
            ${this.selectOptions(APP_CONFIG.MUROJAAT_YOLLARI, d.murojaat_yoli||'')}</select>`,true)}
        </div>
        <div class="col-span-1 sm:col-span-2" id="yuborgan-div" style="display:${d.murojaat_yoli==='Boshqa muassasadan'?'block':'none'}">
          ${this.field('yuborgan_muassasa','Yuborgan muassasa nomi',`<input id="yuborgan_muassasa" class="form-input" value="${d.yuborgan_muassasa||''}" placeholder="${t('institution.enterName')}"/>`)}
        </div>
        <div id="tez-yordam-div" style="display:${d.murojaat_yoli==='Tez tibbiy yordam bilan'?'block':'none'}">
          ${this.field('tez_yordam_kelgan_vaqt','Tez yordam yetib keldi (vaqt)',`
            <div class="flex gap-2">
              <input id="tez_yordam_kelgan_sana" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.tez_yordam_kelgan_vaqt?Utils.formatDateInput(d.tez_yordam_kelgan_vaqt).slice(0,10):''}" onchange="InfarktYangiPage.onTezYordamChange()"/>
              <input id="tez_yordam_kelgan_soat" type="time" class="form-input" value="${d.tez_yordam_kelgan_vaqt?Utils.formatDateInput(d.tez_yordam_kelgan_vaqt).slice(11,16):''}" onchange="InfarktYangiPage.onTezYordamChange()"/>
              <input id="tez_yordam_kelgan_vaqt" type="hidden" value="${d.tez_yordam_kelgan_vaqt||''}"/>
            </div>`,true)}
        </div>
      </div>
    `;
  },

  onTezYordamChange() {
    const sana = document.getElementById('tez_yordam_kelgan_sana')?.value || '';
    const soat = document.getElementById('tez_yordam_kelgan_soat')?.value || '';
    // Sana VA soat ikkalasi ham kiritilishi shart — aks holda qiymat bo'sh qoladi
    const combined = sana && soat ? `${sana}T${soat}` : '';
    const hidden = document.getElementById('tez_yordam_kelgan_vaqt');
    if (hidden) hidden.value = combined;
    InfarktYangiPage._data.tez_yordam_kelgan_vaqt = combined;
  },

  onMurojaatChange(val) {
    InfarktYangiPage._data.murojaat_yoli = val;
    const yuborgan = document.getElementById('yuborgan-div');
    if (yuborgan) yuborgan.style.display = val === 'Boshqa muassasadan' ? 'block' : 'none';
    const tezYordam = document.getElementById('tez-yordam-div');
    if (tezYordam) tezYordam.style.display = val === 'Tez tibbiy yordam bilan' ? 'block' : 'none';
  },

  onMuassasaChange(val) {
    InfarktYangiPage._data.muassasa = val;
    const div = document.getElementById('boshqa-muassasa-div');
    if (div) div.style.display = val === 'Boshqa' ? 'block' : 'none';
    if (val && val !== 'Boshqa' && InfarktYangiPage._data.kt_no) {
      const newKt = Utils.generateKtNo(val);
      InfarktYangiPage._data.kt_no = newKt;
      const ktEl = document.getElementById('kt_no');
      if (ktEl) ktEl.value = newKt;
    }
  },

  onInfarktTuriChange(val) {
    InfarktYangiPage._data.infarkt_turi = val;
    const graceDiv = document.getElementById('grace-bali-div');
    if (graceDiv) graceDiv.style.display = (val === "O'KS ST elevatsiyasiz (NSTEMI)") ? 'block' : 'none';
  },

  onViloyatChange(val) {
    InfarktYangiPage._data.viloyat = val;
    InfarktYangiPage._data.muassasa = '';
    const sel = document.getElementById('muassasa');
    if (!sel) return;
    const list = APP_CONFIG.MUASSASALAR[val] || [];
    sel.innerHTML = `<option value="">${t('select.placeholder')}</option>` +
      list.map(m => `<option value="${m}">${I18n.facilityName(m)}</option>`).join('') +
      `<option value="Boshqa">${t('select.other')}</option>`;
    InfarktYangiPage.onMuassasaChange('');
  },

  // ============ 2-BO'LIM: Bemor ============
  renderStep1() {
    const d = InfarktYangiPage._data;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        <div class="col-span-1 sm:col-span-2">
          ${this.field('fio','Bemor F.I.O',`<input id="fio" class="form-input" value="${d.fio||''}" placeholder="${t('placeholder.fullName')}" oninput="InfarktYangiPage.checkDuplicate(this.value)"/>`,true)}
          <div id="fio-dup-warn"></div>
        </div>
        ${this.field('tugilgan_sana','Tug\'ilgan sanasi',`<input id="tugilgan_sana" type="date" class="form-input" value="${d.tugilgan_sana||''}"/>`,true)}
        <div class="col-span-1 sm:col-span-2">
          ${this.field('jins','Jinsi',`
            <div class="flex gap-4 mt-1">
              <label class="flex-1 flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-colors ${d.jins==='Erkak'?'border-blue-500 bg-blue-50 text-blue-700':'border-gray-200 hover:bg-gray-50'}">
                <input type="radio" name="jins" value="Erkak" class="w-4 h-4 text-blue-600" ${d.jins==='Erkak'?'checked':''} onchange="InfarktYangiPage.saveCurrentStep()">
                <span class="font-medium">Erkak</span>
              </label>
              <label class="flex-1 flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-colors ${d.jins==='Ayol'?'border-pink-500 bg-pink-50 text-pink-700':'border-gray-200 hover:bg-gray-50'}">
                <input type="radio" name="jins" value="Ayol" class="w-4 h-4 text-pink-600" ${d.jins==='Ayol'?'checked':''} onchange="InfarktYangiPage.saveCurrentStep()">
                <span class="font-medium">Ayol</span>
              </label>
            </div>
          `,true)}
        </div>
        ${this.field('vazn','Tana vazni (kg)',`<input id="vazn" type="number" min="2" max="350" step="0.1" class="form-input" placeholder="${t('placeholder.weightExample')}" value="${d.vazn||''}" oninput="this.value=this.value.replace(/[^0-9.]/g,'')"/>`,true,'Kilogrammda')}
        ${this.field('boy','Bo\'y uzunligi (sm)',`<input id="boy" type="number" min="100" max="230" class="form-input" placeholder="${t('placeholder.heightExample')}" value="${d.boy||''}"/>`,true,"Santimetrda, butun son (masalan 172) — metrda EMAS")}

        <!-- Doimiy yashash manzili -->
        <div class="col-span-1 sm:col-span-2 mt-2 pt-4 border-t border-dashed border-gray-200">
          ${this.field('fuqarolik','Fuqaroligi',`
            <div class="flex gap-3">
              <button type="button" onclick="InfarktYangiPage.onFuqarolikChange('O\\'zbekiston')"
                class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${(d.fuqarolik||'O\'zbekiston')==='O\'zbekiston' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'}">
                🇺🇿 ${t('wizard.uzCitizen')}
              </button>
              <button type="button" onclick="InfarktYangiPage.onFuqarolikChange('Chet el')"
                class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${d.fuqarolik==='Chet el' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200 hover:border-amber-400'}">
                🌍 ${t('wizard.foreignCitizen')}
              </button>
            </div>`,true)}
        </div>

        <!-- O'zbekiston: viloyat + tuman -->
        <div id="yashash-uz-div" class="col-span-1 sm:col-span-2 ${d.fuqarolik==='Chet el' ? 'hidden' : ''}">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            ${this.field('yashash_viloyat','Yashash viloyati',`<select id="yashash_viloyat" class="form-select" onchange="InfarktYangiPage.onYashashViloyatChange(this.value)">
              <option value="">${t('select.placeholder')}</option>
              ${APP_CONFIG.VILOYATLAR.map((v,i)=>`<option value="${v}" ${d.yashash_viloyat===v?'selected':''}>${I18n.t('region.'+i)}</option>`).join('')}
            </select>`,true)}
            ${this.field('yashash_tuman','Tuman / shahar',`<select id="yashash_tuman" class="form-select">
              <option value="">${d.yashash_viloyat ? 'Tanlang...' : 'Avval viloyatni tanlang'}</option>
              ${(APP_CONFIG.TUMANLAR[d.yashash_viloyat]||[]).map(t=>`<option value="${t}" ${d.yashash_tuman===t?'selected':''}>${t}</option>`).join('')}
            </select>`,true)}
          </div>
        </div>

        <!-- Chet el: davlat -->
        <div id="yashash-chet-div" class="col-span-1 sm:col-span-2 ${d.fuqarolik==='Chet el' ? '' : 'hidden'}">
          ${this.field('chet_el_davlati','Qaysi davlat fuqarosi',`<input id="chet_el_davlati" class="form-input" value="${d.chet_el_davlati||''}" placeholder="${t('placeholder.countryExample')}"/>`,true)}
        </div>
      </div>
    `;
  },

  // Bemorning qabul vaqtini Date obyekt sifatida olish (taqqoslash uchun)
  _qabulDate() {
    const v = InfarktYangiPage._data.qabul_vaqt;
    if (!v) return null;
    const iso = (v.includes('T') && !v.endsWith('Z') && !v.includes('+')) ? v + ':00+05:00' : v;
    const d = new Date(iso);
    return isNaN(d) ? null : d;
  },

  // Muolaja/tekshiruv vaqti o'zgarganda darhol tekshirish
  // Kelajakda yoki qabul vaqtidan oldin bo'lsa — katak qizaradi
  onVaqtChange(sanaId, soatId, label) {
    const sanaEl = document.getElementById(sanaId);
    const soatEl = document.getElementById(soatId);
    if (!sanaEl?.value || !soatEl?.value) return;
    const dt = new Date(`${sanaEl.value}T${soatEl.value}:00+05:00`);
    const qv = InfarktYangiPage._qabulDate();
    let err = '';
    if (dt > new Date()) err = `${label} kelajakda bo'lishi mumkin emas!`;
    else if (qv && dt < qv) err = t('wizard.timeBeforeAdmission', {label: I18n.translateText(label)});
    [sanaEl, soatEl].forEach(el => el.classList.toggle('border-red-500', !!err));
    if (err) showToast('⚠️ ' + err, 'error', 4000);
  },

  // Qabul vaqti o'zgarganda darhol tekshirish — kelajak bo'lsa ogohlantiramiz
  onQabulVaqtChange() {
    const sanaEl = document.getElementById('qabul_sana');
    const soatEl = document.getElementById('qabul_soat');
    if (!sanaEl?.value || !soatEl?.value) return;
    const qv = new Date(`${sanaEl.value}T${soatEl.value}:00+05:00`);
    const kelajak = qv > new Date();
    [sanaEl, soatEl].forEach(el => el.classList.toggle('border-red-500', kelajak));
    if (kelajak) showToast(t('validation.admissionFuture'), 'error', 4000);
  },

  onFuqarolikChange(val) {
    // Joriy bosqich ma'lumotlarini yo'qotmaslik uchun avval saqlaymiz
    InfarktYangiPage.saveCurrentStep();
    InfarktYangiPage._data.fuqarolik = val;
    // Mos kelmaydigan maydonlarni tozalaymiz
    if (val === 'Chet el') {
      InfarktYangiPage._data.yashash_viloyat = '';
      InfarktYangiPage._data.yashash_tuman = '';
    } else {
      InfarktYangiPage._data.chet_el_davlati = '';
    }
    InfarktYangiPage.renderStep(); // faqat joriy bosqichni qayta chizamiz
  },

  onYashashViloyatChange(val) {
    InfarktYangiPage._data.yashash_viloyat = val;
    InfarktYangiPage._data.yashash_tuman = '';
    const sel = document.getElementById('yashash_tuman');
    if (sel) {
      sel.innerHTML = `<option value="">${val ? 'Tanlang...' : 'Avval viloyatni tanlang'}</option>` +
        (APP_CONFIG.TUMANLAR[val]||[]).map(t=>`<option value="${t}">${t}</option>`).join('');
    }
  },

  // ============ 3-BO'LIM: Klinik ============
  renderStep2() {
    const d = InfarktYangiPage._data;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        ${this.field('aha_bali','30 yoshdan oshgan aholi orasida serebrovaskulyar kasalliklarni erta aniqlash savolnomasi bali',`<div class="flex gap-2 items-center"><input id="aha_bali" type="number" class="form-input w-full bg-slate-50 cursor-not-allowed" value="${d.aha_bali||''}" placeholder="${t('placeholder.useCalculator')}" readonly style="pointer-events:none;opacity:0.8"/><button type="button" class="flex-shrink-0 bg-rose-100 text-rose-700 hover:bg-rose-200 px-3 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors border border-rose-200 flex items-center gap-1" onclick="Calculators.openAHA('aha_bali')">🧮 Hisoblash</button></div>`,true)}
        ${this.field('simptom_vaqt','Simptomlar qachon boshlangan? (soat)',`
          <div class="flex gap-3 items-center">
            <input id="simptom_soat_raw" type="number" min="1" max="999" class="form-input w-32"
              placeholder="${t('placeholder.hour')}" value="${d._simptom_soat_raw||''}"
              oninput="InfarktYangiPage.onSimptomSoat(this.value)"/>
            <div id="simptom_vaqt_label" class="text-sm font-bold px-3 py-2 rounded-lg ${d.simptom_vaqt ? (d.simptom_vaqt.includes('ko\'p') || d.simptom_vaqt.includes('ortiq') ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200') : 'text-slate-400'}">
              ${d._simptom_soat_raw ? (Number(d._simptom_soat_raw) > 24 ? t('form.over24Hours') : t('form.hoursCount', { count: d._simptom_soat_raw })) : (d.simptom_vaqt ? I18n.translateText(d.simptom_vaqt) : t('form.enterHours'))}
            </div>
          </div>
          <input id="simptom_vaqt" type="hidden" value="${d.simptom_vaqt||''}"/>
          <p class="text-xs text-slate-400 mt-1">Aniq soat kiriting. 24 dan ortiq bo'lsa "24 soatdan ko'p" avtomatik ko'rinadi.</p>
        `,true)}
        ${this.field('birlamchi_yoki_takroriy','Birlamchi yoki takroriy?',`<select id="birlamchi_yoki_takroriy" class="form-select">
          ${this.selectOptions(APP_CONFIG.BIRLAMCHI_TAKROIRIY, d.birlamchi_yoki_takroriy||'')}</select>`,true)}
        ${this.field('infarkt_turi','Tashxis',`<select id="infarkt_turi" class="form-select border-red-300 focus:border-red-500" onchange="InfarktYangiPage.onInfarktTuriChange(this.value)">
          ${this.selectOptions(APP_CONFIG.INFARKT_TURLARI, d.infarkt_turi||'')}</select>`,true)}
        ${this.field('killip','Killip klassifikatsiyasi',`<select id="killip" class="form-select">
          ${this.selectOptions(APP_CONFIG.KILLIP_KLASSLAR, d.killip||'')}</select>`,true)}
        ${this.field('qon_bosimi','Qon bosimi (qabul paytida)',(() => {
          const [sys, dia] = (d.qon_bosimi || '').split('/');
          return `<div class="flex items-center gap-2">
            <input id="qon_sistolik" type="number" min="50" max="300" class="form-input font-mono text-center" placeholder="140"
              value="${sys || ''}" oninput="this.value=this.value.replace(/[^0-9]/g,'')" title="${t('bp.systolic')}"/>
            <span class="text-slate-400 font-bold text-lg">/</span>
            <input id="qon_diastolik" type="number" min="30" max="200" class="form-input font-mono text-center" placeholder="90"
              value="${dia || ''}" oninput="this.value=this.value.replace(/[^0-9]/g,'')" title="${t('bp.diastolic')}"/>
            <span class="text-xs text-slate-400 whitespace-nowrap">mm Hg</span>
          </div>
          <div class="flex gap-2 mt-1">
            <span class="flex-1 text-xs text-slate-400 text-center">Sistolik</span>
            <span class="w-3"></span>
            <span class="flex-1 text-xs text-slate-400 text-center">Diastolik</span>
            <span class="w-12"></span>
          </div>`;
        })(),true)}
        ${this.field('puls','Puls (qabul paytida)',`<input id="puls" type="number" min="20" max="300" class="form-input" value="${d.puls||''}" placeholder="76" oninput="this.value=this.value.replace(/[^0-9]/g,'')"/>`,true)}
        ${this.field('ekg_vaqti','EKG o\'tkazilgan vaqt',`
          <div class="grid grid-cols-2 gap-2">
            <input type="date" id="ekg_sana" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.ekg_vaqti_ts ? new Date(new Date(d.ekg_vaqti_ts).getTime()+5*3600000).toISOString().slice(0,10) : (d.qabul_vaqt ? new Date(new Date(d.qabul_vaqt).getTime()+5*3600000).toISOString().slice(0,10) : '')}" onchange="InfarktYangiPage.onVaqtChange('ekg_sana','ekg_soat','EKG vaqti')"/>
            <input type="time" id="ekg_soat" class="form-input" value="${d.ekg_vaqti_ts ? new Date(new Date(d.ekg_vaqti_ts).getTime()+5*3600000).toISOString().slice(11,16) : ''}" onchange="InfarktYangiPage.onVaqtChange('ekg_sana','ekg_soat','EKG vaqti')"/>
          </div>`,true)}
        ${this.field('troponin','Troponin natijasi',`<select id="troponin" class="form-select">
          ${this.selectOptions(['Normal','Yuqori','O\'lchanmagan'], d.troponin||'')}</select>`,true)}
        ${this.field('kkfmb','KFK-MB natijasi',`<select id="kkfmb" class="form-select">
          ${this.selectOptions(['Normal','Yuqori','O\'lchanmagan'], d.kkfmb||'')}</select>`,true)}

        <div id="grace-bali-div" class="col-span-1 sm:col-span-2" style="display:${d.infarkt_turi === "O'KS ST elevatsiyasiz (NSTEMI)" ? 'block' : 'none'}">
          ${this.field('grace_bali','GRACE Score (NSTEMI xavf baholash)',`
            <div class="flex gap-2 items-center">
              <input id="grace_bali" type="number" class="form-input w-full bg-slate-50 cursor-not-allowed" value="${d.grace_bali||''}" placeholder="${t('placeholder.useCalculator')}" readonly style="pointer-events:none;opacity:0.8"/>
              <button type="button" class="flex-shrink-0 bg-indigo-100 text-indigo-700 hover:bg-indigo-200 px-3 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors border border-indigo-200 flex items-center gap-1" onclick="Calculators.openGRACE('grace_bali')">🧮 Hisoblash</button>
            </div>
            <div id="grace-result-box">${d.grace_bali ? Calculators.graceResultBadgeHtml(parseInt(d.grace_bali)) : ''}</div>
          `,true)}
        </div>
      </div>
      <div class="mt-4 border-t border-dashed border-gray-200 pt-4">
        ${this.field('ekg_natija','EKG natijasi (faqat bittasini tanlang)',
          this.radioGroup('ekg_natija', APP_CONFIG.EKG_NATIJALARI, d.ekg_natija||''))}
      </div>
      <div class="mt-4 border-t border-dashed border-gray-200 pt-4">
        ${this.field('xavf_omillari','Xavf omillari (bir nechta tanlash mumkin)',
          this.checkboxGroup('xavf_omillari', APP_CONFIG.XAVF_OMILLAR_INFARKT, d.xavf_omillari||[]))}
      </div>

      <!-- Klinik qaror yordamchisi bloki (cdss.js) -->
      <div id="cdss-baholash"></div>
    `;
  },

  // Forma xavf omillari -> klinik qaror yordamchisi kalitlari (ikkilamchi profilaktika uchun)
  _CDSS_XAVF: {
    'Arterial gipertenziya': 'gipertoniya',
    'Qandli diabet': 'diabet',
    'Chekish': 'chekish',
    'Dislipidemiya': 'dislipidemiya',
    'Semizlik (BMI ≥30)': 'semizlik',
    'Oilaviy YIK': 'oila_anamnez',
    "Oldin o'tkazilgan MI": 'yurak_ish',
    'Insult/TIA anamnezi': 'oldingi_insult',
    'Spirtli ichimlik': 'alkogol'
  },

  // Klinik qaror yordamchisi blokini qayta hisoblash (faqat 3-bo'limda chiziladi).
  // Qiymatlar avval formadagi maydonlardan, bo'lmasa _data dan o'qiladi;
  // bo'sh maydon null bo'lib uzatiladi (modul o'zi ogohlantirish chiqaradi).
  cdssYangilash() {
    const box = document.getElementById('cdss-baholash');
    if (!box) return;
    if (typeof CDSS === 'undefined' || typeof CDSSUI === 'undefined') return;
    const kirish = InfarktYangiPage._cdssKirish();
    if (!kirish) { box.innerHTML = ''; return; }
    CDSSUI.baholash(box, CDSS.infarkt(kirish));
  },

  // Blok uchun kirish ma'lumotlari: avval formadagi maydonlardan, bo'lmasa _data dan.
  // Tashxis ham, Killip ham kiritilmagan bo'lsa null (blok chizilmaydi, saqlanmaydi).
  _cdssKirish() {
    const d = InfarktYangiPage._data || {};
    const qiymat = id => { const el = document.getElementById(id); return el ? el.value : (d[id] || ''); };

    const turi = qiymat('infarkt_turi');
    const killip = qiymat('killip');
    if (!turi && !killip) return null;

    const sysEl = document.getElementById('qon_sistolik');
    const sys = sysEl ? sysEl.value : String(d.qon_bosimi || '').split('/')[0];
    const ekgEl = document.querySelector('input[name="ekg_natija"]:checked');
    const ekg = ekgEl ? [ekgEl.value] : [].concat(d.ekg_natija || []);
    const xavfEls = document.querySelectorAll('input[name="xavf_omillari"]:checked');
    const xavf = (xavfEls.length ? Array.from(xavfEls).map(e => e.value) : [].concat(d.xavf_omillari || []))
      .map(x => InfarktYangiPage._CDSS_XAVF[x]).filter(Boolean);

    // Vaqtlar Toshkent vaqti (+05:00) bilan solishtiriladi
    const tosh = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v || '') ? v + ':00+05:00' : (v || null);
    const ekgSana = document.getElementById('ekg_sana')?.value;
    const ekgSoat = document.getElementById('ekg_soat')?.value;
    const ekgVaqt = (ekgSana && ekgSoat) ? `${ekgSana}T${ekgSoat}:00+05:00` : (d.ekg_vaqti_ts || null);
    const soatRaw = parseInt(document.getElementById('simptom_soat_raw')?.value || d._simptom_soat_raw);
    const graceRaw = qiymat('grace_bali');

    const imk = InfarktYangiPage._cdssImkoniyat();
    return {
      infarkt_turi: turi || null,
      ekg_natija: ekg,
      killip: killip || null,
      grace: turi === "O'KS ST elevatsiyasiz (NSTEMI)" && graceRaw ? graceRaw : null,
      sbp: sys || null,
      puls: qiymat('puls') || null,
      troponin_musbat: qiymat('troponin') === 'Yuqori',
      boshlanish_daqiqa: (!isNaN(soatRaw) && soatRaw > 0) ? soatRaw * 60 : null,
      qabul_vaqt: tosh(d.qabul_vaqt),
      ekg_vaqti: ekgVaqt,
      vazn: d.vazn || null,
      xavf_omillari: xavf.length ? xavf : null,
      muassasa_imkoniyat: imk
    };
  },

  // Saqlash paytidagi tavsiyani yozuvga qo'shadi. Xato bo'lsa bemorni saqlashga to'sqinlik qilmaydi.
  _cdssSaqlash(payload) {
    try {
      if (typeof CDSS === 'undefined' || !CDSS.saqlashUchun) return;
      const kirish = InfarktYangiPage._cdssKirish();
      if (!kirish) return;
      Object.assign(payload, DB.cdssMaydonlari(CDSS.saqlashUchun(CDSS.infarkt(kirish))));
    } catch (e) {
      console.warn('Klinik qaror yordamchisi natijasi saqlanmadi:', e);
    }
  },

  // Muassasada angiografiya borligi (bazadan bir marta o'qiladi, keyin blok qayta chiziladi)
  _cdssImkoniyat() {
    const d = InfarktYangiPage._data || {};
    const nomi = d.muassasa === 'Boshqa' ? (d.boshqa_muassasa || '') : (d.muassasa || '');
    if (!nomi || typeof DB === 'undefined' || !DB.getMuassasaImkoniyat) return null;
    const kesh = InfarktYangiPage._imkoniyatKesh;
    if (kesh && kesh.nomi === nomi) {
      return kesh.data && typeof kesh.data.angiografiya_bor === 'boolean'
        ? { angiografiya: kesh.data.angiografiya_bor } : null;
    }
    InfarktYangiPage._imkoniyatKesh = { nomi, data: null };
    DB.getMuassasaImkoniyat(nomi).then(data => {
      if (InfarktYangiPage._imkoniyatKesh?.nomi !== nomi) return;
      InfarktYangiPage._imkoniyatKesh = { nomi, data };
      InfarktYangiPage.cdssYangilash();
    });
    return null;
  },

  _cdssTinglovchi() {
    const body = document.getElementById('step-body');
    if (!body || !document.getElementById('cdss-baholash')) return;
    let taymer = null;
    const qayta = () => { clearTimeout(taymer); taymer = setTimeout(() => InfarktYangiPage.cdssYangilash(), 250); };
    body.addEventListener('change', qayta);
    body.addEventListener('input', qayta);
  },

  // ============ 4-BO'LIM: Muolaja ============
  _isTLT(val) {
    // O'tkazish variantlarida muolaja vaqtlari so'ralmaydi
    if (!val || val.startsWith("Boshqa muassasaga o'tkazildi")) return false;
    return val.includes('TLT') || val.includes('trombolitik');
  },
  _isPCI(val) {
    if (!val || val.startsWith("Boshqa muassasaga o'tkazildi")) return false;
    return val.includes('PCI') || val.includes('stentlash') || val.includes('TLBAP') || val.includes('ballon') || val.includes('KAG');
  },

  renderStep3() {
    const d = InfarktYangiPage._data;
    const muolaja = d.muolaja_turi || '';
    const showAngio = muolaja === 'Faqat KAG (diagnostik koronar angiografiya)';
    const showOtkazilgan = muolaja.startsWith("Boshqa muassasaga o'tkazildi");
    const showTLT = InfarktYangiPage._isTLT(muolaja);
    const showPCI = InfarktYangiPage._isPCI(muolaja);
    const pciLabel = muolaja === 'Faqat KAG (diagnostik koronar angiografiya)' ? 'KAG o\'tkazilgan vaqt (Groin time)' : 'PCI/KAG (kateter kiritilgan vaqt — Groin time)';

    return `
      <div class="grid grid-cols-1 gap-x-6">
        ${this.field('muolaja_turi','Bajarilgan muolaja turi',`<select id="muolaja_turi" class="form-select border-blue-300 focus:border-blue-500" onchange="InfarktYangiPage.onMuolajaChange(this.value)">
          ${this.selectOptions(APP_CONFIG.INFARKT_MUOLAJALARI, muolaja)}</select>`,true)}

        <div id="tlt-vaqt-div" style="display:${showTLT?'block':'none'}">
          ${this.field('tlt_vaqt','TLT (trombolitik terapiya) o\'tkazilgan vaqt',`
            <div class="flex gap-2">
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Sana *</label>
                <input id="tlt_sana" type="date" class="form-input w-full" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.tlt_vaqt?Utils.formatDateInput(d.tlt_vaqt).slice(0,10):''}" onchange="InfarktYangiPage.onVaqtChange('tlt_sana','tlt_soat','TLT vaqti')"/>
              </div>
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Soat * (HH:MM)</label>
                <input id="tlt_soat" type="time" class="form-input w-full" value="${d.tlt_vaqt?Utils.formatDateInput(d.tlt_vaqt).slice(11,16):''}" onchange="InfarktYangiPage.onVaqtChange('tlt_sana','tlt_soat','TLT vaqti')"/>
              </div>
            </div>`,true,'Door-to-needle mezonini hisoblash uchun')}
          <input id="tlt_vaqt" type="hidden" value="${d.tlt_vaqt||''}"/>
        </div>

        <div id="pci-vaqt-div" style="display:${showPCI?'block':'none'}">
          ${this.field('pci_vaqt', pciLabel, `
            <div class="flex gap-2">
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Sana *</label>
                <input id="pci_sana" type="date" class="form-input w-full" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.pci_vaqt?Utils.formatDateInput(d.pci_vaqt).slice(0,10):''}" onchange="InfarktYangiPage.onVaqtChange('pci_sana','pci_soat','PCI/KAG vaqti')"/>
              </div>
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Soat * (HH:MM)</label>
                <input id="pci_soat" type="time" class="form-input w-full" value="${d.pci_vaqt?Utils.formatDateInput(d.pci_vaqt).slice(11,16):''}" onchange="InfarktYangiPage.onVaqtChange('pci_sana','pci_soat','PCI/KAG vaqti')"/>
              </div>
            </div>`,true,'Door-to-groin mezonini hisoblash uchun')}
          <input id="pci_vaqt" type="hidden" value="${d.pci_vaqt||''}"/>
        </div>

        <div id="angio-div" style="display:${showAngio?'block':'none'}">
          ${this.field('angio_natija','Diagnostik koronar angiografiya natijasi',`<select id="angio_natija" class="form-select" onchange="InfarktYangiPage.onAngioChange(this.value)">
            ${this.selectOptions(APP_CONFIG.ANGIO_NATIJALARI, d.angio_natija||'')}</select>`)}
          <div id="aksh-hint" class="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm hidden">
            <strong>Tavsiya:</strong> To'liq okklyuziya yoki ko'p tomirli zararlanish holatida operativ davo (AKSH) tavsiya etiladi.
          </div>
        </div>

        <div id="otkazilgan-div" style="display:${showOtkazilgan?'block':'none'}">
          ${this.field('otkazilgan_muassasa','O\'tkazilgan muassasa nomi',`<select id="otkazilgan_muassasa" class="form-select" onchange="InfarktYangiPage.onOtkazilganMuassasa(this.value)">
            <option value="">${t('institution.choose')}</option>
            ${this.getAllMuassasalar().map(m => `<option value="${m}" ${d.otkazilgan_muassasa===m?'selected':''}>${I18n.facilityName(m)}</option>`).join('')}
            <option value="__boshqa__" ${d.otkazilgan_muassasa==='__boshqa__'?'selected':''}>${t('institution.otherManual')}</option>
          </select>`)}
          <small id="otkaz-hint" class="text-xs text-blue-600 block -mt-2 mb-2"></small>
          <div id="otkazilgan-boshqa-div" style="display:${d.otkazilgan_muassasa==='__boshqa__'?'block':'none'}">
            ${this.field('otkazilgan_boshqa','Muassasa nomini qo\'lda yozing',`<input id="otkazilgan_boshqa" class="form-input" value="${d.otkazilgan_boshqa||''}" placeholder="${t('institution.enterName')}"/>`)}
          </div>
          ${this.field('otkazish_sana','O\'tkazish sanasi va vaqti',`
            <div class="grid grid-cols-2 gap-3">
              <input id="otkazish_sana" type="date" class="form-input" value="${d.otkazish_sana||''}"
                min="${(d.qabul_vaqt||'').slice(0,10)}"
                max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}"/>
              <input id="otkazish_soat" type="time" class="form-input" value="${d.otkazish_soat||''}"/>
            </div>`,true,'Qabul sanasidan oldin va kelajakda bo\'lishi mumkin emas')}
        </div>
        <div class="mt-4 border-t border-dashed border-gray-200 pt-4">
          ${this.field('shifokor_fio','Ushbu formani to\'ldiruvchi shifokor F.I.O',`<input id="shifokor_fio" class="form-input" value="${d.shifokor_fio||''}" placeholder="${t('placeholder.fullName')}"/>`,true)}
          ${this.field('shifokor_tel','Shifokor telefon raqami',`<input id="shifokor_tel" class="form-input" value="${d.shifokor_tel||''}" placeholder="+998 90 000 00 00" type="tel"/>`,true)}
        </div>

        <div class="mt-6 p-4 bg-green-50 border border-green-200 rounded-xl flex items-start gap-3">
          ${icon('check-circle', 24, 'text-green-500 flex-shrink-0 mt-0.5')}
          <div>
            <div class="font-semibold text-green-800">Saqlashga tayyor</div>
            <div class="text-sm text-green-700 mt-1">Barcha ma'lumotlarni tekshirib chiqing va "Saqlash" tugmasini bosing.</div>
          </div>
        </div>
      </div>
    `;
  },

  onSimptomSoat(val) {
    const soat = parseInt(val);
    const labelEl = document.getElementById('simptom_vaqt_label');
    const hiddenEl = document.getElementById('simptom_vaqt');
    if (!labelEl || !hiddenEl) return;
    if (!val || isNaN(soat) || soat <= 0) {
      labelEl.textContent = t(soat === 0 ? 'form.invalidZeroHours' : 'form.enterHours');
      labelEl.className = 'text-sm font-bold px-3 py-2 rounded-lg ' + (soat === 0 ? 'bg-red-50 text-red-600 border border-red-200' : 'text-slate-400');
      hiddenEl.value = '';
      InfarktYangiPage._data.simptom_vaqt = '';
      InfarktYangiPage._data._simptom_soat_raw = '';
      return;
    }
    InfarktYangiPage._data._simptom_soat_raw = val;
    let label, isOver;
    if (soat > 24) {
      label = "24 soatdan ko'p";
      isOver = true;
    } else {
      label = `${soat} soat`;
      isOver = false;
    }
    labelEl.textContent = isOver ? t('form.over24Hours') : t('form.hoursCount', { count: soat });
    labelEl.className = `text-sm font-bold px-3 py-2 rounded-lg border ${isOver ? 'bg-red-50 text-red-600 border-red-200' : 'bg-green-50 text-green-700 border-green-200'}`;
    hiddenEl.value = label;
    InfarktYangiPage._data.simptom_vaqt = label;
  },

  setSimptomNoma() {
    const label = "Noma'lum";
    const labelEl = document.getElementById('simptom_vaqt_label');
    const hiddenEl = document.getElementById('simptom_vaqt');
    const rawEl = document.getElementById('simptom_soat_raw');
    if (labelEl) { labelEl.textContent = label; labelEl.className = 'text-sm font-bold px-3 py-2 rounded-lg border bg-slate-100 text-slate-600 border-slate-200'; }
    if (hiddenEl) hiddenEl.value = label;
    if (rawEl) rawEl.value = '';
    InfarktYangiPage._data.simptom_vaqt = label;
    InfarktYangiPage._data._simptom_soat_raw = '';
  },

  onOtkazilganMuassasa(val) {
    InfarktYangiPage._data.otkazilgan_muassasa = val;
    const div = document.getElementById('otkazilgan-boshqa-div');
    if (div) div.style.display = val === '__boshqa__' ? 'block' : 'none';
    if (val !== '__boshqa__') {
      InfarktYangiPage._data.otkazilgan_boshqa = '';
      const e = document.getElementById('otkazilgan_boshqa');
      if (e) e.value = '';
    }
  },

  // Muassasa ro'yxatini imkoniyat (MSKT/angiografiya) bo'yicha filtrlash.
  // RPC hali o'rnatilmagan bo'lsa yoki ro'yxat bo'sh bo'lsa — to'liq ro'yxat qoladi.
  async refreshOtkazMuassasa() {
    const sel = document.getElementById('otkazilgan_muassasa');
    if (!sel) return;
    const talab = DB.muassasaTalab(InfarktYangiPage._data.muolaja_turi);
    const current = InfarktYangiPage._data.otkazilgan_muassasa || '';
    let names = null;
    if (talab) {
      try {
        const list = await DB.getMuassasalarFiltered(talab, null);
        if (list.length) names = list.map(x => x.nomi);
      } catch (e) { /* jadval hali yaratilmagan — to'liq ro'yxat */ }
    }
    const filtered = !!names;
    if (!names) names = InfarktYangiPage.getAllMuassasalar();
    if (current && current !== '__boshqa__' && !names.includes(current)) names = [current, ...names];
    sel.innerHTML = `<option value="">${t('institution.choose')}</option>` +
      names.map(m => `<option value="${esc(m)}" ${current === m ? 'selected' : ''}>${esc(I18n.facilityName(m))}</option>`).join('') +
      `<option value="__boshqa__" ${current === '__boshqa__' ? 'selected' : ''}>${t('institution.otherManual')}</option>`;
    const hint = document.getElementById('otkaz-hint');
    if (hint) hint.textContent = (talab && filtered)
      ? t('wizard.capableFacilitiesCount', {capability: talab === 'mskt' ? 'MSKT' : t('wizard.angiography'), count: names.length})
      : '';
  },

  onMuolajaChange(val) {
    InfarktYangiPage._data.muolaja_turi = val;
    // Angiografiya (KAG) talab qiladigan muolaja — muassasada apparat borligini tekshiramiz
    if (DB.muolajaAngioKerak(val)) {
      const muassasa = InfarktYangiPage._data.muassasa === 'Boshqa'
        ? (InfarktYangiPage._data.boshqa_muassasa || '')
        : (InfarktYangiPage._data.muassasa || '');
      DB.getMuassasaImkoniyat(muassasa).then(imk => {
        if (imk && imk.angiografiya_bor === false) {
          InfarktYangiPage._data.muolaja_turi = '';
          const sel = document.getElementById('muolaja_turi');
          if (sel) sel.value = '';
          InfarktYangiPage.onMuolajaChange('');
          showToast(t('facility.angiographyUnavailable', { institution: muassasa }), 'error', 8000);
        }
      });
    }
    const isOtk = val.startsWith("Boshqa muassasaga o'tkazildi");
    const angioDiv = document.getElementById('angio-div');
    const otkazDiv = document.getElementById('otkazilgan-div');
    const tltDiv = document.getElementById('tlt-vaqt-div');
    const pciDiv = document.getElementById('pci-vaqt-div');
    // Muolaja o'zgarganda mos kelmaydigan yashirin maydonlarni tozalaymiz (eski ma'lumot saqlanib qolmasin)
    if (!InfarktYangiPage._isTLT(val)) { InfarktYangiPage._data.tlt_vaqt = ''; const e=document.getElementById('tlt_vaqt'); if(e) e.value=''; }
    if (!InfarktYangiPage._isPCI(val)) { InfarktYangiPage._data.pci_vaqt = ''; const e=document.getElementById('pci_vaqt'); if(e) e.value=''; }
    if (val !== 'Faqat KAG (diagnostik koronar angiografiya)') InfarktYangiPage._data.angio_natija = '';
    if (!isOtk) { InfarktYangiPage._data.otkazilgan_muassasa = ''; InfarktYangiPage._data.otkazish_sababi = ''; }
    if (tltDiv) tltDiv.style.display = InfarktYangiPage._isTLT(val) ? 'block' : 'none';
    if (pciDiv) {
      pciDiv.style.display = InfarktYangiPage._isPCI(val) ? 'block' : 'none';
      const lbl = pciDiv.querySelector('label');
      if (lbl) {
        const isFaqatKag = val === 'Faqat KAG (diagnostik koronar angiografiya)';
        lbl.childNodes.forEach(n => { if (n.nodeType === 3) n.textContent = isFaqatKag ? "KAG o'tkazilgan vaqt (Groin time)" : 'PCI/KAG (kateter kiritilgan vaqt — Groin time)'; });
      }
    }
    if (angioDiv) {
      const isAngio = val === 'Faqat KAG (diagnostik koronar angiografiya)';
      angioDiv.style.display = isAngio ? 'block' : 'none';
      if (isAngio) {
        const angioVal = document.getElementById('angio_natija')?.value;
        if (angioVal) InfarktYangiPage.onAngioChange(angioVal);
      }
    }
    if (otkazDiv) otkazDiv.style.display = isOtk ? 'block' : 'none';
    if (isOtk) InfarktYangiPage.refreshOtkazMuassasa();
    const btn = document.getElementById('save-btn');
    if (btn) {
      btn.className = `flex items-center gap-2 px-10 py-3 ${isOtk ? 'bg-orange-500 hover:bg-orange-600 shadow-orange-200' : 'bg-green-600 hover:bg-green-700 shadow-green-200'} text-white rounded-xl font-bold text-sm shadow-lg transition-all active:scale-95`;
      btn.innerHTML = `${icon(isOtk ? 'log-out' : 'save', 18)} ${isOtk ? 'Chiqarish' : 'Saqlash'}`;
      initIcons();
    }
  },

  onAngioChange(val) {
    InfarktYangiPage._data.angio_natija = val;
    const hint = document.getElementById('aksh-hint');
    if (hint) {
      const show = val === 'To\'liq okklyuziya' || val === 'Ko\'p tomirli diffuz zararlanishi';
      hint.classList.toggle('hidden', !show);
    }
  },

  // renderStep4 removed as it is now part of renderStep3

  saveCurrentStep() {
    const wrap = document.getElementById('step-body');
    if (!wrap) return;

    // qabul_vaqt: alohida sana + soat inputlaridan yig'ish
    const qabulSana = document.getElementById('qabul_sana')?.value;
    const qabulSoat = document.getElementById('qabul_soat')?.value;
    if (qabulSana && qabulSoat) InfarktYangiPage._data.qabul_vaqt = `${qabulSana}T${qabulSoat}`;
    else if (qabulSana) InfarktYangiPage._data.qabul_vaqt = qabulSana;
    else if (document.getElementById('qabul_sana')) InfarktYangiPage._data.qabul_vaqt = '';


    ['viloyat','muassasa','boshqa_muassasa','kt_no','murojaat_yoli','yuborgan_muassasa',
     'tez_yordam_kelgan_vaqt',
     'fio','vazn','boy','aha_bali','simptom_vaqt','birlamchi_yoki_takroriy',
     'yashash_viloyat','yashash_tuman','chet_el_davlati',
     'infarkt_turi','killip','puls','troponin','kkfmb',
     'muolaja_turi','angio_natija','otkazilgan_muassasa','otkazilgan_boshqa','otkazish_sababi','otkazish_sana','otkazish_soat','shifokor_fio','shifokor_tel']
    .forEach(id => {
      const el = document.getElementById(id);
      if (el) InfarktYangiPage._data[id] = el.value;
    });

    // Qon bosimi — ikkita katakdan "140/90" ko'rinishida yig'amiz
    const sysEl = document.getElementById('qon_sistolik');
    const diaEl = document.getElementById('qon_diastolik');
    if (sysEl || diaEl) {
      const sys = sysEl?.value?.trim() || '';
      const dia = diaEl?.value?.trim() || '';
      InfarktYangiPage._data.qon_bosimi = (sys && dia) ? `${sys}/${dia}` : '';
    }
    // grace_bali faqat NSTEMI uchun — _data da allaqachon to'g'ri qiymat bor (kalkulyator yozgan)
    const graceEl = document.getElementById('grace_bali');
    if (InfarktYangiPage._data.infarkt_turi === "O'KS ST elevatsiyasiz (NSTEMI)") {
      // graceEl.value bo'sh bo'lsa _data ni o'zgartirmaymiz
      if (graceEl && graceEl.value) InfarktYangiPage._data.grace_bali = graceEl.value;
    } else {
      delete InfarktYangiPage._data.grace_bali;
    }

    // ekg_vaqti_ts: sana + soat dan yig'ish
    const ekgSanaEl = document.getElementById('ekg_sana');
    const ekgSana = ekgSanaEl?.value;
    const ekgSoat = document.getElementById('ekg_soat')?.value;
    if (ekgSana && ekgSoat) {
      InfarktYangiPage._data.ekg_vaqti_ts = new Date(`${ekgSana}T${ekgSoat}:00+05:00`).toISOString();
      InfarktYangiPage._data.ekg_vaqti = ekgSoat; // eski maydon uchun ham saqlab qo'yamiz
    }

    // tlt_vaqt va pci_vaqt: sana + soat dan yig'ish
    for (const [prefix, field] of [['tlt','tlt_vaqt'],['pci','pci_vaqt']]) {
      const sanaEl = document.getElementById(`${prefix}_sana`);
      if (!sanaEl) continue; // Hidden steps must not erase their saved values.
      const sana = sanaEl.value;
      const soat = document.getElementById(`${prefix}_soat`)?.value;
      if (sana && soat) {
        InfarktYangiPage._data[field] = `${sana}T${soat}`;
      } else if (sana && !soat) {
        InfarktYangiPage._data[field] = sana; // soatsiz — validator xato beradi
      } else {
        InfarktYangiPage._data[field] = '';
      }
    }

    const tugilgan = document.getElementById('tugilgan_sana');
    if (tugilgan) {
      InfarktYangiPage._data.tugilgan_sana = tugilgan.value;                    // to'liq sana → tugilgan_sana ustuni
      InfarktYangiPage._data.tugilgan_yil  = (tugilgan.value || '').slice(0, 4); // faqat yil → tugilgan_yil ustuni
    }

    const jinsEl = document.querySelector('input[name="jins"]:checked');
    if (jinsEl) InfarktYangiPage._data.jins = jinsEl.value;

    const ekgEl = document.querySelector('input[name="ekg_natija"]:checked');
    if (ekgEl) InfarktYangiPage._data.ekg_natija = [ekgEl.value];

    if (document.querySelector(`input[name="xavf_omillari"]`)) {
      const xavfEls = document.querySelectorAll(`input[name="xavf_omillari"]:checked`);
      InfarktYangiPage._data.xavf_omil = Array.from(xavfEls).map(e=>e.value);
      // Render d.xavf_omillari dan o'qiydi — orqaga qaytganda belgilar yo'qolmasin
      InfarktYangiPage._data.xavf_omillari = InfarktYangiPage._data.xavf_omil;
    }

    InfarktYangiPage._applySemizlikAuto();
  },

  // VMI (BMI) >= 30 bo'lsa "Semizlik" xavf omilini avtomatik belgilaydi
  _applySemizlikAuto() {
    const d = InfarktYangiPage._data;
    const LABEL = 'Semizlik (BMI ≥30)';
    const vazn = parseFloat(d.vazn), boy = parseFloat(d.boy);
    if (!(vazn > 0) || !(boy >= 100)) return;
    const bmi = vazn / Math.pow(boy / 100, 2);
    let arr = Array.isArray(d.xavf_omil) ? [...d.xavf_omil] : [];
    const has = arr.includes(LABEL);
    if (bmi >= 30 && !has) {
      arr.push(LABEL);
      d._semizlikAuto = true;
      showToast(t('validation.bmiRiskSelected', { bmi: bmi.toFixed(1) }), 'success', 5000);
    } else if (bmi < 30 && has && d._semizlikAuto) {
      arr = arr.filter(x => x !== LABEL);
      d._semizlikAuto = false;
    } else return;
    d.xavf_omil = arr;
    d.xavf_omillari = arr;
    // Checkbox hozir ekranda bo'lsa — vizual holatini ham yangilaymiz
    const cb = Array.from(document.querySelectorAll('input[name="xavf_omillari"]')).find(i => i.value === LABEL);
    if (cb && cb.checked !== arr.includes(LABEL)) {
      cb.checked = arr.includes(LABEL);
      InfarktYangiPage.toggleCheckbox(cb);
    }
  },

  // Qizil belgilangan katak to'ldirilishi bilan qizilni darhol olib tashlaydi
  _wireRedClear() {
    document.querySelectorAll('.err-red').forEach(el => {
      if (el._redWired) return;
      el._redWired = true;
      const clear = () => {
        const filled = el.tagName === 'DIV'
          ? !!el.querySelector('input:checked')
          : (el.value || '') !== '';
        if (filled) {
          el.classList.remove('border-red-500', 'err-red', 'p-2');
          if (el.id && el.id.endsWith('-group')) el.classList.remove('border', 'rounded-xl');
          const errEl = document.getElementById('err-' + el.id.replace(/-group$/, ''));
          if (errEl) errEl.classList.add('hidden');
        }
      };
      el.addEventListener('input', clear);
      el.addEventListener('change', clear);
    });
  },

  validateStep() {
    this.saveCurrentStep();
    document.querySelectorAll('.form-input, .form-select, .form-textarea').forEach(el => el.classList.remove('border-red-500'));
    document.querySelectorAll('.err-red').forEach(el => { el.classList.remove('border-red-500', 'err-red', 'p-2'); if (el.id && el.id.endsWith('-group')) el.classList.remove('border', 'rounded-xl'); });
    document.querySelectorAll('.form-error-msg').forEach(el => { el.textContent=''; el.classList.add('hidden'); });

    let required = [];
    if (this._step === 0) {
      required = ['viloyat','muassasa','kt_no','qabul_vaqt','murojaat_yoli'];
      if (this._data.muassasa === 'Boshqa') required.push('boshqa_muassasa');
      if (this._data.murojaat_yoli === 'Boshqa muassasadan') required.push('yuborgan_muassasa');
      if (this._data.murojaat_yoli === 'Tez tibbiy yordam bilan') required.push('tez_yordam_kelgan_vaqt');
    }
    if (this._step === 1) {
      required = ['fio','tugilgan_sana','jins','vazn','boy'];
      // Yashash manzili — fuqarolikка qarab
      if (this._data.fuqarolik === 'Chet el') required.push('chet_el_davlati');
      else required.push('yashash_viloyat','yashash_tuman');
    }
    // qon_bosimi bu ro'yxatда yo'q — u sistolik/diastolik orqali alohida tekshiriladi (aniqroq xabar bilan)
    if (this._step === 2) required = ['aha_bali','simptom_vaqt','birlamchi_yoki_takroriy','infarkt_turi','killip','puls','troponin','kkfmb','ekg_natija'];
    if (this._step === 3) {
      required = ['muolaja_turi','shifokor_fio','shifokor_tel'];
      if ((this._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) required.push('otkazilgan_muassasa','otkazish_sana','otkazish_soat');
      if (this._data.muolaja_turi === 'Faqat KAG (diagnostik koronar angiografiya)') required.push('angio_natija');
    }

    const errs = Utils.validate(this._data, required);
    let valid = true;
    for (const [key, msg] of Object.entries(errs)) {
      valid = false;
      const el = document.getElementById(key) || document.getElementById(key + '-group');
      if (el) el.classList.add('border', 'border-red-500', 'rounded-xl', 'err-red');
      else if (key === 'jins') showToast(t('validation.selectGender'), 'warning');
      else if (key === 'ekg_natija') showToast(t('validation.selectEcg'), 'warning');
      const errEl = document.getElementById('err-'+key);
      if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
    }
    // 2-bosqich: qon bosimi bo'sh bo'lsa ham darhol qizil belgilaymiz
    if (this._step === 2) {
      const sysEl = document.getElementById('qon_sistolik');
      const diaEl = document.getElementById('qon_diastolik');
      if (sysEl && !sysEl.value) { valid = false; sysEl.classList.add('border-red-500', 'err-red'); }
      if (diaEl && !diaEl.value) { valid = false; diaEl.classList.add('border-red-500', 'err-red'); }
    }
    // "Boshqa" muassasa tanlanganda nomi qo'lda yozilishi shart
    if (this._step === 3 && valid && this._data.otkazilgan_muassasa === '__boshqa__') {
      if (!(this._data.otkazilgan_boshqa || '').trim()) {
        valid = false;
        document.getElementById('otkazilgan_boshqa')?.classList.add('border-red-500', 'err-red');
        showToast(t('validation.transferInstitution'), 'error', 5000);
      }
    }
    // O'tkazish vaqti — qabuldan oldin va kelajakda bo'lishi mumkin emas
    if (this._step === 3 && valid && (this._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) {
      const otkDT = `${this._data.otkazish_sana}T${this._data.otkazish_soat}`;
      const nowTk = new Date(Date.now() + 5*3600000).toISOString().slice(0, 16);
      if (this._data.qabul_vaqt && otkDT < this._data.qabul_vaqt.slice(0, 16)) {
        valid = false;
        document.getElementById('otkazish_sana')?.classList.add('border-red-500', 'err-red');
        showToast(t('validation.transferBeforeAdmission'), 'error', 5000);
      } else if (otkDT > nowTk) {
        valid = false;
        document.getElementById('otkazish_sana')?.classList.add('border-red-500', 'err-red');
        showToast(t('validation.transferFuture'), 'error', 5000);
      }
    }
    if (!valid) {
      const firstRed = document.querySelector('.err-red');
      if (firstRed) {
        firstRed.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(t('validation.fillHighlighted'), 'error', 4000);
      }
      InfarktYangiPage._wireRedClear();
    }
    // 0 yoki noreal qiymatlar — keyingi bosqichga o'tkazmaymiz
    if (this._step === 2 && valid) {
      if ((this._data.simptom_vaqt || '') === '0 soat') {
        valid = false;
        const el = document.getElementById('simptom_soat_raw');
        if (el) el.classList.add('border-red-500');
        showToast(t('validation.symptomZero'), 'error', 6000);
      }
      const puls = parseInt(this._data.puls);
      if (this._data.puls !== undefined && this._data.puls !== '' && !(puls >= 20 && puls <= 300)) {
        valid = false;
        const el = document.getElementById('puls');
        if (el) el.classList.add('border-red-500');
        showToast(t('validation.pulseUnrealistic'), 'error', 6000);
      }
    }
    // Vazn (kg) va bo'y (sm) — noreal qiymatlar; bo'y metrda kiritilsa xato
    if (this._step === 1 && valid) {
      const vaznV = parseFloat(this._data.vazn);
      if (this._data.vazn && !(vaznV >= 2 && vaznV <= 350)) {
        valid = false;
        document.getElementById('vazn')?.classList.add('border-red-500', 'err-red');
        showToast(t('validation.weightRange'), 'error', 6000);
      }
      const boyRaw = String(this._data.boy || '');
      if (boyRaw) {
        const boyV = parseFloat(boyRaw.replace(',', '.'));
        if (boyRaw.includes('.') || boyRaw.includes(',') || boyV < 100) {
          valid = false;
          document.getElementById('boy')?.classList.add('border-red-500', 'err-red');
          showToast(t('validation.heightCentimetres'), 'error', 7000);
        } else if (boyV > 230) {
          valid = false;
          document.getElementById('boy')?.classList.add('border-red-500', 'err-red');
          showToast(t('validation.heightRange'), 'error', 6000);
        }
      }
    }
    // F.I.O — kamida bitta harf bo'lishi kerak (faqat raqam/belgi qabul qilinmaydi)
    if (this._step === 1 && valid && this._data.fio) {
      if (!/[a-zA-Zа-яА-ЯўқғҳЎҚҒҲ']/.test(this._data.fio)) {
        valid = false;
        const el = document.getElementById('fio');
        if (el) { el.classList.add('border-red-500'); el.focus(); }
        showToast(t('validation.nameLetters'), 'error', 5000);
      }
    }
    // Tug'ilgan sana tekshiruvi
    if (this._step === 1 && this._data.tugilgan_sana) {
      const birth = new Date(this._data.tugilgan_sana);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const age = today.getFullYear() - birth.getFullYear();
      if (birth >= today) {
        valid = false;
        const el = document.getElementById('tugilgan_sana');
        if (el) { el.classList.add('border-red-500'); el.focus(); }
        showToast(t('validation.birthNotPast'), 'error', 5000);
      } else if (age < 1) {
        valid = false;
        const el = document.getElementById('tugilgan_sana');
        if (el) { el.classList.add('border-red-500'); el.focus(); }
        showToast(t('validation.minimumAge'), 'error', 5000);
      } else if (age > 120) {
        valid = false;
        const el = document.getElementById('tugilgan_sana');
        if (el) { el.classList.add('border-red-500'); el.focus(); }
        showToast(t('validation.birthInvalid'), 'error', 5000);
      }
    }
    // Qabul vaqti — sana VA soat majburiy
    if (this._step === 0) {
      const sanaEl = document.getElementById('qabul_sana');
      const soatEl = document.getElementById('qabul_soat');
      if (sanaEl && soatEl) {
        if (!sanaEl.value) {
          valid = false;
          sanaEl.classList.add('border-red-500'); sanaEl.focus();
          showToast(t('validation.admissionDate'), 'error', 5000);
        } else if (!soatEl.value) {
          valid = false;
          soatEl.classList.add('border-red-500'); soatEl.focus();
          showToast(t('validation.admissionTime'), 'error', 5000);
        } else {
          const qv = new Date(`${sanaEl.value}T${soatEl.value}:00+05:00`);
          const oneYearAgo = new Date(); oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
          if (qv > new Date()) {
            valid = false;
            sanaEl.classList.add('border-red-500');
            showToast(t('validation.admissionFuture'), 'error', 5000);
            const errEl = document.getElementById('err-qabul_vaqt');
            if (errEl) { errEl.textContent = t('validation.futureDateCorrection'); errEl.classList.remove('hidden'); }
          } else if (qv < oneYearAgo) {
            valid = false;
            sanaEl.classList.add('border-red-500');
            showToast(t('validation.admissionTooOld'), 'error', 6000);
          }
        }
      }
      // Tez yordam vaqti — sana va soat ikkalasi ham to'liq bo'lishi shart
      if (valid && this._data.murojaat_yoli === 'Tez tibbiy yordam bilan') {
        const tySana = document.getElementById('tez_yordam_kelgan_sana')?.value;
        const tySoat = document.getElementById('tez_yordam_kelgan_soat')?.value;
        if (!tySana || !tySoat) {
          valid = false;
          if (!tySana) document.getElementById('tez_yordam_kelgan_sana')?.classList.add('border-red-500');
          if (!tySoat) document.getElementById('tez_yordam_kelgan_soat')?.classList.add('border-red-500');
          showToast(t('validation.ambulanceDateTime'), 'error', 5000);
        }
      }
      // Tez yordam yetib kelgan vaqti — kelajakda bo'lmasin va qabul vaqtidan keyin bo'lmasin
      if (valid) {
        const tySana = document.getElementById('tez_yordam_kelgan_sana')?.value;
        const tySoat = document.getElementById('tez_yordam_kelgan_soat')?.value;
        if (tySana && tySoat) {
          const tyDt = new Date(`${tySana}T${tySoat}:00+05:00`);
          if (tyDt > new Date()) {
            valid = false;
            document.getElementById('tez_yordam_kelgan_sana')?.classList.add('border-red-500');
            document.getElementById('tez_yordam_kelgan_soat')?.classList.add('border-red-500');
            showToast(t('validation.ambulanceFuture'), 'error', 5000);
          } else if (this._data.qabul_vaqt) {
            const qabulDt = new Date(`${this._data.qabul_vaqt}:00+05:00`);
            if (!isNaN(qabulDt) && tyDt > qabulDt) {
              valid = false;
              document.getElementById('tez_yordam_kelgan_sana')?.classList.add('border-red-500');
              document.getElementById('tez_yordam_kelgan_soat')?.classList.add('border-red-500');
              showToast(t('validation.ambulanceAfterAdmission'), 'error', 6000);
            }
          }
        }
      }
    }
    if (this._step === 2 && valid) {
      const ekgSana = document.getElementById('ekg_sana')?.value;
      const ekgSoat = document.getElementById('ekg_soat')?.value;
      if (!ekgSana) {
        valid = false;
        document.getElementById('ekg_sana')?.classList.add('border-red-500');
        document.getElementById('ekg_sana')?.focus();
        showToast(t('validation.ecgDate'), 'error', 5000);
      } else if (!ekgSoat) {
        valid = false;
        document.getElementById('ekg_soat')?.classList.add('border-red-500');
        document.getElementById('ekg_soat')?.focus();
        showToast(t('validation.ecgTime'), 'error', 5000);
      } else {
        // EKG vaqti qabul vaqtidan oldin yoki kelajakда bo'lmasligi kerak
        const ekgDt = new Date(`${ekgSana}T${ekgSoat}:00+05:00`);
        const qv = this._data.qabul_vaqt ? new Date(this._data.qabul_vaqt.includes('T') && !this._data.qabul_vaqt.endsWith('Z') && !this._data.qabul_vaqt.includes('+') ? this._data.qabul_vaqt + ':00+05:00' : this._data.qabul_vaqt) : null;
        if (ekgDt > new Date()) {
          valid = false;
          document.getElementById('ekg_soat')?.classList.add('border-red-500');
          showToast(t('validation.ecgFuture'), 'error', 5000);
        } else if (qv && !isNaN(qv) && ekgDt < qv) {
          valid = false;
          document.getElementById('ekg_soat')?.classList.add('border-red-500');
          showToast(t('validation.ecgBeforeAdmission'), 'error', 6000);
        }
      }
    }
    // Puls chegarasi (20–300) va qon bosimi formati (masalan 140/90)
    if (this._step === 2 && valid) {
      const puls = parseInt(this._data.puls);
      if (this._data.puls && (isNaN(puls) || puls < 20 || puls > 300)) {
        valid = false;
        document.getElementById('puls')?.classList.add('border-red-500');
        document.getElementById('puls')?.focus();
        showToast(t('validation.pulseRange'), 'error', 5000);
      } else {
        // Qon bosimi — sistolik va diastolik alohida tekshiriladi
        const sysEl = document.getElementById('qon_sistolik');
        const diaEl = document.getElementById('qon_diastolik');
        const sys = parseInt(sysEl?.value);
        const dia = parseInt(diaEl?.value);
        if (isNaN(sys) || sys < 50 || sys > 300) {
          valid = false;
          sysEl?.classList.add('border-red-500'); sysEl?.focus();
          showToast(t('validation.systolicRange'), 'error', 5000);
        } else if (isNaN(dia) || dia < 30 || dia > 200) {
          valid = false;
          diaEl?.classList.add('border-red-500'); diaEl?.focus();
          showToast(t('validation.diastolicRange'), 'error', 5000);
        } else if (dia >= sys) {
          valid = false;
          diaEl?.classList.add('border-red-500'); diaEl?.focus();
          showToast(t('validation.diastolicLess'), 'error', 5000);
        }
      }
    }
    if (this._step === 2 && valid) {
      if (!this._data.xavf_omil || this._data.xavf_omil.length === 0) {
        valid = false;
        showToast(t('validation.riskFactor'), 'warning');
      }
    }
    if (this._step === 2 && valid && this._data.infarkt_turi === "O'KS ST elevatsiyasiz (NSTEMI)") {
      if (!this._data.grace_bali) {
        valid = false;
        showToast(t('validation.graceRequired'), 'warning');
      }
    }
    // Step 3: vaqt mezonlari validatsiyasi
    if (this._step === 3) {
      // Shifokor telefoni — kamida 7 raqam bo'lishi kerak
      if (valid && this._data.shifokor_tel) {
        const digits = (this._data.shifokor_tel.match(/\d/g) || []).length;
        if (digits < 7) {
          valid = false;
          document.getElementById('shifokor_tel')?.classList.add('border-red-500');
          document.getElementById('shifokor_tel')?.focus();
          showToast(t('validation.doctorPhone'), 'error', 5000);
        }
      }
    }
    if (this._step === 3 && valid) {
      const now = new Date();
      const qv = (() => { try { return this._data.qabul_vaqt ? new Date(this._data.qabul_vaqt + (this._data.qabul_vaqt.includes('T') ? ':00+05:00' : '')) : null; } catch(e) { return null; } })();
      const muolaja = this._data.muolaja_turi || '';
      // O'tkazish variantlarida muolaja vaqtlari talab qilinmaydi (_isTLT/_isPCI ichida tekshiriladi)
      const isTLT = InfarktYangiPage._isTLT(muolaja);
      const isPCI = InfarktYangiPage._isPCI(muolaja);

      // TLT vaqti majburiy (TLT muolajasi tanlanganda)
      if (isTLT && !this._data.tlt_vaqt) {
        const sana = document.getElementById('tlt_sana')?.value;
        const soat = document.getElementById('tlt_soat')?.value;
        if (!sana) {
          valid = false;
          document.getElementById('tlt_sana')?.classList.add('border-red-500');
          document.getElementById('tlt_sana')?.focus();
          showToast(t('validation.tltDate'), 'error', 5000);
        } else if (!soat) {
          valid = false;
          document.getElementById('tlt_soat')?.classList.add('border-red-500');
          document.getElementById('tlt_soat')?.focus();
          showToast(t('validation.tltTime'), 'error', 5000);
        } else {
          valid = false;
          showToast(t('validation.tltDateTime'), 'error', 5000);
        }
      } else if (this._data.tlt_vaqt) {
        const tv = new Date(this._data.tlt_vaqt + ':00+05:00');
        if (tv > now) {
          valid = false;
          const el = document.getElementById('tlt_vaqt');
          if (el) { el.classList.add('border-red-500'); el.focus(); }
          showToast(t('validation.tltFuture'), 'error', 5000);
        } else if (qv && tv < qv) {
          valid = false;
          const el = document.getElementById('tlt_vaqt');
          if (el) { el.classList.add('border-red-500'); el.focus(); }
          showToast(t('validation.tltBeforeAdmission'), 'error', 5000);
        }
      }

      // PCI vaqti majburiy (PCI/KAG muolajasi tanlanganda)
      if (isPCI && !this._data.pci_vaqt) {
        const sana = document.getElementById('pci_sana')?.value;
        const soat = document.getElementById('pci_soat')?.value;
        if (!sana) {
          valid = false;
          document.getElementById('pci_sana')?.classList.add('border-red-500');
          document.getElementById('pci_sana')?.focus();
          showToast(t('validation.pciDate'), 'error', 5000);
        } else if (!soat) {
          valid = false;
          document.getElementById('pci_soat')?.classList.add('border-red-500');
          document.getElementById('pci_soat')?.focus();
          showToast(t('validation.pciTime'), 'error', 5000);
        } else {
          valid = false;
          showToast(t('validation.pciDateTime'), 'error', 5000);
        }
      } else if (this._data.pci_vaqt) {
        const pv = new Date(this._data.pci_vaqt + ':00+05:00');
        if (pv > now) {
          valid = false;
          document.getElementById('pci_sana')?.classList.add('border-red-500');
          showToast(t('validation.pciFuture'), 'error', 5000);
        } else if (qv && pv < qv) {
          valid = false;
          document.getElementById('pci_sana')?.classList.add('border-red-500');
          showToast(t('validation.pciBeforeAdmission'), 'error', 5000);
        }
      }
    }
    return valid;
  },

  prevStep() {
    if (this._step > 0) {
      this.saveCurrentStep();
      this._step--;
      this.renderStep();
    }
  },

  nextStep() {
    if (this.validateStep()) {
      this._step++;
      this.renderStep();
    }
  },

  async save() {
    if (InfarktYangiPage._saving) return;
    if (!this.validateStep()) return;
    if (this._data.infarkt_turi === "O'KS ST elevatsiyasiz (NSTEMI)" && !this._data.grace_bali) {
      showToast(t('validation.graceRequired'), 'warning', 5000);
      return;
    }
    InfarktYangiPage._saving = true;
    const btn = document.getElementById('save-btn');
    setLoading(btn, true);
    try {
      const payload = { ...this._data };
      if (payload.muassasa === 'Boshqa' && payload.boshqa_muassasa) {
        payload.muassasa = payload.boshqa_muassasa;
      }
      delete payload.boshqa_muassasa;
      // "Boshqa" muassasa — qo'lda yozilgan nom ishlatiladi
      if (payload.otkazilgan_muassasa === '__boshqa__') {
        payload.otkazilgan_muassasa = (payload.otkazilgan_boshqa || '').trim();
      }
      delete payload.otkazilgan_boshqa;
      // O'tkazish sana/soat — infarkt_qabul ustuni emas, transfer_log ga yoziladi
      const otkSana = payload.otkazish_sana, otkSoat = payload.otkazish_soat;
      delete payload.otkazish_sana; delete payload.otkazish_soat;
      if ((payload.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) {
        payload.status = 'otkazildi';
        // O'tkazish sababini muolaja matnidan ajratamiz (marshrut nazorati uchun)
        const dashIdx = payload.muolaja_turi.indexOf('—');
        if (dashIdx > -1) payload.otkazish_sababi = payload.muolaja_turi.slice(dashIdx + 1).trim();
      }
      // datetime-local qiymatlari Toshkent vaqti (UTC+5) — bazaga UTC ISO sifatida yuboramiz
      // Agar allaqachon ISO UTC bo'lsa (Z yoki +00:00) — qayta o'zgartirmaymiz
      for (const f of ['qabul_vaqt', 'tlt_vaqt', 'pci_vaqt', 'tez_yordam_kelgan_vaqt']) {
        if (!payload[f]) { payload[f] = null; continue; }
        if (!payload[f].endsWith('Z') && !payload[f].includes('+05:00')) {
          payload[f] = new Date(payload[f] + ':00+05:00').toISOString();
        } else if (payload[f].includes('+05:00')) {
          payload[f] = new Date(payload[f]).toISOString();
        }
      }

      // FIO ni normalize qil: KARIMOV JASUR → Karimov Jasur
      if (payload.fio) payload.fio = Utils.toTitleCase(payload.fio);
      if (payload.shifokor_fio) payload.shifokor_fio = Utils.toTitleCase(payload.shifokor_fio);

      // Angiografiya (KAG) talab qiladigan muolaja — yakuniy tekshiruv
      if (DB.muolajaAngioKerak(payload.muolaja_turi)) {
        const imk = await DB.getMuassasaImkoniyat(payload.muassasa).catch(() => null);
        if (imk && imk.angiografiya_bor === false) {
          showToast(t('facility.angiographySaveBlocked', { institution: payload.muassasa }), 'error', 8000);
          setLoading(btn, false);
          InfarktYangiPage._saving = false;
          return;
        }
      }

      // Duplikat tekshiruv — bir xil bemor (F.I.O + tug'ilgan yili + qabul sanasi) bazada bormi?
      const dup = await DB.checkDuplicate('infarkt_qabul', payload.fio, payload.tugilgan_yil, payload.qabul_vaqt, payload.muassasa);
      let _qabulQilindi = null;   // o'tkazilgan bemorni qabul qilyapmizmi
      if (dup?.exact) {
        // O'tkazilgan bemor boshqa muassasada qabul qilinsa — bu dublikat emas,
        // marshrutning davomi. Bloklamaymiz, tasdiq so'raymiz.
        const boshqaJoy = (dup.row.muassasa || '') !== (payload.muassasa || '');
        if (dup.otkazilgan && boshqaJoy) {
          // "Qabul kutilmoqda" dan kelgan bo'lsa — shifokor allaqachon tasdiqlagan
          const oldinTasdiq = InfarktYangiPage._manba?.kt_no === dup.row.kt_no;
          const ok = oldinTasdiq || confirm(t('duplicate.transferConfirm', {
            from: dup.row.muassasa, name: dup.row.fio, kt: dup.row.kt_no, to: payload.muassasa
          }));
          if (!ok) { setLoading(btn, false); InfarktYangiPage._saving = false; return; }
          if (!payload.yuborgan_muassasa) payload.yuborgan_muassasa = dup.row.muassasa;
          _qabulQilindi = dup.row;
        } else {
          showToast(t('duplicate.exact', { name: dup.row.fio, institution: dup.row.muassasa, kt: dup.row.kt_no }), 'error', 8000);
          setLoading(btn, false);
          InfarktYangiPage._saving = false;
          return;
        }
      }
      if (dup && !dup.exact) {
        const ok = confirm(t('duplicate.suspectedConfirm', {
          name: dup.row.fio, registry: I18n.translateText(dup.turi), kt: dup.row.kt_no
        }));
        if (!ok) { setLoading(btn, false); InfarktYangiPage._saving = false; return; }
      }

      // Reperfuziyaga nomzod bo'lib, muolaja qilinmagan bo'lsa — sababini so'raymiz.
      const nomzod = DB.reperfuziyaNomzodi('infarkt', payload);
      if (nomzod && !payload.reperfuziya_rad_sababi) {
        const sabab = await reperfuziyaSababSora(nomzod.nomi, nomzod.oyna);
        if (!sabab) { setLoading(btn, false); InfarktYangiPage._saving = false; return; }
        payload.reperfuziya_rad_sababi = sabab;
      }

      InfarktYangiPage._cdssSaqlash(payload);
      const saved = await DB.infarktQabul(payload);
      // O'tkazilgan bemor qabul qilindi — marshrutni transfer_log ga yozamiz.
      // Manba: dublikat tekshiruvidan (o'sha kuni) yoki "Qabul kutilmoqda" dan
      // (bemor ertasiga yetib kelgan bo'lsa dublikat tekshiruvi topmaydi).
      const marshrutManba = _qabulQilindi || InfarktYangiPage._manba;
      if (marshrutManba) {
        await DB.marshrutQabulYoz(marshrutManba, payload.muassasa, payload.qabul_vaqt);
        // "Qabul kutilmoqda" ro'yxatidan shu yozuvni yopamiz — ro'yxat faqat
        // shifokorning aniq amali bilan tozalanadi
        await DB.qabulTasdiqla({
          manba_kt_no: marshrutManba.kt_no,
          // Manba boshqa registrdan bo'lsa, uning identifikatori bu jadvalga tegishli emas
          manba_qabul_id: (!marshrutManba._turi || marshrutManba._turi === 'infarkt') ? (marshrutManba.id || null) : null,
          registr_turi: 'infarkt',
          qabul_muassasa: payload.muassasa,
          yangi_kt_no: payload.kt_no,
          sabab: 'qabul_qilindi'
        }).catch(() => {});
      }
      // Telegram xabar endi server tomondan yuboriladi (infarkt_qabul INSERT trigger —
      // telegram_server_notify.sql). Brauzerdan yuborsak dublikat bo'ladi.
      // Telegram.notify(saved, 'infarkt').catch(() => {});
      const isOtk = payload.status === 'otkazildi';
      if (isOtk && otkSana) {
        const tRec = {
          kt_no: payload.kt_no,
          qabul_id: saved?.id || null,
          muassasa_dan: payload.muassasa,
          muassasa_ga: payload.otkazilgan_muassasa,
          sana: otkSana,
          vaqt: otkSoat || null
        };
        // vaqt ustuni hali qo'shilmagan bo'lsa — usiz yozamiz
        await TransferLog.add(tRec).catch(() => {
          const { vaqt, ...noVaqt } = tRec;
          return TransferLog.add(noVaqt).catch(() => {});
        });
      }
      showToast(isOtk ? `✅ ${t('wizard.patientTransferredTo', {facility: I18n.facilityName(payload.otkazilgan_muassasa || t('wizard.otherInstitution'))})}` : '🎉 Bemor muvaffaqiyatli saqlandi!', 'success');
      setTimeout(() => Router.go('dashboard'), 1500);
    } catch(err) {
      showToast(err.message, 'error');
      if (err.code === 'KT_TAKEN') InfarktYangiPage.checkKt();
      setLoading(btn, false);
      InfarktYangiPage._saving = false;
    }
  }
};
