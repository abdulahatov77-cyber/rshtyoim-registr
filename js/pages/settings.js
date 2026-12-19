// ==================== SOZLAMALAR SAHIFASI ====================
const SettingsPage = {

  async render() {
    const user = await Auth.getUser();
    const profile = await Profile.getCurrent();
    SettingsPage._profile = profile;
    SettingsPage._user = user;

    document.getElementById('app').innerHTML = Components.renderLayout(
      'settings', 'Sozlamalar', 'Profil va parol sozlamalari',
      `<div id="settings-inner" class="animate-fadein max-w-2xl mx-auto"></div>`,
      user
    );
    Components.startClock();
    SettingsPage.renderContent(profile, user);
  },

  renderContent(profile, user) {
    const inner = document.getElementById('settings-inner');
    if (!inner) return;
    const isRahbar = profile?.real_role === 'rahbar';

    const viloyatOptions = APP_CONFIG.VILOYATLAR.map((v, i) =>
      `<option value="${v}" ${profile?.viloyat === v ? 'selected' : ''}>${I18n.t('region.' + i)}</option>`
    ).join('');

    inner.innerHTML = `
      <!-- Profil ma'lumotlari -->
      <div class="card mb-6 border-t-4 border-t-blue-500">
        <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0">
          <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('user', 18)} Profil ma'lumotlari</h3>
        </div>
        <form id="profile-form" onsubmit="SettingsPage.saveProfile(event)" class="p-6 space-y-4">

          <div class="flex items-center gap-5 mb-6 p-4 bg-blue-50 rounded-2xl border border-blue-100">
            <div class="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center text-white text-2xl font-bold shadow-md">
              ${(profile?.fio || profile?.full_name || user?.email || 'U').charAt(0).toUpperCase()}
            </div>
            <div>
              <p class="font-bold text-gray-900">${profile?.fio || profile?.full_name || '—'}</p>
              <p class="text-sm text-gray-500">${user?.email || '—'}</p>
              <span class="inline-block mt-1 px-2 py-0.5 rounded text-xs font-bold uppercase ${isRahbar ? 'bg-amber-100 text-amber-700' : profile?.role === 'super_admin' ? 'bg-red-100 text-red-700' : profile?.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}">
                ${isRahbar ? "Rahbar (faqat ko'rish)" : profile?.role === 'super_admin' ? 'Super Administrator' : profile?.role === 'admin' ? 'Administrator' : 'Shifokor'}
              </span>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">To'liq ism (F.I.Sh)</label>
            <input type="text" id="s-fio" class="form-input"
              value="${profile?.fio || profile?.full_name || ''}"
              placeholder="${t('settings.fullNamePlaceholder')}" required />
          </div>

          <div class="form-group">
            <label class="form-label">Email (o'zgartirib bo'lmaydi)</label>
            <input type="email" class="form-input bg-gray-50 text-gray-400 cursor-not-allowed"
              value="${user?.email || ''}" disabled />
          </div>

          ${profile?.role === 'super_admin' ? '' : `
          <div class="form-group">
            <label class="form-label">Viloyat</label>
            <select id="s-viloyat" class="form-select" disabled>
              <option value="">— ${t('common.select')} —</option>
              ${viloyatOptions}
            </select>
            <p class="text-xs text-gray-400 mt-1">Viloyatni faqat Super Administrator o'zgartira oladi</p>
          </div>

          ${SettingsPage._muassasaBlok(profile)}`}

          <div class="flex justify-end pt-2">
            <button type="submit" id="save-profile-btn" class="btn btn-primary flex items-center gap-2">
              ${icon('save', 16)} Profilni saqlash
            </button>
          </div>
        </form>
      </div>

      ${isRahbar || profile?.role === 'pending' ? '' : `
      <!-- Bemor savollari Telegramga -->
      <div id="tg-shifokor-karta" class="card mb-6" style="border-top:4px solid #0ea5e9"></div>`}

      <!-- Parolni o'zgartirish -->
      <div class="card border-t-4 border-t-amber-400">
        <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0">
          <h3 class="card-title text-gray-900 flex items-center gap-2">${icon('lock', 18)} Parolni o'zgartirish</h3>
        </div>
        <form id="password-form" onsubmit="SettingsPage.changePassword(event)" class="p-6 space-y-4">

          <div class="form-group">
            <label class="form-label">Yangi parol</label>
            <div class="relative group">
              <input type="password" id="s-pass1" class="form-input pr-12"
                placeholder="${t('settings.passwordMinimumPlaceholder')}" minlength="6" required />
              <button type="button" onclick="SettingsPage.togglePwd('s-pass1', 'eye-1')"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-blue-600 transition-colors" id="eye-1">
                ${icon('eye', 18)}
              </button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Parolni tasdiqlang</label>
            <div class="relative group">
              <input type="password" id="s-pass2" class="form-input pr-12"
                placeholder="${t('settings.repeatPassword')}" minlength="6" required />
              <button type="button" onclick="SettingsPage.togglePwd('s-pass2', 'eye-2')"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-blue-600 transition-colors" id="eye-2">
                ${icon('eye', 18)}
              </button>
            </div>
          </div>

          <div id="pwd-error" class="hidden p-3 bg-red-50 border border-red-100 rounded-xl text-red-600 text-sm font-medium"></div>

          <div class="flex justify-end pt-2">
            <button type="submit" id="save-pwd-btn" class="btn btn-secondary flex items-center gap-2">
              ${icon('shield-check', 16)} Parolni o'zgartirish
            </button>
          </div>
        </form>
      </div>
    `;
    initIcons();
    SettingsPage.tgYukla();
  },

  // ===== Shifokor Telegrami: bemor savoli kelganda xabar =====
  _tg: null,        // { kod, havola, muddat } — faqat ochiq QR uchun
  _tgBand: false,   // ikki marta bosishga qarshi
  _tgTimer: null,

  _tgKarta(ichki) {
    const el = document.getElementById('tg-shifokor-karta');
    if (!el) return false;
    el.innerHTML = `
      <div class="card-header bg-gray-50 border-b border-gray-100 !mb-0">
        <h3 class="card-title text-gray-900">${t('bot.drTitle')}</h3>
      </div>
      <div class="p-6">${ichki}</div>`;
    return true;
  },

  async tgYukla() {
    if (!document.getElementById('tg-shifokor-karta')) return;
    SettingsPage._tgTozala();
    SettingsPage._tgKarta(`<p class="text-sm text-gray-400">…</p>`);
    try {
      const h = await DB.insultNazorat(null, 'tg_holat');
      SettingsPage._tgHolatChiz(h);
    } catch (e) {
      SettingsPage._tgKarta(`<p class="text-sm text-amber-700">${esc(e.message || t('bot.networkError'))}</p>
        <button class="btn btn-secondary mt-3" onclick="SettingsPage.tgYukla()">↻</button>`);
    }
  },

  _tgHolatChiz(h) {
    if (h?.ulangan) {
      SettingsPage._tgTozala();
      const sana = h.vaqt ? new Date(h.vaqt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '';
      SettingsPage._tgKarta(`
        <div class="flex items-center gap-2 text-sm text-gray-800 mb-4">
          <span style="width:10px;height:10px;border-radius:50%;background:#22c55e;display:inline-block"></span>
          <span>${t('bot.drLinked', { date: esc(sana) })}</span>
        </div>
        <button id="tg-uz-btn" class="btn btn-secondary" onclick="SettingsPage.tgUz()">${t('bot.drUnlink')}</button>`);
      return;
    }
    SettingsPage._tgKarta(`
      <p class="text-sm text-gray-600 mb-4">${t('bot.drHelp')}</p>
      <button id="tg-ulash-btn" class="btn btn-primary" onclick="SettingsPage.tgUlash()">${t('bot.drConnect')}</button>`);
  },

  async tgUlash() {
    if (SettingsPage._tgBand) return;
    SettingsPage._tgBand = true;
    const btn = document.getElementById('tg-ulash-btn');
    if (btn) setLoading(btn, true, '…');
    try {
      const r = await DB.insultNazorat(null, 'tg_kod');
      const havolaOk = /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Z0-9]{10}$/.test(r?.havola || '');
      if (!r?.kod || !havolaOk) throw new Error(t('bot.networkError'));
      SettingsPage._tg = { kod: r.kod, havola: r.havola, muddat: r.muddat };
      SettingsPage._tgKarta(`
        <p class="text-sm text-gray-600 mb-2">${t('bot.drHelp')}</p>
        <div id="tg-qr" class="flex justify-center my-3"><p class="text-sm text-gray-400">…</p></div>
        <p class="text-sm text-gray-600 text-center mb-2">${t('bot.drQrHelp')}</p>
        <div class="text-center text-sm text-gray-500 mb-3">${t('bot.qrManual')}
          <div class="font-mono text-lg font-bold text-gray-900 mt-1" style="user-select:all;letter-spacing:.08em">${esc(r.kod)}</div>
        </div>
        <p id="tg-izoh" class="text-sm text-amber-700 text-center mb-3" style="display:none"></p>
        <div class="flex flex-wrap gap-3 justify-center">
          <a class="btn btn-secondary" href="${esc(r.havola)}" target="_blank" rel="noopener">Telegram ↗</a>
          <button id="tg-tekshir-btn" class="btn btn-primary" onclick="SettingsPage.tgTekshir()">${t('bot.drCheck')}</button>
          <button class="btn btn-secondary" onclick="SettingsPage.tgYukla()">${t('common.close')}</button>
        </div>`);
      SettingsPage._tgQrChiz(r.havola);
      SettingsPage._tgKuzat(r.muddat);
    } catch (e) {
      showToast(e.message || t('bot.networkError'), 'error', 8000);
      if (btn) setLoading(btn, false);
    } finally {
      SettingsPage._tgBand = false;
    }
  },

  async _tgQrChiz(havola) {
    const joy = () => document.getElementById('tg-qr');
    try {
      const qrcode = await AssetLoader.qrcode();
      const q = qrcode(0, 'M');
      q.addData(havola);
      q.make();
      const svg = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      if (!joy() || SettingsPage._tg?.havola !== havola) return;
      joy().innerHTML = `<div style="width:200px;height:200px;border:1px solid #e5e7eb;border-radius:12px;padding:6px;background:#fff">${svg}</div>`;
    } catch (e) {
      if (joy()) joy().innerHTML = `<p class="text-sm text-amber-700">${t('bot.qrFail')}</p>`;
    }
  },

  // QR ochiq turganda har 5 soniyada holatni tekshiradi; ulansa karta o'zi yangilanadi
  _tgKuzat(muddat) {
    clearInterval(SettingsPage._tgTimer);
    const tugash = Date.parse(muddat) || (Date.now() + 15 * 60 * 1000);
    SettingsPage._tgTimer = setInterval(async () => {
      if (!document.getElementById('tg-qr')) { SettingsPage._tgTozala(); return; }
      if (Date.now() > tugash) {
        SettingsPage._tgTozala();
        SettingsPage._tgKarta(`<p class="text-sm text-amber-700 mb-3">${t('bot.drExpired')}</p>
          <button id="tg-ulash-btn" class="btn btn-primary" onclick="SettingsPage.tgUlash()">${t('bot.drConnect')}</button>`);
        return;
      }
      try {
        const h = await DB.insultNazorat(null, 'tg_holat');
        if (h?.ulangan && document.getElementById('tg-qr')) {
          showToast(t('bot.drLinkedToast'), 'success', 6000);
          SettingsPage._tgHolatChiz(h);
        }
      } catch (e) { /* keyingi urinishda */ }
    }, 5000);
  },

  _tgTozala() {
    clearInterval(SettingsPage._tgTimer);
    SettingsPage._tgTimer = null;
    SettingsPage._tg = null;
  },

  async tgTekshir() {
    const btn = document.getElementById('tg-tekshir-btn');
    if (!btn || btn.disabled) return;
    setLoading(btn, true, '…');
    try {
      const h = await DB.insultNazorat(null, 'tg_holat');
      if (h?.ulangan) {
        showToast(t('bot.drLinkedToast'), 'success', 6000);
        SettingsPage._tgHolatChiz(h);
        return;
      }
      const iz = document.getElementById('tg-izoh');
      if (iz) { iz.textContent = t('bot.drNotYet'); iz.style.display = ''; }
    } catch (e) {
      showToast(e.message || t('bot.networkError'), 'error', 8000);
    }
    if (document.getElementById('tg-tekshir-btn')) setLoading(btn, false);
  },

  async tgUz() {
    if (SettingsPage._tgBand) return;
    if (!confirm(t('bot.drUnlinkConfirm'))) return;
    SettingsPage._tgBand = true;
    const btn = document.getElementById('tg-uz-btn');
    if (btn) setLoading(btn, true, '…');
    try {
      await DB.insultNazorat(null, 'tg_uz');
      showToast(t('bot.drUnlinked'), 'success');
      SettingsPage._tgHolatChiz({ ulangan: false });
    } catch (e) {
      showToast(e.message || t('bot.networkError'), 'error', 8000);
      if (btn) setLoading(btn, false);
    } finally {
      SettingsPage._tgBand = false;
    }
  },

  // Muassasa — foydalanuvchi BIR MARTA o'zi tanlaydi, keyin qulflanadi.
  // Keyinchalik faqat Super Administrator o'zgartira oladi (baza darajasida ham).
  _muassasaBlok(profile) {
    const belgilangan = (profile?.muassasa || '').trim();
    if (belgilangan) {
      return `
        <div class="form-group">
          <label class="form-label">Muassasa</label>
          <input type="text" class="form-input bg-gray-50 text-gray-500 cursor-not-allowed"
                 value="${esc(belgilangan)}" disabled />
          <p class="text-xs text-gray-400 mt-1">
            Muassasa bir marta belgilanadi. O'zgartirish uchun Super Administratorga murojaat qiling.
          </p>
        </div>`;
    }
    const list = APP_CONFIG.MUASSASALAR[profile?.viloyat] || [];
    if (!profile?.viloyat) {
      return `
        <div class="form-group">
          <label class="form-label">Muassasa</label>
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800">
            Avval viloyatingiz belgilanishi kerak — Super Administratorga murojaat qiling.
          </div>
        </div>`;
    }
    return `
      <div class="form-group">
        <label class="form-label required">Muassasa</label>
        <div class="p-3 mb-2 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          ${icon('alert-triangle', 14)} Ish joyingizni tanlang. <b>Bir marta belgilanadi</b> —
          keyin uni faqat Super Administrator o'zgartira oladi.
          Bu tanlov "Qabul kutilmoqda" ro'yxati va hisobotlar uchun ishlatiladi.
        </div>
        <select id="s-muassasa" class="form-select">
          <option value="">— ${t('settings.institutionRequired')} —</option>
          ${list.map(m => `<option value="${esc(m)}">${esc(I18n.facilityName(m))}</option>`).join('')}
        </select>
      </div>`;
  },

  async saveProfile(e) {
    e.preventDefault();
    const fio = document.getElementById('s-fio').value.trim();
    const btn = document.getElementById('save-profile-btn');

    if (!fio) { showToast(t('settings.nameRequired'), 'warning'); return; }

    const updates = { fio, full_name: fio };

    // Muassasa faqat hali belgilanmagan bo'lsa yuboriladi
    const muaEl = document.getElementById('s-muassasa');
    if (muaEl) {
      const mua = (muaEl.value || '').trim();
      if (!mua) { showToast(t('settings.institutionRequired'), 'warning'); return; }
      const ok = confirm(t('settings.institutionConfirm', { institution: mua }));
      if (!ok) return;
      updates.muassasa = mua;
    }

    setLoading(btn, true, 'Saqlanmoqda...');
    try {
      await Profile.update(updates);
      showToast(t('settings.profileUpdated'), 'success');
      Profile._cache = {};   // muassasa o'zgargan bo'lsa keshni yangilaymiz
      const profile = await Profile.getCurrent();
      SettingsPage._profile = profile;
      if (updates.muassasa) SettingsPage.renderContent(profile, SettingsPage._user);
    } catch (err) {
      showToast(t('common.errorPrefix', { error: err.message }), 'error');
    } finally {
      setLoading(btn, false);
    }
  },

  async changePassword(e) {
    e.preventDefault();
    const p1 = document.getElementById('s-pass1').value;
    const p2 = document.getElementById('s-pass2').value;
    const btn = document.getElementById('save-pwd-btn');
    const errEl = document.getElementById('pwd-error');

    errEl.classList.add('hidden');

    if (p1.length < 6) {
      errEl.textContent = t('auth.passwordMinimum');
      errEl.classList.remove('hidden'); return;
    }
    if (p1 !== p2) {
      errEl.textContent = t('settings.passwordMismatch');
      errEl.classList.remove('hidden'); return;
    }

    setLoading(btn, true, "O'zgartirilmoqda...");
    try {
      await Auth.updatePassword(p1);
      showToast(t('settings.passwordUpdated'), 'success');
      document.getElementById('s-pass1').value = '';
      document.getElementById('s-pass2').value = '';
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      setLoading(btn, false);
    }
  },

  togglePwd(inputId, eyeId) {
    const inp = document.getElementById(inputId);
    const eye = document.getElementById(eyeId);
    const isPass = inp.type === 'password';
    inp.type = isPass ? 'text' : 'password';
    eye.innerHTML = `<i data-lucide="${isPass ? 'eye-off' : 'eye'}" style="width:18px;height:18px"></i>`;
    initIcons();
  }
};
