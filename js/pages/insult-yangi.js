// ==================== INSULT YANGI BEMOR SAHIFASI ====================
const InsultYangiPage = {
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
    InsultYangiPage._profile = profile;
    InsultYangiPage._saving = false;
    if (!preserveDraft) InsultYangiPage._step = 0;
    // Viloyat va muassasa profildan avtomatik to'ladi. Admin/super_admin
    // bo'lsa bo'sh qoladi — ular istalgan joyni tanlashi mumkin.
    const oziniki = profile?.role !== 'admin' && profile?.role !== 'super_admin';
    if (!preserveDraft) InsultYangiPage._data = {
      kt_no: Utils.generateKtNo(profile?.muassasa || ''),
      qabul_vaqt: Utils.formatDateInput(new Date()),
      viloyat:  oziniki ? (profile?.viloyat  || '') : '',
      muassasa: oziniki ? (profile?.muassasa || '') : '',
      fuqarolik: "O'zbekiston"
    };

    // "Qabul kutilmoqda" dan kelgan bo'lsa — shaxsiy ma'lumotlarni to'ldiramiz.
    // Tashxis, ballar va tekshiruvlar KO'CHIRILMAYDI (bu yerda qayta baholanadi).
    const manba = preserveDraft ? InsultYangiPage._manba : await InsultYangiPage._qabulManbasi();

    document.getElementById('app').innerHTML = Components.renderLayout(
      'insult-yangi', t('wizard.newStrokePatient'),
      manba ? t('wizard.incomingFromFacility', {facility: I18n.facilityName(manba.muassasa)}) : 'Bemor qabul qilish formasi',
      `<div id="insult-form-wrap"></div>`, user
    );
    Components.startClock();
    InsultYangiPage.renderStep();
  },

  // Router parametrlaridan yuboruvchi bemorni o'qib _data ni to'ldiradi
  async _qabulManbasi() {
    const p = Router._params || {};
    InsultYangiPage._manba = null;
    if (!p.qabul_kt || p.qabul_turi !== 'insult') return null;
    const src = await DB.yuborilganBemor(p.qabul_kt, 'insult', p.qabul_id).catch(() => null);
    if (!src) return null;
    const d = InsultYangiPage._data;
    // Faqat shaxsiy ma'lumotlar
    ['fio','tugilgan_sana','tugilgan_yil','jins','vazn','boy','fuqarolik',
     'yashash_viloyat','yashash_tuman','chet_el_davlati'].forEach(k => {
      if (src[k] !== null && src[k] !== undefined && src[k] !== '') d[k] = src[k];
    });
    d.murojaat_yoli     = 'Boshqa muassasadan';
    d.yuborgan_muassasa = src.muassasa || '';
    if (p.kelish_vaqt) d.qabul_vaqt = p.kelish_vaqt;
    InsultYangiPage._manba = src;
    return src;
  },

  renderStep() {
    const step = InsultYangiPage._step;
    const wrap = document.getElementById('insult-form-wrap');
    const sectionIcons = ['building-2', 'user', 'brain', 'pill'];
    const sectionTitles = [
      t('wizard.institutionDetails'),
      t('wizard.patientDetails'),
      t('wizard.clinicalDetails'),
      t('wizard.strokeTreatment')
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
              <div class="w-10 h-10 sm:w-14 sm:h-14 bg-purple-50 text-purple-600 rounded-xl sm:rounded-2xl flex items-center justify-center shadow-sm shrink-0">
                ${icon(sectionIcons[step], 24)}
              </div>
              <div>
                <p class="text-xs font-black text-purple-600 uppercase tracking-widest mb-0.5">${t('wizard.section', { current: step + 1, total: 4 })}</p>
                <h3 class="text-base sm:text-xl font-black text-slate-800 tracking-tight">${sectionTitles[step]}</h3>
              </div>
            </div>
            <div class="hidden sm:block text-right">
              <div class="text-xs font-bold text-slate-400 uppercase mb-1">${t('wizard.completion')}</div>
              <div class="w-32 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div class="h-full bg-purple-500" style="width: ${(step+1)/4*100}%"></div>
              </div>
            </div>
          </div>

          <div class="p-4 sm:p-8" id="step-body">
            ${InsultYangiPage['renderStep' + step]()}
          </div>

          <div class="p-4 sm:p-8 border-t border-slate-50 bg-slate-50/50 flex justify-between items-center gap-2">
            <button class="flex items-center gap-1 px-3 py-2 sm:px-6 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-slate-500 hover:bg-slate-100 transition-all shrink-0" onclick="InsultYangiPage.prevStep()" ${step===0?'disabled style="opacity:0"':''}>
              ${icon('arrow-left', 16)} <span class="hidden sm:inline">Orqaga</span>
            </button>
            <div class="flex gap-2 sm:gap-4">
              <button class="px-3 py-2 sm:px-6 sm:py-3 rounded-xl font-bold text-xs sm:text-sm text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition-all hidden sm:block" onclick="Router.go('dashboard')">Bekor qilish</button>
              <span id="footer-asosiy" class="flex">${InsultYangiPage._footerBtnHtml()}</span>
            </div>
          </div>
        </div>
      </div>
    `;
    initIcons();
    InsultYangiPage.cdssYangilash();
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
            <label class="flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all ${isSel ? 'border-purple-500 bg-purple-50 text-purple-700 font-medium shadow-sm' : 'border-gray-200 hover:border-purple-300 hover:bg-gray-50 text-gray-600'}">
              <input type="checkbox" name="${name}" value="${item}" class="hidden" ${isSel?'checked':''} onchange="InsultYangiPage.toggleCheckbox(this)">
              <div class="w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${isSel ? 'bg-purple-500 border-purple-500 text-white' : 'border-gray-300 bg-white'}">
                ${isSel ? icon('check', 14) : ''}
              </div>
              <span class="text-sm">${I18n.translateText(item)}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
  },

  toggleCheckbox(el) {
    const parent = el.closest('label');
    const isSel = el.checked;
    parent.className = `flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-all ${isSel ? 'border-purple-500 bg-purple-50 text-purple-700 font-medium shadow-sm' : 'border-gray-200 hover:border-purple-300 hover:bg-gray-50 text-gray-600'}`;
    const box = parent.querySelector('div');
    box.className = `w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${isSel ? 'bg-purple-500 border-purple-500 text-white' : 'border-gray-300 bg-white'}`;
    box.innerHTML = isSel ? icon('check', 14) : '';
  },

  // ============ 1-BO'LIM: Muassasa ============
  // Muassasa profilda belgilangan bo'lsa — o'zgartirib bo'lmaydi (viloyat kabi).
  // Admin va super_admin uchun ochiq qoladi.
  _muassasaQulf() {
    const p = InsultYangiPage._profile;
    if (p?.role === 'admin' || p?.role === 'super_admin') return false;
    return !!(p?.muassasa || '').trim();
  },

  renderStep0() {
    const d = InsultYangiPage._data;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        ${this.field('viloyat','Viloyat / Shahar',`<select id="viloyat" class="form-select" onchange="InsultYangiPage.onViloyatChange(this.value)" ${InsultYangiPage._profile?.role !== 'admin' && InsultYangiPage._profile?.role !== 'super_admin' ? 'disabled' : ''}><option value="">${t('select.placeholder')}</option>
          ${APP_CONFIG.VILOYATLAR.map((v,i)=>`<option value="${v}" ${d.viloyat===v?'selected':''}>${I18n.t('region.'+i)}</option>`).join('')}</select>`,true)}
        ${this.field('muassasa','Muassasa',`<select id="muassasa" class="form-select" onchange="InsultYangiPage.onMuassasaChange(this.value)" ${this._muassasaQulf() ? 'disabled' : ''}><option value="">${t('select.placeholder')}</option>${(APP_CONFIG.MUASSASALAR[d.viloyat]||[]).map(m=>`<option value="${m}" ${d.muassasa===m?'selected':''}>${I18n.facilityName(m)}</option>`).join('')}<option value="Boshqa" ${d.muassasa==='Boshqa'?'selected':''}>${t('select.other')}</option></select>`,true,
          this._muassasaQulf() ? 'Profilingizdagi ish joyi' : '')}
        <div class="col-span-1 sm:col-span-2" id="boshqa-muassasa-div" style="display:${d.muassasa==='Boshqa'?'block':'none'}">
          ${this.field('boshqa_muassasa','Boshqa muassasa nomi',`<input id="boshqa_muassasa" class="form-input" value="${d.boshqa_muassasa||''}" placeholder="${t('institution.enterName')}"/>`,true)}
        </div>
        ${this.field('kt_no','Kasallik tarixi №',`<input id="kt_no" class="form-input font-mono bg-gray-50" value="${esc(d.kt_no||'')}" onblur="InsultYangiPage.checkKt()"/><div id="kt-dup-warn" role="alert"></div>`,true,'Avtomatik yaratiladi')}
        ${this.field('qabul_vaqt','Bemorni qabul qilgan sana va vaqt',`<div class="flex gap-2">
            <input id="qabul_sana" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.qabul_vaqt?.slice(0,10)||''}" onchange="InsultYangiPage.onQabulVaqtChange()"/>
            <input id="qabul_soat" type="time" class="form-input" value="${d.qabul_vaqt?.slice(11,16)||''}" onchange="InsultYangiPage.onQabulVaqtChange()"/>
          </div>`,true)}
        <div class="col-span-1 sm:col-span-2">
          ${this.field('murojaat_yoli','Murojaat yo\'li',`<select id="murojaat_yoli" class="form-select" onchange="InsultYangiPage.onMurojaatChange(this.value)">
            ${this.selectOptions(APP_CONFIG.MUROJAAT_YOLLARI, d.murojaat_yoli||'')}</select>`,true)}
        </div>
        <div class="col-span-1 sm:col-span-2" id="yuborgan-div" style="display:${d.murojaat_yoli==='Boshqa muassasadan'?'block':'none'}">
          <div class="p-4 bg-purple-50 border border-purple-100 rounded-xl">
            <p class="text-sm text-purple-700 font-medium mb-3">Agar bemor boshqa tibbiyot muassasasidan yuborilgan bo'lsa, shu muassasa nomini yozing.</p>
            ${this.field('yuborgan_muassasa','O\'tkazilgan muassasa nomi',`<input id="yuborgan_muassasa" class="form-input" value="${d.yuborgan_muassasa||''}" placeholder="${t('institution.enterName')}"/>`,true)}
          </div>
        </div>
        <div id="tez-yordam-div" style="display:${d.murojaat_yoli==='Tez tibbiy yordam bilan'?'block':'none'}">
          ${this.field('tez_yordam_kelgan_vaqt','Tez yordam yetib keldi (vaqt)',`
            <div class="flex gap-2">
              <input id="tez_yordam_kelgan_sana" type="date" class="form-input" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.tez_yordam_kelgan_vaqt?Utils.formatDateInput(d.tez_yordam_kelgan_vaqt).slice(0,10):''}" onchange="InsultYangiPage.onTezYordamChange()"/>
              <input id="tez_yordam_kelgan_soat" type="time" class="form-input" value="${d.tez_yordam_kelgan_vaqt?Utils.formatDateInput(d.tez_yordam_kelgan_vaqt).slice(11,16):''}" onchange="InsultYangiPage.onTezYordamChange()"/>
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
    InsultYangiPage._data.tez_yordam_kelgan_vaqt = combined;
  },

  onMurojaatChange(val) {
    InsultYangiPage._data.murojaat_yoli = val;
    const yuborgan = document.getElementById('yuborgan-div');
    if (yuborgan) yuborgan.style.display = val === 'Boshqa muassasadan' ? 'block' : 'none';
    const tezYordam = document.getElementById('tez-yordam-div');
    if (tezYordam) tezYordam.style.display = val === 'Tez tibbiy yordam bilan' ? 'block' : 'none';
  },

  onMuassasaChange(val) {
    InsultYangiPage._data.muassasa = val;
    const div = document.getElementById('boshqa-muassasa-div');
    if (div) div.style.display = val === 'Boshqa' ? 'block' : 'none';
    // Muassasa tanlanganida kt_no prefiksini yangilaymiz (faqat avtomatik raqam bo'lsa)
    if (val && val !== 'Boshqa' && InsultYangiPage._data.kt_no) {
      const newKt = Utils.generateKtNo(val);
      InsultYangiPage._data.kt_no = newKt;
      const ktEl = document.getElementById('kt_no');
      if (ktEl) ktEl.value = newKt;
    }
  },

  onViloyatChange(val) {
    InsultYangiPage._data.viloyat = val;
    InsultYangiPage._data.muassasa = '';
    const sel = document.getElementById('muassasa');
    if (!sel) return;
    const list = APP_CONFIG.MUASSASALAR[val] || [];
    sel.innerHTML = `<option value="">${t('select.placeholder')}</option>` +
      list.map(m => `<option value="${m}">${I18n.facilityName(m)}</option>`).join('') +
      `<option value="Boshqa">${t('select.other')}</option>`;
    InsultYangiPage.onMuassasaChange('');
  },

  // ============ 2-BO'LIM: Bemor ============
  renderStep1() {
    const d = InsultYangiPage._data;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        <div class="col-span-1 sm:col-span-2">
          ${this.field('fio','Bemor F.I.O',`<input id="fio" class="form-input" value="${d.fio||''}" placeholder="${t('placeholder.fullName')}" oninput="InsultYangiPage.checkDuplicate(this.value)"/>`,true)}
          <div id="fio-dup-warn"></div>
        </div>
        ${this.field('tugilgan_sana','Tug\'ilgan yili',`<input id="tugilgan_sana" type="date" class="form-input" value="${d.tugilgan_sana||''}"/>`,true)}
        <div class="col-span-1 sm:col-span-2">
          ${this.field('jins','Jinsi',`
            <div class="flex gap-4 mt-1">
              <label class="flex-1 flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-colors ${d.jins==='Erkak'?'border-blue-500 bg-blue-50 text-blue-700':'border-gray-200 hover:bg-gray-50'}">
                <input type="radio" name="jins" value="Erkak" class="w-4 h-4 text-blue-600" ${d.jins==='Erkak'?'checked':''} onchange="InsultYangiPage.saveCurrentStep()">
                <span class="font-medium">Erkak</span>
              </label>
              <label class="flex-1 flex items-center gap-3 p-3 border rounded-xl cursor-pointer transition-colors ${d.jins==='Ayol'?'border-pink-500 bg-pink-50 text-pink-700':'border-gray-200 hover:bg-gray-50'}">
                <input type="radio" name="jins" value="Ayol" class="w-4 h-4 text-pink-600" ${d.jins==='Ayol'?'checked':''} onchange="InsultYangiPage.saveCurrentStep()">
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
              <button type="button" onclick="InsultYangiPage.onFuqarolikChange('O\\'zbekiston')"
                class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${(d.fuqarolik||'O\'zbekiston')==='O\'zbekiston' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-600 border-slate-200 hover:border-purple-400'}">
                🇺🇿 ${t('wizard.uzCitizen')}
              </button>
              <button type="button" onclick="InsultYangiPage.onFuqarolikChange('Chet el')"
                class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${d.fuqarolik==='Chet el' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200 hover:border-amber-400'}">
                🌍 ${t('wizard.foreignCitizen')}
              </button>
            </div>`,true)}
        </div>

        <!-- O'zbekiston: viloyat + tuman -->
        <div id="yashash-uz-div" class="col-span-1 sm:col-span-2 ${d.fuqarolik==='Chet el' ? 'hidden' : ''}">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            ${this.field('yashash_viloyat','Yashash viloyati',`<select id="yashash_viloyat" class="form-select" onchange="InsultYangiPage.onYashashViloyatChange(this.value)">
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
    const v = InsultYangiPage._data.qabul_vaqt;
    if (!v) return null;
    const iso = (v.includes('T') && !v.endsWith('Z') && !v.includes('+')) ? v + ':00+05:00' : v;
    const d = new Date(iso);
    return isNaN(d) ? null : d;
  },

  // Muolaja/tekshiruv vaqti o'zgarganda darhol tekshirish
  onVaqtChange(sanaId, soatId, label) {
    const sanaEl = document.getElementById(sanaId);
    const soatEl = document.getElementById(soatId);
    if (!sanaEl?.value || !soatEl?.value) return;
    const dt = new Date(`${sanaEl.value}T${soatEl.value}:00+05:00`);
    const qv = InsultYangiPage._qabulDate();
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
    InsultYangiPage.saveCurrentStep();
    InsultYangiPage._data.fuqarolik = val;
    if (val === 'Chet el') {
      InsultYangiPage._data.yashash_viloyat = '';
      InsultYangiPage._data.yashash_tuman = '';
    } else {
      InsultYangiPage._data.chet_el_davlati = '';
    }
    InsultYangiPage.renderStep(); // faqat joriy bosqichni qayta chizamiz
  },

  onYashashViloyatChange(val) {
    InsultYangiPage._data.yashash_viloyat = val;
    InsultYangiPage._data.yashash_tuman = '';
    const sel = document.getElementById('yashash_tuman');
    if (sel) {
      sel.innerHTML = `<option value="">${val ? 'Tanlang...' : 'Avval viloyatni tanlang'}</option>` +
        (APP_CONFIG.TUMANLAR[val]||[]).map(t=>`<option value="${t}">${t}</option>`).join('');
    }
  },

  // ============ 3-BO'LIM: Klinik ============
  renderStep2() {
    const d = InsultYangiPage._data;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
        ${this.field('simptom_vaqt','Simptomlar qachon boshlangan? (soat)',`
          <div class="flex gap-3 items-center">
            <input id="simptom_soat_raw" type="number" min="1" max="999" class="form-input w-32"
              placeholder="${t('placeholder.hour')}" value="${d._simptom_soat_raw||''}"
              oninput="InsultYangiPage.onSimptomSoat(this.value)"/>
            <div id="simptom_vaqt_label" class="text-sm font-bold px-3 py-2 rounded-lg ${d.simptom_vaqt ? (d.simptom_vaqt.includes('ko\'p') || d.simptom_vaqt.includes('ortiq') ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200') : 'text-slate-400'}">
              ${d._simptom_soat_raw ? (Number(d._simptom_soat_raw) > 24 ? t('form.over24Hours') : t('form.hoursCount', { count: d._simptom_soat_raw })) : (d.simptom_vaqt ? I18n.translateText(d.simptom_vaqt) : t('form.enterHours'))}
            </div>
          </div>
          <input id="simptom_vaqt" type="hidden" value="${d.simptom_vaqt||''}"/>
          <p class="text-xs text-slate-400 mt-1">24 soatgacha — aniq soat, 24 soatdan ko'p bo'lsa "24 soatdan ortiq" avtomatik ko'rinadi. Uyquda boshlangan bo'lsa <span class="underline cursor-pointer text-blue-500" onclick="InsultYangiPage.setSimptomUyqu()">shu yerni bosing</span>.</p>
        `,true)}
        ${this.field('nihss_qabul','NIHSS qabul paytida (0–42 ball)',`<div class="flex gap-2 items-center"><input id="nihss_qabul" type="number" min="0" max="42" class="form-input w-full bg-slate-50 cursor-not-allowed" value="${d.nihss_qabul??''}" placeholder="${t('placeholder.useCalculator')}" readonly style="pointer-events:none;opacity:0.8"/><button type="button" class="flex-shrink-0 bg-blue-100 text-blue-700 hover:bg-blue-200 px-3 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors border border-blue-200 flex items-center gap-1" onclick="Calculators.openNIHSS('nihss_qabul')">🧮 Hisoblash</button></div>
          <div id="nihss-tavsiya">${Calculators.tavsiyaHtml(Calculators.nihssTavsiya(d.nihss_qabul, d.insult_turi, d.gcs_bali), d.nihss_qabul, 'NIHSS')}</div>`,true)}
        ${this.field('gcs_bali','Glazgo shkalasi (GCS), (3-15 ball)',`<div class="flex gap-2 items-center"><input id="gcs_bali" type="number" min="3" max="15" class="form-input w-full bg-slate-50 cursor-not-allowed" value="${d.gcs_bali||''}" placeholder="${t('placeholder.useCalculator')}" readonly style="pointer-events:none;opacity:0.8"/><button type="button" class="flex-shrink-0 bg-purple-100 text-purple-700 hover:bg-purple-200 px-3 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors border border-purple-200 flex items-center gap-1" onclick="Calculators.openGCS('gcs_bali')">🧮 Hisoblash</button></div>
          <div id="gcs-tavsiya">${Calculators.tavsiyaHtml(Calculators.gcsTavsiya(d.gcs_bali), d.gcs_bali, 'Glazgo (GCS)')}</div>`,true)}
        ${this.field('birlamchi_yoki_takroriy','Birlamchi yoki takroriy?',`<select id="birlamchi_yoki_takroriy" class="form-select">
          ${this.selectOptions(APP_CONFIG.BIRLAMCHI_TAKROIRIY, d.birlamchi_yoki_takroriy||'')}</select>`,true)}
        ${this.field('mskt', t('imaging.question'), `
          <div class="flex gap-3">
            <button type="button" id="mskt-ha" onclick="InsultYangiPage.onMsktChange(&quot;Ha – o&apos;tkazildi&quot;)"
              class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${Utils.msktDone(d.mskt) ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-600 border-slate-200 hover:border-purple-400'}">
              ✅ ${t('common.yes')}
            </button>
            <button type="button" id="mskt-yoq" onclick="InsultYangiPage.onMsktChange(&quot;Yo&apos;q – boshqa sabab&quot;)"
              class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${d.mskt && !Utils.msktDone(d.mskt) ? 'bg-slate-600 text-white border-slate-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}">
              ❌ ${t('common.no')}
            </button>
          </div>
          <div id="mskt-vaqt-div" class="mt-3" style="display:${Utils.msktDone(d.mskt)?'block':'none'}">
            <div class="flex gap-2 flex-wrap">
              <div style="min-width:110px">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1" for="tasvir_turi">${t('imaging.type')} *</label>
                <select id="tasvir_turi" class="form-select w-full" onchange="InsultYangiPage.saveCurrentStep()">
                  <option value="MSKT" ${d.tasvir_turi!=='MRT'?'selected':''}>${t('imaging.ct')}</option>
                  <option value="MRT" ${d.tasvir_turi==='MRT'?'selected':''}>${t('imaging.mri')}</option>
                </select>
              </div>
              <div class="flex-1" style="min-width:130px">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1" for="kt_sana">${t('imaging.date')} *</label>
                <input id="kt_sana" type="date" class="form-input w-full" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.kt_vaqti?Utils.formatDateInput(d.kt_vaqti).slice(0,10):''}" onchange="InsultYangiPage.onVaqtChange('kt_sana','kt_soat','KT/MSKT vaqti')"/>
              </div>
              <div class="flex-1" style="min-width:110px">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1" for="kt_soat">${t('imaging.time')} *</label>
                <input id="kt_soat" type="time" class="form-input w-full" value="${d.kt_vaqti?Utils.formatDateInput(d.kt_vaqti).slice(11,16):''}" onchange="InsultYangiPage.onVaqtChange('kt_sana','kt_soat','KT/MSKT vaqti')"/>
              </div>
            </div>
            <input id="kt_vaqti" type="hidden" value="${d.kt_vaqti||''}"/>
          </div>
          <div id="tasvir-yoq-div" class="mt-3" style="display:${d.mskt && !Utils.msktDone(d.mskt)?'block':'none'}">
            <label class="block text-xs font-bold text-slate-500 uppercase mb-1" for="tasvir_yoq_sababi">${t('imaging.whyNot')} *</label>
            <select id="tasvir_yoq_sababi" class="form-select w-full" onchange="InsultYangiPage.onTasvirSabab()">
              ${this.selectOptions(APP_CONFIG.TASVIR_YOQ_SABABLARI, d.tasvir_yoq_sababi||'')}
            </select>
            <div id="yuborish-div" class="mt-3 p-3 rounded-xl" style="display:${InsultYangiPage._yuborish()?'block':'none'};background:#fff7ed;border:1px solid #fdba74">${InsultYangiPage._yuborish() ? InsultYangiPage._yuborishHtml() : ''}</div>
          </div>`, true)}
        ${this.field('insult_turi', `${t('imaging.strokeType')} <span id="tur-holat">${InsultYangiPage._turHolatHtml()}</span>`, `<select id="insult_turi" class="form-select border-purple-300 focus:border-purple-500" onchange="InsultYangiPage.saveCurrentStep();InsultYangiPage._updateAspectsVisibility();Calculators.tavsiyaniYangilash('nihss_qabul', document.getElementById('nihss_qabul')?.value)">
          ${InsultYangiPage._turOptions()}</select>
          <div id="tur-izoh" class="text-xs mt-1" style="color:#92400e;font-weight:600;display:${d.mskt && !Utils.msktDone(d.mskt)?'block':'none'}">${t('imaging.unconfirmedHint')}</div>`, true)}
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
        ${this.field('puls','Puls (qabul paytida)',`<input id="puls" type="number" min="20" max="300" class="form-input" placeholder="80" value="${d.puls||''}" oninput="this.value=this.value.replace(/[^0-9]/g,'')"/>`,true,'Zarba/daqiqa')}
      </div>
      <div class="mt-4 border-t border-dashed border-gray-200 pt-4">
        ${this.field('xavf_omillari','Xavf omillari',
          this.checkboxGroup('xavf_omillari', APP_CONFIG.XAVF_OMILLAR_INSULT, d.xavf_omillari||[]), true)}
      </div>
      <div class="mt-4 border-t border-dashed border-gray-200 pt-4">
        ${this.field('aha_bali','30 yoshdan oshgan aholi orasida serebrovaskulyar kasalliklarni erta aniqlash savolnomasi bali',`<div class="flex gap-2 items-center"><input id="aha_bali" type="number" class="form-input w-full bg-slate-50 cursor-not-allowed" value="${d.aha_bali||''}" placeholder="${t('placeholder.useCalculator')}" readonly style="pointer-events:none;opacity:0.8"/><button type="button" class="flex-shrink-0 bg-rose-100 text-rose-700 hover:bg-rose-200 px-3 py-2 rounded-lg text-sm font-bold shadow-sm transition-colors border border-rose-200 flex items-center gap-1" onclick="Calculators.openAHA('aha_bali')">🧮 Hisoblash</button></div>`,true)}
      </div>

      <!-- CDSS — klinik qarorlarni qo'llab-quvvatlash bloki (cdss.js) -->
      <div id="cdss-baholash"></div>
    `;
  },

  // CDSS blokini qayta hisoblash. Ballardan biri o'zgarganda chaqiriladi.
  // Bo'sh maydonlar 0 ga aylantirilmaydi — null holida uzatiladi (modul o'zi
  // ogohlantirish chiqaradi).
  cdssYangilash() {
    const box = document.getElementById('cdss-baholash');
    if (!box) return;
    if (typeof CDSS === 'undefined' || typeof CDSSUI === 'undefined') return;
    const kirish = InsultYangiPage._cdssKirish();
    if (!kirish) { box.innerHTML = ''; return; }
    CDSSUI.baholash(box, CDSS.insult(kirish));
  },

  // Blok uchun kirish ma'lumotlari. Klinik ma'lumot boshlanmaguncha null
  // (bo'sh formada blok chizilmaydi va tavsiya saqlanmaydi).
  _cdssKirish() {
    const d = InsultYangiPage._data || {};
    if (!d.insult_turi && !d.gcs_bali && (d.nihss_qabul ?? '') === '' && !d.mskt) return null;

    const [sys, dia] = String(d.qon_bosimi || '').split('/');
    const soatRaw = parseInt(d._simptom_soat_raw);
    const uyqu = /uyqu/i.test(d.simptom_vaqt || '');

    return {
      insult_turi: d.insult_turi || null,
      gcs:         d.gcs_bali   || null,
      nihss:       d.nihss_qabul ?? null,
      aspects:     d.mskt_angiografiya === 'Ha' ? InsultYangiPage._calcAspects(d) : null,
      mskt:        d.mskt || null,
      boshlanish_daqiqa: (!uyqu && !isNaN(soatRaw) && soatRaw > 0) ? soatRaw * 60 : null,
      uygonish:    uyqu,
      qabul_vaqt:  d.qabul_vaqt || null,
      sbp:         sys || null,
      dbp:         dia || null
    };
  },

  // Saqlash paytidagi tavsiyani yozuvga qo'shadi. Xato bo'lsa bemorni saqlashga to'sqinlik qilmaydi.
  _cdssSaqlash(payload) {
    try {
      if (typeof CDSS === 'undefined' || !CDSS.saqlashUchun) return;
      const kirish = InsultYangiPage._cdssKirish();
      if (!kirish) return;
      Object.assign(payload, DB.cdssMaydonlari(CDSS.saqlashUchun(CDSS.insult(kirish))));
    } catch (e) {
      console.warn('Klinik qaror yordamchisi natijasi saqlanmadi:', e);
    }
  },

  // ============ 4-BO'LIM: Diagnostika va Muolaja ============
  renderStep3() {
    const d = InsultYangiPage._data;
    const muolaja = d.muolaja_turi || '';
    const muolajaL = muolaja.toLowerCase();
    const showOtkazilgan = muolaja.startsWith("Boshqa muassasaga o'tkazildi");
    // O'tkazish variantlarida muolaja vaqtlari so'ralmaydi (muolaja bu yerda emas, boshqa muassasada bo'ladi)
    const showTLT = !showOtkazilgan && (muolajaL.includes('trombolizis') || muolajaL.includes('tlt'));
    const showTrombektomiya = !showOtkazilgan && (muolajaL.includes('trombektomiya') || muolajaL.includes('tromboekstraksiya') || muolajaL.includes('tromboaspiratsiya') || muolajaL.includes('kombinatsiya') || muolajaL.includes('angiografiya') || muolajaL.includes('stentlash') || muolajaL.includes('tlbap'));
    const trombektomiyaLabel = (muolajaL.includes('angiografiya') || muolajaL.includes('stentlash') || muolajaL.includes('tlbap')) && !muolajaL.includes('trombektomiya') && !muolajaL.includes('tromboekstraksiya') && !muolajaL.includes('tromboaspiratsiya') ? 'Angiografiya o\'tkazilgan vaqt (Groin time)' : 'Trombektomiya (Groin time)';
    const showMsktVaqt = Utils.msktDone(d.mskt) || (!showOtkazilgan && muolajaL.includes('mskt'));
    const isIshemik = (d.insult_turi || '') === 'Ishemik insult';
    const showAngio = showMsktVaqt && isIshemik;
    const showAspects = showAngio && d.mskt_angiografiya === 'Ha';

    return `
      <div class="grid grid-cols-1 gap-x-6">
        <!-- MSKT Angiografiya savoli — faqat MSKT o'tkazilgan + Ishemik insult -->
        <div id="mskt-angio-div" style="display:${showAngio?'block':'none'}">
          ${this.field('mskt_angiografiya','MSKT Angiografiya qilindimi?',`
            <div class="flex gap-3">
              <button type="button" id="mskt-angio-ha" onclick="InsultYangiPage.onMsktAngioChange('Ha')"
                class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${d.mskt_angiografiya==='Ha' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-400'}">
                ✅ ${t('common.yes')}
              </button>
              <button type="button" id="mskt-angio-yoq" onclick="InsultYangiPage.onMsktAngioChange('Yo\'q')"
                class="flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${d.mskt_angiografiya==='Yo\'q' ? 'bg-slate-600 text-white border-slate-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}">
                ❌ ${t('common.no')}
              </button>
            </div>`,true)}
        </div>

        <!-- ASPECTS bloki — faqat MSKT Angiografiya Ha + Ishemik insult -->
        <div id="aspects-div" style="display:${showAspects?'block':'none'}">
          ${this._renderAspects(d)}
          ${this.field('okklyuziya_segmenti','Okklyuziya segmenti (MSKT angiografiya bo\'yicha)',`
            <select id="okklyuziya_segmenti" class="form-select border-purple-300 focus:border-purple-500"
              onchange="InsultYangiPage._data.okklyuziya_segmenti=this.value;Calculators.taktikaniYangilash()">
              ${['','M1','M2','M3','M4','Okklyuziya aniqlanmadi']
                .map(s => `<option value="${s}" ${d.okklyuziya_segmenti===s?'selected':''}>${s ? I18n.translateText(s) : t('select.placeholder')}</option>`).join('')}
            </select>`,false,t('treatment.segmentHelp'))}
          <div id="taktika-tavsiya">${Calculators.tavsiyaHtml(
            Calculators.taktikaTavsiya(this._calcAspects(d), d.okklyuziya_segmenti, d.insult_turi, d.mskt_angiografiya),
            '', 'Davolash taktikasi')}</div>
        </div>

        ${this.field('muolaja_turi','Bajarilgan muolaja turi',`<select id="muolaja_turi" class="form-select border-purple-300 focus:border-purple-500" onchange="InsultYangiPage.onMuolajaChange(this.value)">
          ${this.selectOptions(APP_CONFIG.INSULT_MUOLAJALARI, muolaja)}</select>`,true)}

        <div id="trombolizis-vaqt-div" style="display:${showTLT?'block':'none'}">
          ${this.field('trombolizis_vaqti','Trombolizis (TLT) o\'tkazilgan vaqt',`
            <div class="flex gap-2">
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Sana *</label>
                <input id="trombolizis_sana" type="date" class="form-input w-full" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.trombolizis_vaqti?Utils.formatDateInput(d.trombolizis_vaqti).slice(0,10):''}" onchange="InsultYangiPage.onVaqtChange('trombolizis_sana','trombolizis_soat','Trombolizis vaqti')"/>
              </div>
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Soat * (HH:MM)</label>
                <input id="trombolizis_soat" type="time" class="form-input w-full" value="${d.trombolizis_vaqti?Utils.formatDateInput(d.trombolizis_vaqti).slice(11,16):''}" onchange="InsultYangiPage.onVaqtChange('trombolizis_sana','trombolizis_soat','Trombolizis vaqti')"/>
              </div>
            </div>`,true,'Door-to-needle mezonini hisoblash uchun')}
          <input id="trombolizis_vaqti" type="hidden" value="${d.trombolizis_vaqti||''}"/>
        </div>

        <div id="trombektomiya-vaqt-div" style="display:${showTrombektomiya?'block':'none'}">
          ${this.field('trombektomiya_vaqti', trombektomiyaLabel, `
            <div class="flex gap-2">
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Sana *</label>
                <input id="trombektomiya_sana" type="date" class="form-input w-full" max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}" value="${d.trombektomiya_vaqti?Utils.formatDateInput(d.trombektomiya_vaqti).slice(0,10):''}" onchange="InsultYangiPage.onVaqtChange('trombektomiya_sana','trombektomiya_soat','Trombektomiya vaqti')"/>
              </div>
              <div class="flex-1">
                <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Soat * (HH:MM)</label>
                <input id="trombektomiya_soat" type="time" class="form-input w-full" value="${d.trombektomiya_vaqti?Utils.formatDateInput(d.trombektomiya_vaqti).slice(11,16):''}" onchange="InsultYangiPage.onVaqtChange('trombektomiya_sana','trombektomiya_soat','Trombektomiya vaqti')"/>
              </div>
            </div>`,true,'Door-to-groin mezonini hisoblash uchun')}
          <input id="trombektomiya_vaqti" type="hidden" value="${d.trombektomiya_vaqti||''}"/>
        </div>

        <div id="otkazilgan-div" style="display:${showOtkazilgan?'block':'none'}">
          ${this.field('otkazilgan_muassasa','O\'tkazilgan muassasa nomi',`<select id="otkazilgan_muassasa" class="form-select" onchange="InsultYangiPage.onOtkazilganMuassasa(this.value)">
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
    const d = InsultYangiPage._data;
    const muassasa = document.getElementById('muassasa')?.value || d.muassasa;
    const sana = document.getElementById('qabul_sana')?.value || d.qabul_vaqt;
    if (!raqam || !muassasa || muassasa === 'Boshqa') { warn.innerHTML = ''; return; }
    const band = await DB.ktBandmi('insult', raqam, muassasa, sana);
    if (el.value.trim() !== raqam) return;   // tekshiruv davomida raqam o'zgardi
    if (!band) { warn.innerHTML = ''; return; }
    warn.innerHTML = `
      <div class="mt-2 p-3 bg-red-50 border border-red-300 rounded-xl text-sm text-red-800">
        ${esc(t('registry.ktTaken', { kt: raqam, year: DB._qabulYili(sana) || '' }))}
        <button type="button" class="underline font-semibold ml-1" data-id="${esc(band.id)}" data-kt="${esc(band.kt_no)}"
          onclick="Router.go('bemor-karta', { kt_no: this.dataset.kt, type: 'insult', id: this.dataset.id })">${esc(t('registry.openExisting'))}</button>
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
            <span class="text-amber-700">${d} sanasida yotgan</span>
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

  onSimptomSoat(val) {
    const soat = parseInt(val);
    const labelEl = document.getElementById('simptom_vaqt_label');
    const hiddenEl = document.getElementById('simptom_vaqt');
    if (!labelEl || !hiddenEl) return;
    if (!val || isNaN(soat) || soat <= 0) {
      labelEl.textContent = t(soat === 0 ? 'form.invalidZeroHours' : 'form.enterHours');
      labelEl.className = 'text-sm font-bold px-3 py-2 rounded-lg ' + (soat === 0 ? 'bg-red-50 text-red-600 border border-red-200' : 'text-slate-400');
      hiddenEl.value = '';
      InsultYangiPage._data.simptom_vaqt = '';
      InsultYangiPage._data._simptom_soat_raw = '';
      return;
    }
    InsultYangiPage._data._simptom_soat_raw = val;
    let label, isOver;
    if (soat > 24) {
      label = "24 soatdan ortiq";
      isOver = true;
    } else {
      label = `${soat} soat`;
      isOver = false;
    }
    labelEl.textContent = isOver ? t('form.over24Hours') : t('form.hoursCount', { count: soat });
    labelEl.className = `text-sm font-bold px-3 py-2 rounded-lg border ${isOver ? 'bg-red-50 text-red-600 border-red-200' : 'bg-green-50 text-green-700 border-green-200'}`;
    hiddenEl.value = label;
    InsultYangiPage._data.simptom_vaqt = label;
    InsultYangiPage.cdssYangilash();
  },

  _renderAspects(d) {
    const regions = [
      { key:'aspects_c',  label:'C',  nameKey:'aspects.region.c',  group:'ganglion' },
      { key:'aspects_l',  label:'L',  nameKey:'aspects.region.l',  group:'ganglion' },
      { key:'aspects_ic', label:'IC', nameKey:'aspects.region.ic', group:'ganglion' },
      { key:'aspects_i',  label:'I',  nameKey:'aspects.region.i',  group:'ganglion' },
      { key:'aspects_m1', label:'M1', nameKey:'aspects.region.m1', group:'ganglion' },
      { key:'aspects_m2', label:'M2', nameKey:'aspects.region.m2', group:'ganglion' },
      { key:'aspects_m3', label:'M3', nameKey:'aspects.region.m3', group:'ganglion' },
      { key:'aspects_m4', label:'M4', nameKey:'aspects.region.m4', group:'supra' },
      { key:'aspects_m5', label:'M5', nameKey:'aspects.region.m5', group:'supra' },
      { key:'aspects_m6', label:'M6', nameKey:'aspects.region.m6', group:'supra' },
    ];
    const ball = this._calcAspects(d);
    const baholandi = ball !== null;
    const faqatNormal = baholandi && ball === 10;
    const rec = !baholandi ? { key:'aspects.notAssessedHint', color:'#b45309', bg:'#fffbeb', border:'#fde68a' }
              : ball >= 8 ? { key:'aspects.rec.good', color:'#16a34a', bg:'#f0fdf4', border:'#bbf7d0' }
              : ball >= 6 ? { key:'aspects.rec.moderate', color:'#2563eb', bg:'#eff6ff', border:'#bfdbfe' }
              : ball >= 4 ? { key:'aspects.rec.risk', color:'#d97706', bg:'#fffbeb', border:'#fde68a' }
              :             { key:'aspects.rec.extensive', color:'#dc2626', bg:'#fef2f2', border:'#fecaca' };

    const mkBox = (r) => `
      <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:10px;border:1.5px solid ${d[r.key]?'#7c3aed':'#e2e8f0'};background:${d[r.key]?'#f5f3ff':'#fafafa'};cursor:pointer;transition:all 0.15s">
        <input type="checkbox" id="${r.key}" ${d[r.key]?'checked':''}
          onchange="InsultYangiPage.onAspectsChange('${r.key}',this.checked)"
          style="width:18px;height:18px;margin-top:1px;accent-color:#7c3aed;flex-shrink:0"/>
        <div>
          <div style="font-size:14px;font-weight:700;color:var(--slate-800)">${r.label} <span style="font-size:12px;font-weight:500;color:var(--text-gray)">— ${t(r.nameKey)}</span></div>
        </div>
      </label>`;

    const ganglion = regions.filter(r=>r.group==='ganglion');
    const supra    = regions.filter(r=>r.group==='supra');

    return `
      <div id="aspects-blok" style="border:2px solid #7c3aed;border-radius:16px;padding:18px 20px;background:linear-gradient(135deg,#faf5ff,#fff);margin-bottom:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <div style="font-size:15px;font-weight:800;color:#6d28d9">🧮 ${t('aspects.title')}</div>
          <div id="aspects-score-badge" style="font-size:20px;font-weight:900;padding:6px 18px;border-radius:30px;background:${rec.bg};color:${rec.color};border:2px solid ${rec.border}">
            ${baholandi ? t('calc.scoreOutOf', { score: ball, max: 10 }) : t('aspects.notAssessed')}
          </div>
        </div>

        <p style="font-size:12px;color:var(--text-gray);margin:-4px 0 12px">${t('aspects.instruction')}</p>
        <div style="margin-bottom:12px">
          <div style="font-size:12px;font-weight:800;color:#7c3aed;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px">${t('aspects.ganglionic')}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            ${ganglion.map(mkBox).join('')}
          </div>
        </div>

        <div style="margin-bottom:14px">
          <div style="font-size:12px;font-weight:800;color:#7c3aed;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px">${t('aspects.supraganglionic')}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            ${supra.map(mkBox).join('')}
          </div>
        </div>

        <div id="aspects-rec" style="padding:10px 14px;border-radius:10px;background:${rec.bg};border:1px solid ${rec.border};font-size:13px;font-weight:700;color:${rec.color}">
          ${!baholandi ? '⏳' : ball >= 8 ? '✅' : ball >= 6 ? '🔵' : ball >= 4 ? '⚠️' : '🔴'} ${t(rec.key)}
        </div>
        <button type="button" id="aspects-normal" onclick="InsultYangiPage.onAspectsNormal()"
          style="width:100%;margin-top:10px;padding:9px 12px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;border:1.5px solid ${faqatNormal ? '#16a34a' : '#cbd5e1'};background:${faqatNormal ? '#f0fdf4' : '#fff'};color:${faqatNormal ? '#15803d' : 'var(--slate-700)'}">
          ${faqatNormal ? '✅ ' : ''}${t('aspects.normalBtn')}
        </button>
        <button type="button" class="mt-3 text-xs font-bold text-purple-700 hover:text-purple-900" onclick="InsultYangiPage.resetAspects()">${t('aspects.reset')}</button>
      </div>`;
  },

  _aspectsKalitlar: ['aspects_c','aspects_l','aspects_ic','aspects_i','aspects_m1','aspects_m2','aspects_m3','aspects_m4','aspects_m5','aspects_m6'],

  // ASPECTS baholanganmi: hudud belgilangan yoki "O'zgarish yo'q, 10 ball" tanlangan
  _aspectsBaholandi(d) {
    return !!d.aspects_baholandi || this._aspectsKalitlar.some(k => d[k]);
  },

  // Baholanmagan bo'lsa null (10 ball o'z-o'zidan chiqmaydi)
  _calcAspects(d) {
    if (!this._aspectsBaholandi(d)) return null;
    return 10 - this._aspectsKalitlar.filter(k => d[k]).length;
  },

  _aspectsQaytaChiz() {
    const blok = document.getElementById('aspects-blok');
    if (blok) blok.outerHTML = InsultYangiPage._renderAspects(InsultYangiPage._data);
    Calculators.taktikaniYangilash();
    InsultYangiPage.cdssYangilash();
  },

  resetAspects() {
    InsultYangiPage._aspectsKalitlar.forEach(key => { InsultYangiPage._data[key] = false; });
    InsultYangiPage._data.aspects_baholandi = false;
    InsultYangiPage._aspectsQaytaChiz();
  },

  // "O'zgarish yo'q, 10 ball" — barcha belgilar tozalanadi, baholangan deb olinadi
  onAspectsNormal() {
    const d = InsultYangiPage._data;
    const allaqachon = d.aspects_baholandi && !InsultYangiPage._aspectsKalitlar.some(k => d[k]);
    InsultYangiPage._aspectsKalitlar.forEach(key => { d[key] = false; });
    d.aspects_baholandi = !allaqachon;
    InsultYangiPage._aspectsQaytaChiz();
  },

  onAspectsChange(key, checked) {
    const d = InsultYangiPage._data;
    d[key] = checked;
    // Hudud belgilansa baholangan; hammasi olib tashlansa qayta tasdiqlash kerak
    d.aspects_baholandi = InsultYangiPage._aspectsKalitlar.some(k => d[k]);
    InsultYangiPage._aspectsQaytaChiz();
  },

  setSimptomUyqu() {
    const label = "Uyquda boshlangan";
    const labelEl = document.getElementById('simptom_vaqt_label');
    const hiddenEl = document.getElementById('simptom_vaqt');
    const rawEl = document.getElementById('simptom_soat_raw');
    if (labelEl) { labelEl.textContent = label; labelEl.className = 'text-sm font-bold px-3 py-2 rounded-lg border bg-blue-50 text-blue-700 border-blue-200'; }
    if (hiddenEl) hiddenEl.value = label;
    if (rawEl) rawEl.value = '';
    InsultYangiPage._data.simptom_vaqt = label;
    InsultYangiPage._data._simptom_soat_raw = '';
    InsultYangiPage.cdssYangilash();
  },

  // ===== Tasvir o'tkazilmadi: "Boshqa muassasaga yuborildi" — shu bo'limning o'zida o'tkazish =====
  _yuborish() {
    const d = InsultYangiPage._data;
    return !!d.mskt && !Utils.msktDone(d.mskt) && d.tasvir_yoq_sababi === APP_CONFIG.TASVIR_YOQ_YUBORILDI;
  },
  _otkazishSabablari() {
    return APP_CONFIG.INSULT_MUOLAJALARI.filter(m => m.startsWith("Boshqa muassasaga o'tkazildi"));
  },
  _footerBtnHtml() {
    const step = InsultYangiPage._step;
    const yub = step === 2 && InsultYangiPage._yuborish();
    if (step < InsultYangiPage.STEPS.length-1 && !yub) {
      return `<button class="flex items-center gap-1 px-4 py-2 sm:px-8 sm:py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95" onclick="InsultYangiPage.nextStep()">Keyingi ${icon('arrow-right', 16)}</button>`;
    }
    const isOtk = yub || (InsultYangiPage._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi");
    return `<button class="flex items-center gap-1 px-4 py-2 sm:px-8 sm:py-3 ${isOtk ? 'bg-orange-500 hover:bg-orange-600' : 'bg-green-600 hover:bg-green-700'} text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95" id="save-btn" onclick="InsultYangiPage.save()">${icon(isOtk ? 'log-out' : 'save', 16)} ${yub ? t('referral.save') : (isOtk ? 'Chiqarish' : 'Saqlash')}</button>`;
  },
  _yuborishHtml() {
    const d = InsultYangiPage._data;
    const sabablar = InsultYangiPage._otkazishSabablari();
    return `
      <div class="text-xs font-bold mb-2" style="color:#9a3412">${t('referral.title')}</div>
      ${this.field('otkazilgan_muassasa', t('referral.facility'), `<select id="otkazilgan_muassasa" class="form-select" onchange="InsultYangiPage.onOtkazilganMuassasa(this.value)">
        <option value="">${t('institution.choose')}</option>
        ${this.getAllMuassasalar().map(m => `<option value="${esc(m)}" ${d.otkazilgan_muassasa===m?'selected':''}>${esc(I18n.facilityName(m))}</option>`).join('')}
        <option value="__boshqa__" ${d.otkazilgan_muassasa==='__boshqa__'?'selected':''}>${t('institution.otherManual')}</option>
      </select>`, true)}
      <div id="otkazilgan-boshqa-div" style="display:${d.otkazilgan_muassasa==='__boshqa__'?'block':'none'}">
        ${this.field('otkazilgan_boshqa', t('referral.facilityManual'), `<input id="otkazilgan_boshqa" class="form-input" value="${esc(d.otkazilgan_boshqa||'')}" placeholder="${t('institution.enterName')}"/>`)}
      </div>
      ${this.field('muolaja_turi', t('referral.reason'), `<select id="muolaja_turi" class="form-select" onchange="InsultYangiPage._data.muolaja_turi=this.value">
        <option value="">${t('select.placeholder')}</option>
        ${sabablar.map(m => `<option value="${esc(m)}" ${d.muolaja_turi===m?'selected':''}>${esc(I18n.translateText(m))}</option>`).join('')}
      </select>`, true)}
      ${this.field('otkazish_sana', t('referral.dateTime'), `
        <div class="grid grid-cols-2 gap-3">
          <input id="otkazish_sana" type="date" class="form-input" value="${d.otkazish_sana||''}"
            min="${(d.qabul_vaqt||'').slice(0,10)}"
            max="${new Date(Date.now()+5*3600000).toISOString().slice(0,10)}"/>
          <input id="otkazish_soat" type="time" class="form-input" value="${d.otkazish_soat||''}"/>
        </div>`, true)}
      ${this.field('shifokor_fio', t('referral.doctorName'), `<input id="shifokor_fio" class="form-input" value="${esc(d.shifokor_fio||'')}" placeholder="${t('placeholder.fullName')}"/>`, true)}
      ${this.field('shifokor_tel', t('referral.doctorPhone'), `<input id="shifokor_tel" class="form-input" value="${esc(d.shifokor_tel||'')}" placeholder="+998 90 000 00 00" type="tel"/>`, true)}
      <div class="text-xs mt-1" style="color:#9a3412;font-weight:600">${t('referral.hint')}</div>`;
  },
  // Sabab o'zgarganda: o'tkazish bloki va pastdagi tugma (Keyingi ↔ Saqlash) yangilanadi
  _yuborishYangila() {
    const d = InsultYangiPage._data;
    const yub = InsultYangiPage._yuborish();
    const div = document.getElementById('yuborish-div');
    if (div) {
      const ochiq = div.style.display !== 'none' && div.innerHTML.trim() !== '';
      if (yub && !ochiq) {
        if (!(d.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) d.muolaja_turi = '';
        div.innerHTML = InsultYangiPage._yuborishHtml(); div.style.display = 'block';
      }
      if (!yub && ochiq) {
        div.innerHTML = ''; div.style.display = 'none';
        // Shu yerda tanlangan o'tkazish ma'lumotlari bekor qilinadi
        if ((d.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) d.muolaja_turi = '';
        d.otkazilgan_muassasa = ''; d.otkazilgan_boshqa = ''; d.otkazish_sana = ''; d.otkazish_soat = '';
      }
    }
    const f = document.getElementById('footer-asosiy');
    if (f) { f.innerHTML = InsultYangiPage._footerBtnHtml(); if (typeof initIcons === 'function') initIcons(); }
  },
  onTasvirSabab() {
    InsultYangiPage.saveCurrentStep();
    InsultYangiPage._yuborishYangila();
  },

  // Insult turi: tasvir o'tkazilgan bo'lsa — tasdiqlangan, aks holda klinik taxmin
  _turHolatHtml() {
    const m = InsultYangiPage._data.mskt;
    if (!m) return '';
    return Utils.msktDone(m)
      ? `<span style="background:#dcfce7;color:#166534;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;margin-left:6px;white-space:nowrap">✓ ${t('imaging.confirmed')}</span>`
      : `<span style="background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;margin-left:6px;white-space:nowrap">! ${t('imaging.unconfirmed')}</span>`;
  },
  // Tasvirsiz bo'lsa tur nomi yonida "(tasdiqlanmagan)" ko'rsatiladi; saqlanadigan qiymat o'zgarmaydi
  _turOptions() {
    const d = InsultYangiPage._data;
    const yoq = d.mskt && !Utils.msktDone(d.mskt);
    const qosh = yoq ? ` (${t('imaging.unconfirmedSuffix')})` : '';
    return `<option value="">${t('select.placeholder')}</option>` + APP_CONFIG.INSULT_TURLARI.map(a => `<option value="${a}" ${d.insult_turi===a?'selected':''}>${I18n.translateText(a)}${qosh}</option>`).join('');
  },
  _turYangila() {
    const d = InsultYangiPage._data;
    const yoq = d.mskt && !Utils.msktDone(d.mskt);
    const sel = document.getElementById('insult_turi');
    if (sel) sel.innerHTML = InsultYangiPage._turOptions();
    const h = document.getElementById('tur-holat');
    if (h) h.innerHTML = InsultYangiPage._turHolatHtml();
    const iz = document.getElementById('tur-izoh');
    if (iz) iz.style.display = yoq ? 'block' : 'none';
    const yd = document.getElementById('tasvir-yoq-div');
    if (yd) yd.style.display = yoq ? 'block' : 'none';
    if (yoq) { d.tasvir_turi = ''; d.kt_vaqti = ''; }
    else { d.tasvir_yoq_sababi = ''; const ys = document.getElementById('tasvir_yoq_sababi'); if (ys) ys.value = ''; }
    InsultYangiPage._yuborishYangila();
  },

  onMsktChange(val) {
    InsultYangiPage.saveCurrentStep();
    InsultYangiPage._data.mskt = val;
    // MSKT "Yo'q" bosilsa angiografiya va ASPECTS ni ham tozalaymiz
    if (val !== "Ha – o'tkazildi") {
      InsultYangiPage._data.mskt_angiografiya = '';
    }
    // "Ha" tanlanganda — bemor yotgan muassasada MSKT apparati borligini tekshiramiz
    if (val === "Ha – o'tkazildi") {
      const muassasa = InsultYangiPage._data.muassasa === 'Boshqa'
        ? (InsultYangiPage._data.boshqa_muassasa || '')
        : (InsultYangiPage._data.muassasa || '');
      DB.getMuassasaImkoniyat(muassasa).then(imk => {
        if (imk && imk.mskt_bor === false && InsultYangiPage._data.tasvir_turi !== 'MRT') {
          // Muassasada MSKT apparati yo'q — tasvir faqat MRT bo'lishi mumkin
          InsultYangiPage._data.tasvir_turi = 'MRT';
          const ts = document.getElementById('tasvir_turi');
          if (ts) { ts.value = 'MRT'; const o = ts.querySelector('option[value="MSKT"]'); if (o) o.disabled = true; }
          showToast(t('imaging.noCtUseMri', { institution: muassasa }), 'warning', 9000);
        }
      });
    }
    const muolaja = (InsultYangiPage._data.muolaja_turi || '').toLowerCase();
    const show = val === "Ha – o'tkazildi";
    const div = document.getElementById('mskt-vaqt-div');
    if (div) div.style.display = show ? 'block' : 'none';
    InsultYangiPage._turYangila();
    InsultYangiPage._updateAspectsVisibility();
    Calculators.tavsiyaniYangilash('nihss_qabul', document.getElementById('nihss_qabul')?.value);
    const haBtn = document.getElementById('mskt-ha');
    const yoqBtn = document.getElementById('mskt-yoq');
    if (haBtn) haBtn.className = `flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${show ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-600 border-slate-200 hover:border-purple-400'}`;
    if (yoqBtn) yoqBtn.className = `flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${!show ? 'bg-slate-600 text-white border-slate-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}`;
    const trombDiv = document.getElementById('trombektomiya-vaqt-div');
    if (trombDiv) {
      const isTromb = muolaja.includes('trombektomiya') || muolaja.includes('tromboekstraksiya') || muolaja.includes('tromboaspiratsiya') || muolaja.includes('kombinatsiya') || muolaja.includes('angiografiya') || muolaja.includes('stentlash') || muolaja.includes('tlbap');
      trombDiv.style.display = isTromb ? 'block' : 'none';
    }
  },

  onMsktAngioChange(val) {
    InsultYangiPage._data.mskt_angiografiya = val;
    const haBtn = document.getElementById('mskt-angio-ha');
    const yoqBtn = document.getElementById('mskt-angio-yoq');
    if (haBtn) haBtn.className = `flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${val === 'Ha' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-400'}`;
    if (yoqBtn) yoqBtn.className = `flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-all ${val === "Yo'q" ? 'bg-slate-600 text-white border-slate-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}`;
    InsultYangiPage._updateAspectsVisibility();
  },

  _updateAspectsVisibility() {
    const d = InsultYangiPage._data;
    const msktOk = Utils.msktDone(d.mskt) || (d.muolaja_turi || '').toLowerCase().includes('mskt');
    const isIshemik = (d.insult_turi || '') === 'Ishemik insult';
    const angioDiv = document.getElementById('mskt-angio-div');
    const angioShow = msktOk && isIshemik;
    if (angioDiv) angioDiv.style.display = angioShow ? 'block' : 'none';
    // Angio savoli yashirilsa — javobini va ASPECTS ni tozalaymiz (eski ma'lumot saqlanib qolmasin)
    if (!angioShow && d.mskt_angiografiya) {
      d.mskt_angiografiya = '';
    }
    const show = angioShow && d.mskt_angiografiya === 'Ha';
    const aspectsDiv = document.getElementById('aspects-div');
    if (aspectsDiv) aspectsDiv.style.display = show ? 'block' : 'none';
    // ASPECTS bloki yashirilsa — barcha aspects_* belgilarini tozalaymiz
    if (!show) {
      ['aspects_c','aspects_l','aspects_ic','aspects_i','aspects_m1','aspects_m2','aspects_m3','aspects_m4','aspects_m5','aspects_m6']
        .forEach(k => { if (d[k]) d[k] = false; });
      d.aspects_baholandi = false;
    }
    InsultYangiPage.cdssYangilash();
  },

  onOtkazilganMuassasa(val) {
    InsultYangiPage._data.otkazilgan_muassasa = val;
    const div = document.getElementById('otkazilgan-boshqa-div');
    if (div) div.style.display = val === '__boshqa__' ? 'block' : 'none';
    if (val !== '__boshqa__') {
      InsultYangiPage._data.otkazilgan_boshqa = '';
      const e = document.getElementById('otkazilgan_boshqa');
      if (e) e.value = '';
    }
  },

  onMuolajaChange(val) {
    InsultYangiPage._data.muolaja_turi = val;
    const v = val.toLowerCase();
    // Angiografiya talab qiladigan muolaja — muassasada apparat borligini tekshiramiz
    if (DB.muolajaAngioKerak(val)) {
      const muassasa = InsultYangiPage._data.muassasa === 'Boshqa'
        ? (InsultYangiPage._data.boshqa_muassasa || '')
        : (InsultYangiPage._data.muassasa || '');
      DB.getMuassasaImkoniyat(muassasa).then(imk => {
        if (imk && imk.angiografiya_bor === false) {
          InsultYangiPage._data.muolaja_turi = '';
          const sel = document.getElementById('muolaja_turi');
          if (sel) sel.value = '';
          InsultYangiPage.onMuolajaChange('');
          showToast(t('facility.strokeAngioUnavailable', { institution: muassasa }), 'error', 8000);
        }
      });
    }
    const isOtk = val.startsWith("Boshqa muassasaga o'tkazildi");
    // O'tkazish variantlarida muolaja vaqtlari so'ralmaydi
    const isTLT = !isOtk && (v.includes('trombolizis') || v.includes('tlt'));
    const isTrombektomiya = !isOtk && (v.includes('trombektomiya') || v.includes('tromboekstraksiya') || v.includes('tromboaspiratsiya') || v.includes('kombinatsiya') || v.includes('angiografiya') || v.includes('stentlash') || v.includes('tlbap'));
    const isMskt = Utils.msktDone(InsultYangiPage._data.mskt) || (!isOtk && v.includes('mskt'));
    const otkazDiv = document.getElementById('otkazilgan-div');
    const tltDiv = document.getElementById('trombolizis-vaqt-div');
    const trombDiv = document.getElementById('trombektomiya-vaqt-div');
    const msktDiv = document.getElementById('mskt-vaqt-div');
    // Muolaja o'zgarganda mos kelmaydigan yashirin vaqtlarni tozalaymiz
    if (!isTLT) { InsultYangiPage._data.trombolizis_vaqti = ''; const e=document.getElementById('trombolizis_vaqti'); if(e) e.value=''; }
    if (!isTrombektomiya) { InsultYangiPage._data.trombektomiya_vaqti = ''; const e=document.getElementById('trombektomiya_vaqti'); if(e) e.value=''; }
    if (!isOtk) { InsultYangiPage._data.otkazilgan_muassasa = ''; InsultYangiPage._data.otkazish_sababi = ''; }
    if (otkazDiv) otkazDiv.style.display = isOtk ? 'block' : 'none';
    if (isOtk) InsultYangiPage.refreshOtkazMuassasa();
    if (tltDiv) tltDiv.style.display = isTLT ? 'block' : 'none';
    if (trombDiv) {
      trombDiv.style.display = isTrombektomiya ? 'block' : 'none';
      // Label ni dinamik yangilash
      const lbl = trombDiv.querySelector('label');
      if (lbl) {
        const isAngio = (v.includes('angiografiya') || v.includes('stentlash') || v.includes('tlbap')) && !v.includes('trombektomiya') && !v.includes('tromboekstraksiya') && !v.includes('tromboaspiratsiya');
        lbl.childNodes.forEach(n => { if (n.nodeType === 3) n.textContent = isAngio ? "Angiografiya o'tkazilgan vaqt (Groin time)" : 'Trombektomiya (Groin time)'; });
      }
    }
    if (msktDiv) msktDiv.style.display = isMskt ? 'block' : 'none';
    const btn = document.getElementById('save-btn');
    if (btn) {
      btn.className = `flex items-center gap-2 px-10 py-3 ${isOtk ? 'bg-orange-500 hover:bg-orange-600 shadow-orange-200' : 'bg-green-600 hover:bg-green-700 shadow-green-200'} text-white rounded-xl font-bold text-sm shadow-lg transition-all active:scale-95`;
      btn.innerHTML = `${icon(isOtk ? 'log-out' : 'save', 18)} ${isOtk ? 'Chiqarish' : 'Saqlash'}`;
      initIcons();
    }
  },

  // Muassasa ro'yxatini imkoniyat (MSKT/angiografiya) bo'yicha filtrlash.
  // RPC hali o'rnatilmagan bo'lsa yoki ro'yxat bo'sh bo'lsa — to'liq ro'yxat qoladi.
  async refreshOtkazMuassasa() {
    const sel = document.getElementById('otkazilgan_muassasa');
    if (!sel) return;
    const talab = DB.muassasaTalab(InsultYangiPage._data.muolaja_turi);
    const current = InsultYangiPage._data.otkazilgan_muassasa || '';
    let names = null;
    if (talab) {
      try {
        const list = await DB.getMuassasalarFiltered(talab, null);
        if (list.length) names = list.map(x => x.nomi);
      } catch (e) { /* jadval hali yaratilmagan — to'liq ro'yxat */ }
    }
    const filtered = !!names;
    if (!names) names = InsultYangiPage.getAllMuassasalar();
    if (current && current !== '__boshqa__' && !names.includes(current)) names = [current, ...names];
    sel.innerHTML = `<option value="">${t('institution.choose')}</option>` +
      names.map(m => `<option value="${esc(m)}" ${current === m ? 'selected' : ''}>${esc(I18n.facilityName(m))}</option>`).join('') +
      `<option value="__boshqa__" ${current === '__boshqa__' ? 'selected' : ''}>${t('institution.otherManual')}</option>`;
    const hint = document.getElementById('otkaz-hint');
    if (hint) hint.textContent = (talab && filtered)
      ? t('wizard.capableFacilitiesCount', {capability: talab === 'mskt' ? 'MSKT' : t('wizard.angiography'), count: names.length})
      : '';
  },

  saveCurrentStep() {
    const wrap = document.getElementById('step-body');
    if (!wrap) return;

    // qabul_vaqt: alohida sana + soat inputlaridan yig'ish
    const qabulSana = document.getElementById('qabul_sana')?.value;
    const qabulSoat = document.getElementById('qabul_soat')?.value;
    if (qabulSana && qabulSoat) InsultYangiPage._data.qabul_vaqt = `${qabulSana}T${qabulSoat}`;
    else if (qabulSana) InsultYangiPage._data.qabul_vaqt = qabulSana;
    else if (document.getElementById('qabul_sana')) InsultYangiPage._data.qabul_vaqt = '';


    ['viloyat','muassasa','boshqa_muassasa','kt_no','murojaat_yoli','yuborgan_muassasa',
     'tez_yordam_kelgan_vaqt',
     'fio','vazn','boy','simptom_vaqt','gcs_bali','birlamchi_yoki_takroriy','insult_turi','aha_bali','nihss_qabul','puls',
     'yashash_viloyat','yashash_tuman','chet_el_davlati',
     'mskt','tasvir_turi','tasvir_yoq_sababi','mskt_angiografiya','okklyuziya_segmenti','otkazilgan_muassasa','otkazilgan_boshqa','otkazish_sana','otkazish_soat','shifokor_fio','shifokor_tel']
    .forEach(id => {
      const el = document.getElementById(id);
      if (el) InsultYangiPage._data[id] = el.value;
    });

    // Qon bosimi — ikkita katakdan "140/90" ko'rinishida yig'amiz
    const sysEl = document.getElementById('qon_sistolik');
    const diaEl = document.getElementById('qon_diastolik');
    if (sysEl || diaEl) {
      const sys = sysEl?.value?.trim() || '';
      const dia = diaEl?.value?.trim() || '';
      InsultYangiPage._data.qon_bosimi = (sys && dia) ? `${sys}/${dia}` : '';
    }

    // ASPECTS checkboxlarini o'qish
    ['aspects_c','aspects_l','aspects_ic','aspects_i','aspects_m1','aspects_m2',
     'aspects_m3','aspects_m4','aspects_m5','aspects_m6'].forEach(k => {
      const el = document.getElementById(k);
      if (el) InsultYangiPage._data[k] = el.checked;
    });
    if (InsultYangiPage._aspectsKalitlar.some(k => InsultYangiPage._data[k])) InsultYangiPage._data.aspects_baholandi = true;

    // kt_vaqti, trombolizis_vaqti, trombektomiya_vaqti: sana + soat IKKALASI bo'lganda yig'ish
    for (const [prefix, field] of [['kt','kt_vaqti'],['trombolizis','trombolizis_vaqti'],['trombektomiya','trombektomiya_vaqti']]) {
      const sanaEl = document.getElementById(`${prefix}_sana`);
      const soatEl = document.getElementById(`${prefix}_soat`);
      if (!sanaEl) continue; // Bu qadam render qilinmagan — o'zgartirmaymiz
      const sana = sanaEl.value;
      const soat = soatEl?.value || '';
      InsultYangiPage._data[`_${prefix}_sana`] = sana;
      InsultYangiPage._data[`_${prefix}_soat`] = soat;
      if (sana && soat) {
        InsultYangiPage._data[field] = `${sana}T${soat}`;
      } else if (!sana) {
        InsultYangiPage._data[field] = '';
      }
      // sana bor, soat yo'q bo'lsa — oldingi qiymatni saqlab qolamiz (navigatsiyada yo'qolmasin)
    }

    const tugilgan = document.getElementById('tugilgan_sana');
    if (tugilgan) {
      InsultYangiPage._data.tugilgan_sana = tugilgan.value;                    // to'liq sana → tugilgan_sana ustuni
      InsultYangiPage._data.tugilgan_yil  = (tugilgan.value || '').slice(0, 4); // faqat yil → tugilgan_yil ustuni
    }

    const jinsEl = document.querySelector('input[name="jins"]:checked');
    if (jinsEl) InsultYangiPage._data.jins = jinsEl.value;

    // Muolaja turi — endi select (infarkt formasi bilan bir xil)
    const muolajaEl = document.getElementById('muolaja_turi');
    if (muolajaEl) InsultYangiPage._data.muolaja_turi = muolajaEl.value;

    ['xavf_omillari','asoratlar'].forEach(name => {
      // Faqat shu qadamda inputlar mavjud bo'lsa o'qiymiz
      if (document.querySelector(`input[name="${name}"]`)) {
        const els = document.querySelectorAll(`input[name="${name}"]:checked`);
        const key = name === 'xavf_omillari' ? 'xavf_omil' : name;
        InsultYangiPage._data[key] = Array.from(els).map(e=>e.value);
        // Render d.xavf_omillari dan o'qiydi — orqaga qaytganda belgilar yo'qolmasin
        if (name === 'xavf_omillari') InsultYangiPage._data.xavf_omillari = InsultYangiPage._data.xavf_omil;
      }
    });

    InsultYangiPage._applySemizlikAuto();
  },

  // VMI (BMI) >= 30 bo'lsa "Semizlik" xavf omilini avtomatik belgilaydi
  _applySemizlikAuto() {
    const d = InsultYangiPage._data;
    const LABEL = 'Semizlik';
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
      InsultYangiPage.toggleCheckbox(cb);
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

  // ASPECTS bloki ko'rinadimi (ishemik insult + MSKT + angiografiya Ha)
  _aspectsKerak(d) {
    const msktOk = Utils.msktDone(d.mskt) || (d.muolaja_turi || '').toLowerCase().includes('mskt');
    return msktOk && (d.insult_turi || '') === 'Ishemik insult' && d.mskt_angiografiya === 'Ha';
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
    // qon_bosimi bu ro'yxatда yo'q — sistolik/diastolik orqali alohida tekshiriladi
    // "Boshqa muassasaga yuborildi" — bemor 3-bo'limning o'zida o'tkaziladi (4-bo'lim so'ralmaydi)
    const yub = this._step === 2 && InsultYangiPage._yuborish();
    if (this._step === 2) required = ['aha_bali','simptom_vaqt','nihss_qabul','gcs_bali','birlamchi_yoki_takroriy','mskt','insult_turi','puls'];
    if (yub) {
      // 4-bo'limda avval tanlangan muolaja bo'lsa — bekor qilinadi, bu yerda faqat o'tkazish sababi tanlanadi
      if (!(this._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) this._data.muolaja_turi = '';
      this._data.trombolizis_vaqti = ''; this._data.trombektomiya_vaqti = '';
    }
    if (yub) required.push('otkazilgan_muassasa','muolaja_turi','otkazish_sana','otkazish_soat','shifokor_fio','shifokor_tel');
    if (this._step === 3) {
      required = ['muolaja_turi','shifokor_fio','shifokor_tel'];
      if ((this._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) required.push('otkazilgan_muassasa','otkazish_sana','otkazish_soat');
    }

    const errs = Utils.validate(this._data, required);
    let valid = true;
    // 4-bo'lim: MSKT angiografiya "Ha" bo'lgan ishemik insultda ASPECTS baholanishi shart
    if (this._step === 3 && this._aspectsKerak(this._data) && !this._aspectsBaholandi(this._data)) {
      valid = false;
      const blok = document.getElementById('aspects-blok');
      if (blok) { blok.style.borderColor = '#dc2626'; blok.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      showToast(t('aspects.required'), 'error', 6000);
    }
    for (const [key, msg] of Object.entries(errs)) {
      valid = false;
      const el = document.getElementById(key) || document.getElementById(key + '-group');
      if (el) el.classList.add('border', 'border-red-500', 'rounded-xl', 'err-red');
      else if (key === 'jins') showToast(t('validation.selectGender'), 'warning');
      else if (key === 'muolaja_turi') showToast(t('validation.selectTreatment'), 'warning');
      const errEl = document.getElementById('err-'+key);
      if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
    }
    // 2-bosqich: qon bosimi va xavf omillari bo'sh bo'lsa ham darhol qizil belgilaymiz
    if (this._step === 2) {
      const sysEl = document.getElementById('qon_sistolik');
      const diaEl = document.getElementById('qon_diastolik');
      if (sysEl && !sysEl.value) { valid = false; sysEl.classList.add('border-red-500', 'err-red'); }
      if (diaEl && !diaEl.value) { valid = false; diaEl.classList.add('border-red-500', 'err-red'); }
      if (!document.querySelector('input[name="xavf_omillari"]:checked')) {
        valid = false;
        const grp = document.getElementById('xavf_omillari-group');
        if (grp) grp.classList.add('border', 'border-red-500', 'rounded-xl', 'p-2', 'err-red');
        const errEl = document.getElementById('err-xavf_omillari');
        if (errEl) { errEl.textContent = t('validation.riskFactorInline'); errEl.classList.remove('hidden'); }
      }
    }
    // 3-bo'lim: tasvir (MSKT/MRT) — vaqti yoki o'tkazilmagan sababi majburiy
    if (this._step === 2 && valid) {
      const now = new Date();
      const qv = (() => { try { return this._data.qabul_vaqt ? new Date(this._data.qabul_vaqt + (this._data.qabul_vaqt.includes('T') ? ':00+05:00' : '')) : null; } catch(e) { return null; } })();
      if (Utils.msktDone(this._data.mskt)) {
        if (this._data.tasvir_turi !== 'MRT') this._data.tasvir_turi = 'MSKT';
        this._data.tasvir_yoq_sababi = '';
        const ktSana = document.getElementById('kt_sana')?.value;
        const ktSoat = document.getElementById('kt_soat')?.value;
        if (!ktSana) {
          valid = false;
          document.getElementById('kt_sana')?.classList.add('border-red-500');
          document.getElementById('kt_sana')?.focus();
          showToast(t('validation.ctDate'), 'error', 5000);
        } else if (!ktSoat) {
          valid = false;
          document.getElementById('kt_soat')?.classList.add('border-red-500');
          document.getElementById('kt_soat')?.focus();
          showToast(t('validation.ctTime'), 'error', 5000);
        } else {
          const ktDt = new Date(`${ktSana}T${ktSoat}:00+05:00`);
          if (ktDt > now) {
            valid = false;
            document.getElementById('kt_sana')?.classList.add('border-red-500');
            document.getElementById('kt_soat')?.classList.add('border-red-500');
            showToast(t('validation.ctFuture'), 'error', 5000);
          } else if (qv && ktDt < qv) {
            valid = false;
            document.getElementById('kt_sana')?.classList.add('border-red-500');
            document.getElementById('kt_soat')?.classList.add('border-red-500');
            showToast(t('validation.ctBeforeAdmission'), 'error', 6000);
          }
        }
      } else {
        // Tasvir o'tkazilmagan — vaqt va turi tozalanadi, sababi majburiy
        this._data.kt_vaqti = '';
        this._data.tasvir_turi = '';
        if (!this._data.tasvir_yoq_sababi) {
          valid = false;
          document.getElementById('tasvir_yoq_sababi')?.classList.add('border-red-500');
          showToast(t('imaging.reasonRequired'), 'error', 6000);
        }
      }
    }
    // "Boshqa" muassasa tanlanganda nomi qo'lda yozilishi shart
    if ((this._step === 3 || yub) && valid && this._data.otkazilgan_muassasa === '__boshqa__') {
      if (!(this._data.otkazilgan_boshqa || '').trim()) {
        valid = false;
        document.getElementById('otkazilgan_boshqa')?.classList.add('border-red-500', 'err-red');
        showToast(t('validation.transferInstitution'), 'error', 5000);
      }
    }
    // O'tkazish vaqti — qabuldan oldin va kelajakda bo'lishi mumkin emas
    if ((this._step === 3 || yub) && valid && (this._data.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) {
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
      InsultYangiPage._wireRedClear();
    }
    // 0 yoki noreal qiymatlar — keyingi bosqichga o'tkazmaymiz
    if (this._step === 2 && valid) {
      const nihss = parseInt(this._data.nihss_qabul);
      if (!(nihss >= 0 && nihss <= 42)) {
        valid = false;
        const el = document.getElementById('nihss_qabul');
        if (el) el.classList.add('border-red-500');
        showToast(t('validation.nihssRequired'), 'error', 6000);
      }
      const gcs = parseInt(this._data.gcs_bali);
      if (!(gcs >= 3 && gcs <= 15)) {
        valid = false;
        const el = document.getElementById('gcs_bali');
        if (el) el.classList.add('border-red-500');
        showToast(t('validation.gcsRequired'), 'error', 6000);
      }
      // GCS ≤8 (koma) bo'lsa NIHSS ong bandlari o'zi kamida 7 ball beradi
      if (gcs >= 3 && gcs <= 8 && nihss >= 0 && nihss < 7) {
        valid = false;
        document.getElementById('nihss_qabul')?.classList.add('border-red-500');
        document.getElementById('gcs_bali')?.classList.add('border-red-500');
        showToast(t('validation.gcsNihssMismatch'), 'error', 8000);
      }
      // Kalkulyatorda hamma band boshida 0 turadi — TIA bo'lmasa 0 ball tasodifan qolmaganini so'raymiz
      if (valid && nihss === 0 && !/^TIA/i.test(this._data.insult_turi || '')
          && !confirm(t('validation.nihssZeroConfirm'))) valid = false;
      if ((this._data.simptom_vaqt || '') === '0 soat') {
        valid = false;
        const el = document.getElementById('simptom_soat_raw');
        if (el) el.classList.add('border-red-500');
        showToast(t('validation.symptomZero'), 'error', 6000);
      }
      const pulsV = parseInt(this._data.puls);
      if (this._data.puls && !(pulsV >= 20 && pulsV <= 300)) {
        valid = false;
        document.getElementById('puls')?.classList.add('border-red-500', 'err-red');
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
    // F.I.O — kamida bitta harf bo'lishi kerak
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
    // Qon bosimi — sistolik va diastolik alohida tekshiriladi
    if (this._step === 2 && valid) {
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
    if (this._step === 2 && valid) {
      if (!this._data.xavf_omil || this._data.xavf_omil.length === 0) {
        valid = false;
        showToast(t('validation.riskFactor'), 'warning');
      }
    }
    // Shifokor telefoni — kamida 7 raqam
    if (this._step === 3 && valid && this._data.shifokor_tel) {
      const digits = (this._data.shifokor_tel.match(/\d/g) || []).length;
      if (digits < 7) {
        valid = false;
        document.getElementById('shifokor_tel')?.classList.add('border-red-500');
        document.getElementById('shifokor_tel')?.focus();
          showToast(t('validation.doctorPhone'), 'error', 5000);
      }
    }
    // Step 3: vaqt mezonlari validatsiyasi
    if (this._step === 3 && valid) {
      const now = new Date();
      const qv = (() => { try { return this._data.qabul_vaqt ? new Date(this._data.qabul_vaqt + (this._data.qabul_vaqt.includes('T') ? ':00+05:00' : '')) : null; } catch(e) { return null; } })();
      const muolaja = this._data.muolaja_turi || '';
      const muolajaL = muolaja.toLowerCase();
      const isOtkM = muolaja.startsWith("Boshqa muassasaga o'tkazildi");
      // O'tkazish variantlarida muolaja vaqtlari talab qilinmaydi
      const isTLT = !isOtkM && (muolajaL.includes('trombolizis') || muolajaL.includes('tlt'));
      const isTrombektomiya = !isOtkM && (muolajaL.includes('trombektomiya') || muolajaL.includes('tromboekstraksiya') || muolajaL.includes('tromboaspiratsiya') || muolajaL.includes('kombinatsiya') || muolajaL.includes('angiografiya') || muolajaL.includes('stentlash') || muolajaL.includes('tlbap'));

      // Tasvir (MSKT/MRT) va uning vaqti 3-bo'limda kiritiladi. Muolaja MSKT angiografiya bo'lsa-yu,
      // tasvir "Yo'q" deb belgilangan bo'lsa — ziddiyat.
      if (!isOtkM && muolajaL.includes('mskt') && !Utils.msktDone(this._data.mskt)) {
        valid = false;
        showToast(t('imaging.treatmentNeedsImaging'), 'error', 8000);
      }

      // Trombolizis vaqti majburiy (TLT muolajasi tanlanganda)
      if (isTLT && !this._data.trombolizis_vaqti) {
        const sana = document.getElementById('trombolizis_sana')?.value;
        const soat = document.getElementById('trombolizis_soat')?.value;
        if (!sana) {
          valid = false;
          document.getElementById('trombolizis_sana')?.classList.add('border-red-500');
          document.getElementById('trombolizis_sana')?.focus();
          showToast(t('validation.thrombolysisDate'), 'error', 5000);
        } else if (!soat) {
          valid = false;
          document.getElementById('trombolizis_soat')?.classList.add('border-red-500');
          document.getElementById('trombolizis_soat')?.focus();
          showToast(t('validation.thrombolysisTime'), 'error', 5000);
        } else { valid = false; showToast(t('validation.thrombolysisDateTime'), 'error', 5000); }
      } else if (this._data.trombolizis_vaqti) {
        const tv = new Date(this._data.trombolizis_vaqti + ':00+05:00');
        if (tv > now) {
          valid = false;
          document.getElementById('trombolizis_sana')?.classList.add('border-red-500');
          showToast(t('validation.thrombolysisFuture'), 'error', 5000);
        } else if (qv && tv < qv) {
          valid = false;
          document.getElementById('trombolizis_sana')?.classList.add('border-red-500');
          showToast(t('validation.thrombolysisBeforeAdmission'), 'error', 5000);
        }
      }

      // Trombektomiya vaqti majburiy (trombektomiya muolajasi tanlanganda)
      if (isTrombektomiya && !this._data.trombektomiya_vaqti) {
        const sana = document.getElementById('trombektomiya_sana')?.value;
        const soat = document.getElementById('trombektomiya_soat')?.value;
        if (!sana) {
          valid = false;
          document.getElementById('trombektomiya_sana')?.classList.add('border-red-500');
          document.getElementById('trombektomiya_sana')?.focus();
          showToast(t('validation.thrombectomyDate'), 'error', 5000);
        } else if (!soat) {
          valid = false;
          document.getElementById('trombektomiya_soat')?.classList.add('border-red-500');
          document.getElementById('trombektomiya_soat')?.focus();
          showToast(t('validation.thrombectomyTime'), 'error', 5000);
        } else { valid = false; showToast(t('validation.thrombectomyDateTime'), 'error', 5000); }
      } else if (this._data.trombektomiya_vaqti) {
        const trv = new Date(this._data.trombektomiya_vaqti + ':00+05:00');
        if (trv > now) {
          valid = false;
          document.getElementById('trombektomiya_sana')?.classList.add('border-red-500');
          showToast(t('validation.thrombectomyFuture'), 'error', 5000);
        } else if (qv && trv < qv) {
          valid = false;
          document.getElementById('trombektomiya_sana')?.classList.add('border-red-500');
          showToast(t('validation.thrombectomyBeforeAdmission'), 'error', 5000);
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
    if (InsultYangiPage._saving) return;
    if (!this.validateStep()) return;
    InsultYangiPage._saving = true;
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
      // O'tkazish sana/soat — insult_qabul ustuni emas, transfer_log ga yoziladi
      const otkSana = payload.otkazish_sana, otkSoat = payload.otkazish_soat;
      delete payload.otkazish_sana; delete payload.otkazish_soat;
      delete payload._simptom_soat_raw;
      // aspects_ball GENERATED ustun — bazaga yozmaymiz
      delete payload.aspects_ball;
      payload.aspects_baholandi = InsultYangiPage._aspectsBaholandi(payload);
      if ((payload.muolaja_turi || '').startsWith("Boshqa muassasaga o'tkazildi")) {
        payload.status = 'otkazildi';
      }
      // datetime-local qiymatlari Toshkent vaqti (UTC+5) — bazaga UTC ISO sifatida yuboramiz
      // Agar allaqachon ISO UTC bo'lsa (Z) — qayta o'zgartirmaymiz
      for (const f of ['qabul_vaqt', 'kt_vaqti', 'trombolizis_vaqti', 'trombektomiya_vaqti', 'tez_yordam_kelgan_vaqt']) {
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

      // MSKT "Ha" — bemor yotgan muassasada MSKT apparati borligini yakuniy tekshiruv
      payload.tasvir_turi = Utils.msktDone(payload.mskt) ? (payload.tasvir_turi === 'MRT' ? 'MRT' : 'MSKT') : null;
      payload.tasvir_yoq_sababi = Utils.msktDone(payload.mskt) ? null : (payload.tasvir_yoq_sababi || null);
      if (Utils.msktDone(payload.mskt) && payload.tasvir_turi !== 'MRT') {
        const imk = await DB.getMuassasaImkoniyat(payload.muassasa).catch(() => null);
        if (imk && imk.mskt_bor === false) {
          showToast(t('facility.msctSaveBlocked', { institution: payload.muassasa }), 'error', 8000);
          setLoading(btn, false);
          InsultYangiPage._saving = false;
          return;
        }
      }
      // Angiografiya talab qiladigan muolaja — yakuniy tekshiruv
      if (DB.muolajaAngioKerak(payload.muolaja_turi)) {
        const imk = await DB.getMuassasaImkoniyat(payload.muassasa).catch(() => null);
        if (imk && imk.angiografiya_bor === false) {
          showToast(t('facility.angiographySaveBlocked', { institution: payload.muassasa }), 'error', 8000);
          setLoading(btn, false);
          InsultYangiPage._saving = false;
          return;
        }
      }

      // Duplikat tekshiruv — bir xil bemor (F.I.O + tug'ilgan yili + qabul sanasi) bazada bormi?
      const dup = await DB.checkDuplicate('insult_qabul', payload.fio, payload.tugilgan_yil, payload.qabul_vaqt, payload.muassasa);
      let _qabulQilindi = null;   // o'tkazilgan bemorni qabul qilyapmizmi
      if (dup?.exact) {
        // O'tkazilgan bemor boshqa muassasada qabul qilinsa — bu dublikat emas,
        // marshrutning davomi. Bloklamaymiz, tasdiq so'raymiz.
        const boshqaJoy = (dup.row.muassasa || '') !== (payload.muassasa || '');
        if (dup.otkazilgan && boshqaJoy) {
          // "Qabul kutilmoqda" dan kelgan bo'lsa — shifokor allaqachon tasdiqlagan
          const oldinTasdiq = InsultYangiPage._manba?.kt_no === dup.row.kt_no;
          const ok = oldinTasdiq || confirm(t('duplicate.transferConfirm', {
            from: dup.row.muassasa, name: dup.row.fio, kt: dup.row.kt_no, to: payload.muassasa
          }));
          if (!ok) { setLoading(btn, false); InsultYangiPage._saving = false; return; }
          if (!payload.yuborgan_muassasa) payload.yuborgan_muassasa = dup.row.muassasa;
          _qabulQilindi = dup.row;
        } else {
          showToast(t('duplicate.exact', { name: dup.row.fio, institution: dup.row.muassasa, kt: dup.row.kt_no }), 'error', 8000);
          setLoading(btn, false);
          InsultYangiPage._saving = false;
          return;
        }
      }
      if (dup && !dup.exact) {
        const ok = confirm(t('duplicate.suspectedConfirm', {
          name: dup.row.fio, registry: I18n.translateText(dup.turi), kt: dup.row.kt_no
        }));
        if (!ok) { setLoading(btn, false); InsultYangiPage._saving = false; return; }
      }

      // Reperfuziyaga nomzod bo'lib, muolaja qilinmagan bo'lsa — sababini so'raymiz.
      // Maqsad: "oynada kelgan bemorga nima uchun qilinmadi" ni raqam bilan bilish.
      const nomzod = DB.reperfuziyaNomzodi('insult', payload);
      if (nomzod && !payload.reperfuziya_rad_sababi) {
        const sabab = await reperfuziyaSababSora(nomzod.nomi, nomzod.oyna);
        if (!sabab) { setLoading(btn, false); InsultYangiPage._saving = false; return; }
        payload.reperfuziya_rad_sababi = sabab;
      }

      InsultYangiPage._cdssSaqlash(payload);
      const saved = await DB.insultQabul(payload);
      // O'tkazilgan bemor qabul qilindi — marshrutni transfer_log ga yozamiz.
      // Manba: dublikat tekshiruvidan (o'sha kuni) yoki "Qabul kutilmoqda" dan
      // (bemor ertasiga yetib kelgan bo'lsa dublikat tekshiruvi topmaydi).
      const marshrutManba = _qabulQilindi || InsultYangiPage._manba;
      if (marshrutManba) {
        await DB.marshrutQabulYoz(marshrutManba, payload.muassasa, payload.qabul_vaqt);
        // "Qabul kutilmoqda" ro'yxatidan shu yozuvni yopamiz — ro'yxat faqat
        // shifokorning aniq amali bilan tozalanadi
        await DB.qabulTasdiqla({
          manba_kt_no: marshrutManba.kt_no,
          // Manba boshqa registrdan bo'lsa, uning identifikatori bu jadvalga tegishli emas
          manba_qabul_id: (!marshrutManba._turi || marshrutManba._turi === 'insult') ? (marshrutManba.id || null) : null,
          registr_turi: 'insult',
          qabul_muassasa: payload.muassasa,
          yangi_kt_no: payload.kt_no,
          sabab: 'qabul_qilindi'
        }).catch(() => {});
      }
      // Telegram xabar endi server tomondan yuboriladi (insult_qabul INSERT trigger —
      // telegram_server_notify.sql). Brauzerdan yuborsak dublikat bo'ladi.
      // Telegram.notify(saved, 'insult').catch(() => {});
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
      if (err.code === 'KT_TAKEN') InsultYangiPage.checkKt();
      setLoading(btn, false);
      InsultYangiPage._saving = false;
    }
  }
};
