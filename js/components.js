// ==================== LUCIDE ICON HELPER ====================
function icon(name, size = 20, cls = '') {
  return `<i data-lucide="${name}" style="width:${size}px;height:${size}px" class="${cls}"></i>`;
}
function initIcons() {
  if (window.lucide) lucide.createIcons();
}

// Toast va matnli xabarlar boshidagi holat emojisi (⚠️ ✅ ❌ …) — toastda
// o'z ikonkasi bor, emoji takror bo'ladi va qurilmaga qarab har xil chiqadi.
function stripStatusEmoji(text) {
  return String(text ?? '').replace(/^(?:[✅❌⚠✔✖ℹ\u{1F6AB}\u{1F534}\u{1F7E2}\u{1F7E1}]️?\s*)+/u, '');
}

// ==================== MAVZU (yorug' / qorong'i) ====================
// <html data-theme> index.html dagi kichik skript tomonidan sahifa chizilishidan
// OLDIN qo'yiladi (oq "chaqnash" bo'lmasin). Standart — yorug'; tanlov
// localStorage da saqlanadi. Ranglar: css/style.css tokenlari + css/dark.css.
const Theme = {
  KEY: 'rshtyoim-theme',
  get() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; },
  set(mode) {
    document.documentElement.dataset.theme = mode;
    try { localStorage.setItem(Theme.KEY, mode); } catch (e) {}
    document.querySelectorAll('.theme-toggle').forEach(b => {
      b.setAttribute('aria-pressed', String(mode === 'dark'));
      b.setAttribute('aria-label', t(mode === 'dark' ? 'theme.light' : 'theme.dark'));
      b.title = b.getAttribute('aria-label');
    });
    Theme.refreshCharts();
  },
  toggle() { Theme.set(Theme.get() === 'dark' ? 'light' : 'dark'); },
  button() {
    const dark = Theme.get() === 'dark';
    return `<button type="button" class="icon-btn theme-toggle text-slate-500 hover:text-slate-900" aria-pressed="${dark}" aria-label="${dark ? t('theme.light') : t('theme.dark')}" title="${dark ? t('theme.light') : t('theme.dark')}" onclick="Theme.toggle()">
      <span class="ico-light">${icon('moon', 20)}</span><span class="ico-dark">${icon('sun', 20)}</span></button>`;
  },
  // Chart.js canvas CSS o'zgaruvchini o'qiy olmaydi — o'q yozuvlari, to'r
  // chiziqlari va izohlar rangini har chizishdan oldin mavzuga moslaymiz.
  _pluginInstalled: false,
  installChartPlugin() {
    if (Theme._pluginInstalled || !window.Chart) return;
    Theme._pluginInstalled = true;
    const LIGHT_TEXT = /^#(64748b|94a3b8|475569|334155|1e293b|0f172a|687588|666|666666)$/i;
    const LIGHT_GRID = /^(#(f1f5f9|e2e8f0|f8fafc|f3f4f6|e5e7eb)|rgba\(0,\s*0,\s*0,\s*0?\.\d+\))$/i;
    Chart.register({
      id: 'rshtyoimTheme',
      beforeUpdate(chart) {
        const dark = Theme.get() === 'dark';
        const o = chart.options;
        // Asl (yorug') qiymatlarni bir marta eslab qolamiz — qaytishda tiklash uchun
        if (!chart.$themeOrig) {
          chart.$themeOrig = {
            scales: Object.fromEntries(Object.entries(o.scales || {}).map(([k, s]) => [k, {
              tick: s.ticks?.color, grid: s.grid?.color, border: s.border?.color, title: s.title?.color }])),
            legend: o.plugins?.legend?.labels?.color, title: o.plugins?.title?.color
          };
        }
        const orig = chart.$themeOrig;
        const txt = v => dark && (v == null || (typeof v === 'string' && LIGHT_TEXT.test(v))) ? '#9AA7B9' : v;
        const grd = v => dark && (v == null || (typeof v === 'string' && LIGHT_GRID.test(v))) ? 'rgba(148,163,184,0.14)' : v;
        Object.entries(o.scales || {}).forEach(([k, s]) => {
          const r = orig.scales[k] || {};
          if (s.ticks) s.ticks.color = txt(r.tick);
          if (s.grid) s.grid.color = grd(r.grid);
          if (s.border) s.border.color = grd(r.border);
          if (s.title) s.title.color = txt(r.title);
        });
        if (o.plugins?.legend?.labels) o.plugins.legend.labels.color = txt(orig.legend);
        if (o.plugins?.title) o.plugins.title.color = txt(orig.title);
        // Donut bo'laklari orasidagi oq chegara qorong'i fonda "teshik" bo'lib ko'rinadi
        (chart.data?.datasets || []).forEach(ds => {
          if (ds.$origBorder === undefined) ds.$origBorder = ds.borderColor;
          if (ds.$origBorder === '#fff' || ds.$origBorder === '#ffffff' || ds.$origBorder === 'white') ds.borderColor = dark ? '#111A2B' : ds.$origBorder;
        });
      }
    });
  },
  refreshCharts() {
    if (!window.Chart) return;
    Theme.installChartPlugin();
    // Plagindan oldin yaratilgan grafiklar plaginlar ro'yxatini keshlagan — yangilaymiz
    Object.values(Chart.instances || {}).forEach(c => { try { c._plugins?.invalidate?.(); c.update('none'); } catch (e) {} });
  }
};

// ==================== EMOJI → IKONKA ====================
// Matnlarda (tarjimalar, shablonlar) ~700 ta emoji bor; ular Windows/Android/iOS
// da har xil chiqadi va ekran o'quvchida "check mark button" deb o'qiladi.
// Satrlarni o'zgartirmasdan, chizilgan DOM dagi emojini Lucide ikonkaga
// almashtiramiz. Telegram/Excel matnlari DOM ga tushmaydi — ular emoji bilan qoladi.
const Emoji = {
  MAP: {
    '⚠':'alert-triangle', '✅':'check-circle', '❌':'x-circle', '✔':'check', '✖':'x', '✕':'x',
    '📊':'bar-chart-3', '🧠':'brain', '🚑':'ambulance', '📋':'clipboard-list', '🫀':'heart-pulse',
    '❤':'heart', '🧮':'calculator', '🚫':'ban', '👤':'user', '👥':'users', '🔄':'refresh-cw',
    '➕':'plus', '🗑':'trash-2', '🛡':'shield', '🏥':'hospital', '👨':'user', '💊':'pill',
    '⏱':'timer', '⏳':'hourglass', '🕐':'clock', '⏰':'alarm-clock', '💡':'lightbulb', '❓':'help-circle',
    'ℹ':'info', '👑':'crown', '🚪':'log-out', '📤':'upload', '📥':'download', '👁':'eye',
    '🔍':'search', '📍':'map-pin', '🗺':'map', '📅':'calendar', '📆':'calendar', '📈':'trending-up',
    '📉':'trending-down', '🔒':'lock', '🔑':'key', '✏':'pencil', '📝':'file-pen', '📄':'file-text',
    '📁':'folder', '💾':'save', '🔔':'bell', '📞':'phone', '📱':'smartphone', '✉':'mail', '💬':'message-square',
    '⭐':'star', '🎯':'target', '⚡':'zap', '🔥':'flame', '🩺':'stethoscope', '💉':'syringe',
    '🧪':'flask-conical', '🩸':'droplet', '⚙':'settings', '🔧':'wrench', '🏠':'home', '🚨':'siren',
    '🔴':'●danger', '🟢':'●success', '🟡':'●warning', '🟠':'●warning', '🔵':'●info', '⚪':'●muted'
  },
  DOT: { danger:'#dc2626', success:'#16a34a', warning:'#d97706', info:'#2563eb', muted:'#687588' },
  RE: /(\p{Extended_Pictographic})️?(?:‍\p{Extended_Pictographic}️?)*\s?/u,
  _pending: false,
  _icon(ch) {
    const name = Emoji.MAP[ch];
    if (!name) return null;
    const i = document.createElement('i');
    i.setAttribute('aria-hidden', 'true');
    i.className = 'emo-ico';
    if (name.startsWith('●')) {
      i.className = 'emo-dot';
      i.style.background = Emoji.DOT[name.slice(1)];
      return i;
    }
    i.setAttribute('data-lucide', name);
    return i;
  },
  convert(root) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 3)) return;
    const host = root.nodeType === 1 ? root : root.parentElement;
    if (!host || host.closest('option,select,textarea,script,style,[contenteditable="true"]')) return;
    const nodes = [];
    if (root.nodeType === 3) nodes.push(root);
    else {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n => Emoji.RE.test(n.data) && !n.parentElement?.closest('option,select,textarea,script,style')
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
      });
      while (w.nextNode()) nodes.push(w.currentNode);
    }
    let made = false;
    for (const n of nodes) {
      if (!n.parentNode || !Emoji.RE.test(n.data)) continue;
      const frag = document.createDocumentFragment();
      let rest = n.data, m, here = false;
      while ((m = rest.match(Emoji.RE))) {
        const ico = Emoji._icon(m[1]);
        if (!ico) { frag.append(rest.slice(0, m.index + m[0].length)); rest = rest.slice(m.index + m[0].length); continue; }
        if (m.index) frag.append(rest.slice(0, m.index));
        frag.append(ico, ' ');
        rest = rest.slice(m.index + m[0].length);
        here = true;
      }
      // Faqat ro'yxatdagi emoji bo'lsa qayta yozamiz — aks holda observer
      // shu tugunni yana ko'rib, cheksiz aylanib qoladi.
      if (!here) continue;
      if (rest) frag.append(rest);
      n.parentNode.replaceChild(frag, n);
      made = true;
    }
    // <option> ichida ikonka bo'lmaydi — boshidagi emojini olib tashlaymiz
    if (root.nodeType === 1) root.querySelectorAll('option').forEach(o => {
      const clean = o.text.replace(/^(?:\p{Extended_Pictographic}️?\s*)+/u, '');
      if (clean !== o.text) o.text = clean;
    });
    if (made && !Emoji._pending && window.lucide) {
      Emoji._pending = true;
      requestAnimationFrame(() => { Emoji._pending = false; lucide.createIcons(); });
    }
  }
};

// ==================== KLAVIATURA (accessibility) ====================
// onclick li <tr>/<div>/<span> lar sichqonchasiz ochilmasdi. Ularga Tab bilan
// o'tish va Enter/Space bilan bosishni global qo'shamiz — har sahifani alohida
// o'zgartirmasdan. Fon qatlamlari va faqat stopPropagation qiluvchilar chetda.
const A11y = {
  _skip(el) {
    const h = el.getAttribute('onclick') || '';
    return el.matches('button,a,input,select,textarea,label,summary,.modal-overlay,#sidebar-overlay')
      || /^\s*event\.stopPropagation\(\);?\s*$/.test(h);
  },
  // Yorliq bor, lekin maydonga bog'lanmagan (for yo'q yoki for yashirin
  // inputga qaraydi, masalan sana + soat). Yorliqni ko'rinadigan maydonlarga
  // ulaymiz: bosilganda maydon faollashadi, ekran o'quvchi nomini aytadi.
  _uid: 0,
  labels(root) {
    const CTRL = 'input:not([type=hidden]),select,textarea';
    root.querySelectorAll('label').forEach(lab => {
      const box = lab.parentElement;
      if (!box) return;
      const target = lab.htmlFor && document.getElementById(lab.htmlFor);
      if (target && target.matches(CTRL)) return;
      if (lab.querySelector(CTRL)) return; // maydon yorliq ichida — allaqachon bog'langan
      const ctrls = [...box.querySelectorAll(CTRL)].filter(c =>
        !(c.labels && c.labels.length) && !c.hasAttribute('aria-label') && !c.hasAttribute('aria-labelledby')
        && !['checkbox', 'radio'].includes(c.type));
      // Faqat yorliq va maydon(lar)ning kichik guruhi — katta konteynerda
      // boshqa maydonlarga noto'g'ri nom berib qo'ymaslik uchun.
      if (!ctrls.length || ctrls.length > 3 || box.querySelectorAll('label').length > 1) return;
      if (ctrls.length === 1 && ctrls[0].id && !lab.htmlFor) { lab.htmlFor = ctrls[0].id; return; }
      if (!lab.id) lab.id = 'lbl-' + (++A11y._uid);
      ctrls.forEach(c => c.setAttribute('aria-labelledby', lab.id));
    });
  },
  mark(root) {
    if (!root || root.nodeType !== 1) return;
    A11y.labels(root);
    const list = root.matches('[onclick]') ? [root] : [];
    list.push(...root.querySelectorAll('[onclick]'));
    for (const el of list) {
      if (el.hasAttribute('tabindex') || A11y._skip(el)) continue;
      el.tabIndex = 0;
      if (el.tagName !== 'TR') el.setAttribute('role', 'button');
      el.classList.add('kbd-click');
    }
  },
  init() {
    Emoji.convert(document.body);
    document.addEventListener('keydown', e => {
      const el = e.target;
      if ((e.key === 'Enter' || e.key === ' ') && el?.classList?.contains('kbd-click')) {
        e.preventDefault();
        el.click();
      }
    });
    A11y.mark(document.body);
    new MutationObserver(ms => {
      for (const m of ms) for (const n of m.addedNodes) { A11y.mark(n); Emoji.convert(n); }
    }).observe(document.body, { childList: true, subtree: true });
  }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', A11y.init);
else A11y.init();

// ==================== GLOBAL HELPERS ====================
function showToast(msg, type = 'info', duration = 4000) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  try {
    if (type === 'success') Sound.success();
    else if (type === 'error') Sound.error();
    else if (type === 'warning') Sound.warning();
  } catch(e) {}
  const el = document.createElement('div');
  const icons = { success:'check-circle', error:'x-circle', warning:'alert-triangle', info:'info' };
  el.className = `toast toast-${type}`;
  let color = 'var(--color-blue)';
  if (type === 'success') color = 'var(--color-green)';
  if (type === 'error') color = 'var(--color-danger)';
  if (type === 'warning') color = '#F59E0B';
  el.style.borderLeftColor = color;
  const looksTechnical = /duplicate key|unique constraint|sqlstate|pgrst|postgrest|schema cache|jwt|fetch failed|networkerror|typeerror|undefined is not/i.test(String(msg));
  const localizedMessage = stripStatusEmoji(window.I18n
    ? (type === 'error' && looksTechnical ? I18n.friendlyError(msg) : I18n.translateText(msg))
    : msg);
  el.innerHTML = `<span style="color:${color}">${icon(icons[type]||'info', 20)}</span> <span>${esc(localizedMessage)}</span> <button type="button" class="toast-close" aria-label="${window.t ? t('common.close') : 'Yopish'}" onclick="this.parentElement.remove()">${icon('x', 16)}</button>`;
  container.appendChild(el);
  setTimeout(() => { el.style.animation = 'slideInRight 0.3s ease reverse'; setTimeout(() => el.remove(), 300); }, duration);
  initIcons();
}

function showModal({ title, body, footer, id = 'modal-main', size = 'md' }) {
  closeModal();
  let container = document.getElementById('modal-container');
  // Konteyner yo'q bo'lsa (masalan DOM qayta qurilgan bo'lsa) — yaratamiz
  if (!container) {
    container = document.createElement('div');
    container.id = 'modal-container';
    document.body.appendChild(container);
  }
  const maxW = size === 'lg' ? '720px' : size === 'sm' ? '380px' : '520px';
  container.innerHTML = `
    <div class="modal-overlay" id="${id}-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:${maxW}">
        <div class="modal-header">
          <h3 class="text-base font-bold text-slate-800">${title}</h3>
          <button onclick="closeModal()" class="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-500 text-lg font-bold">✕</button>
        </div>
        <div class="modal-body">${body}</div>
        ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
      </div>
    </div>`;
  initIcons();
}

// Reperfuziya qilinmaganda sababni so'raydigan oyna.
// Promise qaytaradi: tanlangan sabab (matn) yoki null (bekor qilindi).
function reperfuziyaSababSora(nomi, oyna) {
  return new Promise(resolve => {
    const id = 'rs-modal';
    const eski = document.getElementById(id);
    if (eski) eski.remove();
    const el = document.createElement('div');
    el.id = id;
    el.style.cssText = 'position:fixed;inset:0;z-index:9500;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px';
    el.innerHTML = `
      <div style="background:#fff;border-radius:18px;max-width:480px;width:100%;box-shadow:0 24px 60px rgba(0,0,0,.28);overflow:hidden">
        <div style="padding:16px 20px;background:#fef2f2;border-bottom:1px solid #fecaca">
          <div style="font-weight:800;color:var(--color-danger);font-size:15px">❗ ${esc(nomi)} bajarilmagan</div>
          <div style="font-size:12px;color:#7f1d1d;margin-top:3px">
            Bemor simptom boshlanganidan <b>${esc(oyna)}</b> keyin kelgan — muolaja oynasi ichida.
            Nima uchun bajarilmadi?
          </div>
        </div>
        <div style="padding:16px 20px">
          <select id="rs-sabab" class="form-select" style="width:100%">
            <option value="">— ${t('form.selectReason')} —</option>
            ${DB.REPERFUZIYA_SABABLARI.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
          </select>
          <div id="rs-izoh-div" style="display:none;margin-top:10px">
            <input id="rs-izoh" class="form-input" style="width:100%" maxlength="200" placeholder="${t('reperf.otherPlaceholder')}"/>
          </div>
          <p style="font-size:12px;color:var(--text-light);margin-top:8px">
            Bu ma'lumot respublika bo'yicha jamlanadi va reperfuziya qamrovini
            oshirish choralarini belgilashda ishlatiladi.
          </p>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;background:var(--bg-main);border-top:1px solid var(--border-light)">
          <button class="btn btn-secondary" id="rs-bekor">${t('common.cancel')}</button>
          <button class="btn btn-primary" id="rs-ok">${t('form.continueSaving')}</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const yop = v => { el.remove(); resolve(v); };
    el.querySelector('#rs-bekor').onclick = () => yop(null);
    // "Boshqa sabab" — izohsiz hech narsa aytmaydi, shuning uchun izoh majburiy
    const BOSHQA = 'Boshqa sabab';
    el.querySelector('#rs-sabab').onchange = e => {
      el.querySelector('#rs-izoh-div').style.display = e.target.value === BOSHQA ? 'block' : 'none';
      if (e.target.value === BOSHQA) el.querySelector('#rs-izoh').focus();
    };
    el.querySelector('#rs-ok').onclick = () => {
      const v = el.querySelector('#rs-sabab').value;
      if (!v) { showToast(t('validation.selectReason'), 'warning'); return; }
      if (v === BOSHQA) {
        const izoh = el.querySelector('#rs-izoh').value.replace(/\s+/g, ' ').trim();
        if (izoh.length < 5) { el.querySelector('#rs-izoh').classList.add('border-red-500'); showToast(t('reperf.otherRequired'), 'warning', 5000); return; }
        yop(`${BOSHQA}: ${izoh}`);
        return;
      }
      yop(v);
    };
  });
}

// ==================== MUASSASA O'CHIRISH / YASHIRISH OQIMI ====================
// PostgREST "funksiya topilmadi" xatosini tushunarli matnga aylantiradi —
// bu deyarli har doim SQL skript bazada bajarilmaganini bildiradi
function muassasaXatoMatni(e) {
  const m = (e && e.message) || '';
  if (/Could not find the function|schema cache|does not exist/i.test(m)) {
    return "Baza tayyor emas: Supabase SQL Editor'da muassasa_qoshish_ochirish.sql skriptini bajaring";
  }
  return m;
}

// Admin panel va "Muassasa imkoniyati" sahifasi ayni bir ro'yxatni ko'rsatadi,
// shuning uchun o'chirish mantig'i ham bitta joyda turadi — ikki ekran turlicha
// ishlab qolmasin.
//
// Muassasa bemor yozuvlariga NOMI bo'yicha bog'langan (FK yo'q). Yozuvi bor
// muassasa o'chirilsa bemorlar "bosqichsiz" qolib hisobotlar buziladi —
// shuning uchun bunday holatda o'chirish o'rniga yashirish taklif qilinadi.
//
// Qaytaradi: 'ochirildi' | 'yashirildi' | null (bekor qilindi)
async function muassasaOchirishOqimi(row) {
  if (!row || !row.id) return null;
  let u;
  try {
    u = await DB.muassasaIshlatilgan(row.nomi);
  } catch (e) { showToast(t('common.errorPrefix', { error: muassasaXatoMatni(e) }), 'error', 8000); return null; }

  const inf = u.infarkt || 0, ins = u.insult || 0;
  const otk = u.otkazilgan || 0, prof = u.profil || 0;

  if (inf + ins + otk + prof > 0) {
    const yashirilsinmi = confirm(t('institution.usedDeleteConfirm', {
      name: row.nomi, infarct: inf, stroke: ins, transfer: otk, profile: prof
    }));
    if (!yashirilsinmi) return null;
    try {
      await DB.muassasaYashir(row.id, true);
      showToast(t('institution.hidden', { name: row.nomi }), 'success');
      return 'yashirildi';
    } catch (e) { showToast(t('common.errorPrefix', { error: muassasaXatoMatni(e) }), 'error', 8000); return null; }
  }

  if (!confirm(t('institution.deleteConfirm', { name: row.nomi }))) return null;
  try {
    await DB.muassasaOchir(row.id);
    showToast(t('institution.deleted', { name: row.nomi }), 'success');
    return 'ochirildi';
  } catch (e) { showToast(t('common.errorPrefix', { error: muassasaXatoMatni(e) }), 'error', 8000); return null; }
}

// Yashirish/qaytarish. tasdiqlangan=true bo'lsa qayta so'ramaydi.
async function muassasaYashirishOqimi(row, yashir, tasdiqlangan) {
  if (!row || !row.id) return false;
  if (yashir && !tasdiqlangan && !confirm(t('institution.hideConfirm', { name: row.nomi }))) return false;
  try {
    await DB.muassasaYashir(row.id, yashir);
    showToast(yashir ? t('institution.hidden', { name: row.nomi }) : t('institution.restored', { name: row.nomi }), 'success');
    return true;
  } catch (e) { showToast(t('common.errorPrefix', { error: muassasaXatoMatni(e) }), 'error', 8000); return false; }
}

function closeModal() {
  const container = document.getElementById('modal-container');
  if (container) container.innerHTML = '';
}

function setLoading(btn, loading, text = 'Saqlanmoqda...') {
  if (!btn) return;
  if (loading) {
    btn.dataset.origText = btn.innerHTML;
    btn.innerHTML = `<span class="spinner" style="width:14px;height:14px;margin-right:6px;display:inline-block;vertical-align:middle;"></span>${text}`;
    btn.disabled = true;
  } else {
    btn.innerHTML = btn.dataset.origText || 'Saqlash';
    btn.disabled = false;
  }
}

// ==================== COMPONENTS ====================
const Components = {
  _clockInterval: null,

  // ── Sidebar ──
  renderSidebar(activePage, user) {
    const email = user?.email || '';
    // Check admin role from Profile cache (populated before renderLayout is called)
    const currentUserId = App._user?.id || user?.id;
    const cachedProfile = currentUserId ? Profile._cache[currentUserId] : null;
    const isRahbar = cachedProfile?.real_role === 'rahbar';
    const isAdmin = !isRahbar && (cachedProfile?.role === 'admin' || cachedProfile?.role === 'super_admin');
    const isSuperAdmin = !isRahbar && cachedProfile?.role === 'super_admin';
    const displayName = cachedProfile?.fio || cachedProfile?.full_name || email;
    const initials = displayName ? displayName.charAt(0).toUpperCase() : 'U';
    // UZ terminology reference retained for audit compatibility: Rahbar (faqat ko\'rish)
    const roleLabel = isRahbar     ? t('roles.rahbar')
                    : isSuperAdmin ? t('roles.super_admin')
                    : isAdmin     ? t('roles.admin')
                    :               t('roles.doctor');

    const menuItems = [
      { id: 'dashboard', label: t('nav.dashboard'), icon: 'layout-dashboard', section: t('nav.main') },
      { id: 'bemorlar', label: t('nav.patients'), icon: 'users' },
      { id: 'qabul', label: t('nav.pendingAdmission'), icon: 'ambulance' },
      { id: 'savollar', label: t('nav.questions'), icon: 'message-circle-question', badgeId: 'sidebar-savol-badge' },
      { id: 'infarkt-yangi', label: t('nav.newInfarct'), icon: 'heart-pulse', writeOnly: true },
      { id: 'insult-yangi', label: t('nav.newStroke'), icon: 'brain-circuit', writeOnly: true },

      { id: 'infarkt-reyestri', label: t('nav.infarctRegistry'), icon: 'heart', section: t('nav.registries') },
      { id: 'insult-reyestri', label: t('nav.strokeRegistry'), icon: 'brain' },

      { id: 'hisobot', label: t('nav.reports'), icon: 'file-text', section: t('nav.analytics') },
      { id: 'keng-hisobot', label: t('nav.extendedReport'), icon: 'table' },
      { id: 'harakat', label: t('nav.patientMovement'), icon: 'git-fork' },
      { id: 'marshrut', label: t('nav.route'), icon: 'route' },

      { id: 'admin', label: t('nav.users'), icon: 'user-cog', section: t('nav.system'), superOnly: true },
      { id: 'muassasa-imkoniyat', label: t('nav.facilityCapabilities'), icon: 'building-2', superOnly: true },
      { id: 'settings', label: t('common.settings'), icon: 'settings' }
    ];

    let menuHtml = '';
    let currentSection = '';

    menuItems.forEach(item => {
      // superOnly: faqat super_admin ko'ra oladi
      if (item.superOnly && !isSuperAdmin) return;
      // adminOnly: admin va super_admin ko'ra oladi (hozir ishlatilmayapti, kelajak uchun)
      if (item.adminOnly && !isAdmin) return;
      // rahbar respublika ma'lumotlarini ko'radi, lekin yangi klinik yozuv kirita olmaydi
      if (item.writeOnly && isRahbar) return;

      if (item.section && item.section !== currentSection) {
        menuHtml += `<p class="text-xs font-bold text-slate-400 uppercase tracking-widest px-6 mt-6 mb-2">${item.section}</p>`;
        currentSection = item.section;
      }
      
      const isActive = activePage === item.id;
      const activeCls = isActive ? 'bg-blue-50 text-blue-600 border-r-4 border-blue-600' : 'text-slate-600 hover:bg-slate-50';

      menuHtml += `
        <a class="flex items-center gap-3 px-6 py-3 font-medium transition-all cursor-pointer ${activeCls}" onclick="Router.go('${item.id}'); closeSidebar()">
          <span class="${isActive ? 'text-blue-600' : 'text-slate-400'}">${icon(item.icon, 20)}</span>
          <span class="text-sm">${item.label}</span>
          ${item.badgeId ? `<span id="${item.badgeId}" style="display:none;background:#ef4444;color:white;font-size:12px;font-weight:800;border-radius:999px;padding:1px 7px;margin-left:auto;line-height:16px"></span>` : ''}
        </a>
      `;
    });

    return `
      <aside class="w-64 bg-white border-r border-slate-200 flex flex-col shrink-0 h-screen overflow-hidden fixed lg:relative z-50 transition-transform -translate-x-full lg:translate-x-0" id="sidebar">
        <div class="p-6 flex items-center gap-3 shrink-0">
          <div class="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-blue-200">
            ${icon('activity', 24)}
          </div>
          <div>
            <div class="text-sm font-black text-slate-800 leading-none">INFARKT & INSULT</div>
            <div class="text-xs font-bold text-blue-600 tracking-tighter mt-1 uppercase">Reyestri platformasi</div>
          </div>
        </div>

        <nav class="flex-1 overflow-y-auto custom-scrollbar">
          ${menuHtml}
        </nav>

        <div class="p-4 border-t border-slate-100 shrink-0">
          <!-- Taklif / Muammo tugmasi -->
          <button onclick="Components.showFeedbackModal()" class="w-full mb-3 flex items-center gap-2 px-3 py-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 rounded-xl text-xs font-bold transition-all group">
            <span class="w-6 h-6 bg-amber-100 group-hover:bg-amber-200 rounded-lg flex items-center justify-center flex-shrink-0">${icon('message-circle', 14)}</span>
            <span>${t('nav.feedback')}</span>
            <span id="sidebar-unread-badge" style="display:none;background:#ef4444;color:white;font-size:12px;font-weight:800;border-radius:999px;padding:1px 6px;margin-left:auto;line-height:16px"></span>
            <span id="sidebar-reply-badge" style="display:none;background:var(--color-success);color:white;font-size:12px;font-weight:800;border-radius:999px;padding:1px 7px;margin-left:auto;line-height:16px">Javob ✓</span>
            ${icon('chevron-right', 14, 'ml-auto opacity-50')}
          </button>
          <div class="bg-slate-50 rounded-xl p-3 flex items-center gap-3 border border-slate-100">
            <div class="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-sm flex-shrink-0"
                 style="background: ${isSuperAdmin ? 'linear-gradient(135deg,#7c3aed,#4f46e5)' : isAdmin ? 'linear-gradient(135deg,#0ea5e9,#2563eb)' : '#2563eb'}">${initials}</div>
            <div class="flex-1 min-w-0">
              <p class="text-xs font-bold text-slate-800 truncate">${esc(displayName)}</p>
              <p class="text-xs font-medium text-slate-500 uppercase">${roleLabel}</p>
            </div>
            <button type="button" class="icon-btn text-slate-400 hover:text-red-500 transition-colors" aria-label="${t('common.logout')}" title="${t('common.logout')}" onclick="App.logout()">
              ${icon('log-out', 16)}
            </button>
          </div>
        </div>
      </aside>
      <div class="fixed inset-0 bg-slate-900/50 z-40 lg:hidden hidden" id="sidebar-overlay" onclick="closeSidebar()"></div>`;
  },

  // ── Topbar ──
  renderTopbar(_title, _subtitle, user) {
    const currentUserId = App._user?.id || user?.id;
    const cachedProfile = currentUserId ? Profile._cache[currentUserId] : null;
    const initials = (cachedProfile?.fio || cachedProfile?.full_name || user?.email || 'U').charAt(0).toUpperCase();
    return `
      <header class="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 shrink-0 sticky top-0 z-30">
        <div class="flex items-center gap-6 flex-1">
          <button type="button" class="icon-btn lg:hidden text-slate-500 hover:text-slate-900" aria-label="${t('common.menu')}" onclick="openSidebar()">
            ${icon('menu', 24)}
          </button>
          
          <div class="relative w-full max-w-md hidden md:block">
            <i data-lucide="search" class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input type="text" id="topbar-search" placeholder="${t('common.search')}: ID, ${t('common.fullName')}, ${t('common.phone').toLowerCase()}... (Enter)"
              class="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              onkeydown="if(event.key==='Enter'){const v=this.value.trim();if(v){Router.go('bemorlar',{search:v});this.value='';}}">
          </div>

        </div>

        <div class="flex items-center gap-3 sm:gap-4">
          ${window.I18n ? I18n.renderSwitcher(true) : ''}
          <div class="hidden sm:flex flex-col items-end mr-2">
            <span id="top-clock" class="text-sm font-black text-slate-800 tracking-wider">--:--:--</span>
            <span class="text-xs font-bold text-blue-600 uppercase">Real-time monitoring</span>
          </div>

          ${Theme.button()}
          <div class="relative" id="notif-wrapper">
            <button class="relative w-10 h-10 flex items-center justify-center text-slate-500 hover:bg-slate-50 rounded-full transition-colors" onclick="Notifications.toggle()" aria-label="${t('common.notifications')}">
              ${icon('bell', 20)}
              <span id="notif-badge" class="hidden absolute top-2 right-2 w-4 h-4 bg-red-500 text-white text-xs font-bold flex items-center justify-center rounded-full border-2 border-white">0</span>
            </button>
            <div id="notif-dropdown" class="hidden absolute right-0 top-12 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden">
              <div class="p-5 text-center text-slate-400">
                <div class="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
              </div>
            </div>
          </div>
          
          <div class="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shadow-md cursor-pointer" aria-label="${t('common.settings')}" title="${t('common.settings')}" onclick="Router.go('settings')" title="${t('common.settings')}">
            ${initials}
          </div>
        </div>
      </header>`;
  },

  getPageIcon(title) {
    title = title.toLowerCase();
    if (title.includes('dashboard')) return 'layout-dashboard';
    if (title.includes('bemor')) return 'users';
    if (title.includes('hisobot')) return 'bar-chart-3';
    if (title.includes('infarkt')) return 'heart';
    if (title.includes('insult')) return 'brain';
    return 'activity';
  },

  // ── Feedback Modal ──
  async showFeedbackModal() {
    const profile = App._profile || {};
    const sender = profile.fio || profile.full_name || profile.email || 'Noma\'lum';
    const viloyat = profile.viloyat || '—';
    const role = profile.real_role || profile.role || '—';
    const isSA = profile.role === 'super_admin' && profile.real_role !== 'rahbar';

    // Foydalanuvchi o'z xabarlarini yuklash
    let historyHtml = '';
    if (!isSA) {
      try {
        const user = App._user;
        if (user) {
          const { data } = await getSupabase()
            .from('feedback')
            .select('id,created_at,tur,xabar,javob,javob_vaqt,javob_korildi')
            .eq('sender_id', user.id)
            .order('created_at', { ascending: false })
            .limit(5);
          if (data && data.length) {
            // Javob ko'rildi deb belgilash
            const unreadIds = data.filter(r => r.javob && !r.javob_korildi).map(r => r.id);
            if (unreadIds.length) {
              getSupabase().from('feedback').update({ javob_korildi: true }).in('id', unreadIds).then(() => {
                Components._loadUnreadFeedbackBadge();
              });
            }
            const fmtDate = dt => dt ? I18n.formatDateTime(dt, { timeZone:'Asia/Tashkent' }) : '';
            const esc = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
            historyHtml = `
              <div style="border-top:1px solid var(--border);padding-top:16px;margin-top:4px">
                <p class="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">Mening xabarlarim</p>
                <div style="display:flex;flex-direction:column;gap:10px">
                  ${data.map(r => `
                    <div style="border:1px solid ${r.javob ? '#bbf7d0' : '#e2e8f0'};border-radius:12px;padding:12px;background:${r.javob ? '#f0fdf4' : '#f8fafc'}">
                      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                        <span style="font-size:12px;font-weight:700;color:var(--text-gray)">${r.tur} · ${fmtDate(r.created_at)}</span>
                        ${r.javob ? '<span style="font-size:12px;font-weight:800;background:var(--color-success);color:white;border-radius:999px;padding:2px 8px">Javob keldi ✓</span>' : '<span style="font-size:12px;font-weight:700;color:var(--text-light)">Kutilmoqda...</span>'}
                      </div>
                      <p style="font-size:13px;color:var(--text-body);margin:0 0 8px">${esc(r.xabar)}</p>
                      ${r.javob ? `<div style="background:#dcfce7;border-radius:8px;padding:8px 10px;margin-top:4px">
                        <p style="font-size:12px;font-weight:700;color:var(--color-success-dark);margin:0 0 4px">Admin javobi · ${fmtDate(r.javob_vaqt)}</p>
                        <p style="font-size:13px;color:#166534;margin:0">${esc(r.javob)}</p>
                      </div>` : ''}
                    </div>
                  `).join('')}
                </div>
              </div>`;
          }
        }
      } catch(e) { /* ignore */ }
    }

    showModal({
      title: 'Savol va takliflar yuborish',
      body: `
        <div class="space-y-4">
          <div class="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
            ${icon('info', 16, 'text-amber-600 flex-shrink-0 mt-0.5')}
            <p class="text-xs text-amber-700 font-medium">Xabaringiz platforma administratori <b>Abdulahatov M.X.</b>ga yuboriladi. Tizimdagi muammolar, takliflar yoki savollaringizni yozing.</p>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Tur</label>
            <div class="flex gap-2">
              <label class="flex items-center gap-2 cursor-pointer px-3 py-2 border border-slate-200 rounded-lg hover:border-blue-400 transition-all has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
                <input type="radio" name="fb-tur" value="Muammo" class="accent-blue-600" checked> <span class="text-sm font-medium text-slate-700">🔴 Muammo</span>
              </label>
              <label class="flex items-center gap-2 cursor-pointer px-3 py-2 border border-slate-200 rounded-lg hover:border-blue-400 transition-all has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
                <input type="radio" name="fb-tur" value="Taklif" class="accent-blue-600"> <span class="text-sm font-medium text-slate-700">💡 Taklif</span>
              </label>
              <label class="flex items-center gap-2 cursor-pointer px-3 py-2 border border-slate-200 rounded-lg hover:border-blue-400 transition-all has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
                <input type="radio" name="fb-tur" value="Savol" class="accent-blue-600"> <span class="text-sm font-medium text-slate-700">❓ Savol</span>
              </label>
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Xabar</label>
            <textarea id="fb-text" rows="4" placeholder="${t('feedback.placeholder')}"
              class="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"></textarea>
          </div>
          <p class="text-xs text-slate-400">Yuboruvchi: <b>${sender}</b> · ${viloyat} · ${role}</p>
          ${historyHtml}
        </div>
      `,
      footer: `
        <button onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold transition-all">Bekor qilish</button>
        <button id="fb-send-btn" onclick="Components.sendFeedback()" class="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold transition-all flex items-center gap-2">
          ${icon('send', 16)} Yuborish
        </button>
      `
    });
  },

  async sendFeedback() {
    const text = document.getElementById('fb-text')?.value?.trim();
    const tur = document.querySelector('input[name="fb-tur"]:checked')?.value || 'Muammo';
    if (!text) { showToast(t('feedback.required'), 'warning'); return; }

    const btn = document.getElementById('fb-send-btn');
    setLoading(btn, true, 'Yuborilmoqda...');

    try {
      const profile = App._profile || {};
      const user = await Auth.getUser();
      const { error } = await getSupabase().from('feedback').insert({
        sender_id:    user?.id || null,
        sender_name:  profile.fio || profile.full_name || profile.email || 'Noma\'lum',
        sender_email: profile.email || user?.email || null,
        viloyat:      profile.viloyat || null,
        rol:          profile.role || null,
        tur,
        xabar:        text
      });
      if (error) throw error;
      closeModal();
      showToast(t('feedback.sendSuccess'), 'success');
    } catch (e) {
      setLoading(btn, false);
      showToast(t('feedback.sendError'), 'error');
    }
  },

  // ── Layout Wrapper ──
  renderLayout(pageName, title, subtitle, innerHTML, user) {
    return `
      <div class="flex h-screen bg-[#F8FAFC] overflow-hidden">
        ${this.renderSidebar(pageName, user)}
        <div class="flex-1 flex flex-col min-w-0 overflow-hidden">
          ${this.renderTopbar(title, subtitle, user)}
          <main class="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar p-8">
            <div class="mb-8">
               <h1 class="text-2xl font-black text-slate-800 leading-none mb-2">${title}</h1>
               <p class="text-sm font-medium text-slate-500">${subtitle || t('dashboard.indicators')}</p>
            </div>
            ${innerHTML}
          </main>
        </div>
      </div>
    `;
  },

  // ── Clock ──
  startClock() {
    if (this._clockInterval) clearInterval(this._clockInterval);
    const el = document.getElementById('top-clock');
    if (!el) return;
    const update = () => {
      const now = new Date();
      el.textContent = now.toLocaleTimeString(I18n.localeTags[I18n.language], { hour12: false });
    };
    update();
    this._clockInterval = setInterval(update, 1000);
    Notifications.load();
    Notifications._updateBadge(); // yangi DOM da badge ni yangilash
    Components._loadUnreadFeedbackBadge();
    Components._loadSavolBadge();
  },

  // «Savollar» menyusi: bemorlar botdan yuborgan, javob kutayotgan savollar soni (1 daqiqa keshlanadi)
  _savolKesh: null,
  async savollarOl(majburiy = false) {
    const k = Components._savolKesh;
    if (!majburiy && k && Date.now() - k.at < 60000) return k.data;
    if (!majburiy && k && k.yuklanmoqda) return k.yuklanmoqda;
    const yuklanmoqda = DB.insultSavollar().then(d => {
      const data = Array.isArray(d?.savollar) ? d.savollar : [];
      Components._savolKesh = { at: Date.now(), data };
      return data;
    }).catch(e => { Components._savolKesh = null; throw e; });
    Components._savolKesh = { ...(k || { at: 0, data: [] }), yuklanmoqda };
    return yuklanmoqda;
  },

  _savolBadgeQoy(n) {
    const badge = document.getElementById('sidebar-savol-badge');
    if (!badge) return;
    badge.textContent = n > 99 ? '99+' : String(n || 0);
    badge.style.display = n > 0 ? 'inline-block' : 'none';
  },

  async _loadSavolBadge(majburiy = false) {
    if (!document.getElementById('sidebar-savol-badge')) return;
    try {
      const data = await Components.savollarOl(majburiy);
      Components._savolBadgeQoy(data.length);
    } catch (e) { /* bot bazasi sozlanmagan yoki tarmoq — badge ko'rsatilmaydi */ }
  },

  async _loadUnreadFeedbackBadge() {
    const profile = App._profile || {};
    const isSA = profile.role === 'super_admin' && profile.real_role !== 'rahbar';
    try {
      if (isSA) {
        // Super admin: o'qilmagan xabarlar soni
        const { count } = await getSupabase()
          .from('feedback')
          .select('id', { count: 'exact', head: true })
          .eq('o_qildi', false);
        const badge = document.getElementById('sidebar-unread-badge');
        if (badge) {
          badge.textContent = count || 0;
          badge.style.display = count > 0 ? 'inline-block' : 'none';
        }
      } else {
        // Oddiy foydalanuvchi: o'ziga javob kelgan xabar bormi
        const user = App._user;
        if (!user) return;
        const { count } = await getSupabase()
          .from('feedback')
          .select('id', { count: 'exact', head: true })
          .eq('sender_id', user.id)
          .not('javob', 'is', null)
          .eq('javob_korildi', false);
        const badge = document.getElementById('sidebar-reply-badge');
        if (badge) {
          badge.style.display = count > 0 ? 'inline-block' : 'none';
        }
      }
    } catch(e) { /* ignore */ }
  },

  // ── Step Progress ──
  renderSteps(steps, currentIdx) {
    let html = '<div class="progress-container"><div class="progress-bar" style="width: ' + ((currentIdx + 1) / steps.length * 100) + '%"></div></div>';
    html += '<div class="flex items-center justify-between mb-4 sm:mb-8">';
    steps.forEach((st, i) => {
      const isDone = i < currentIdx;
      const isActive = i === currentIdx;
      let clr = 'text-gray-400';
      if (isActive) clr = 'text-blue-600 font-bold';
      if (isDone) clr = 'text-green-600';
      html += `
        <div class="flex flex-col items-center flex-1">
          <div class="w-7 h-7 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold border-2 mb-1 sm:mb-2 transition-all ${isActive ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 sm:ring-4 ring-blue-100' : isDone ? 'bg-green-500 text-white border-green-500' : 'bg-white text-gray-400 border-gray-300'}">
            ${isDone ? icon('check', 14) : (i + 1)}
          </div>
          <span class="text-xs sm:text-xs text-center ${clr} leading-tight">${st}</span>
        </div>
      `;
    });
    html += '</div>';
    return html;
  },

  // ── Patient Row ──
  patientRow(p, type) {
    const isInf = type === 'infarkt';
    const bColor = isInf ? 'badge-red' : 'badge-purple';
    const typeLabel = isInf ? 'Infarkt' : 'Insult';
    const typeIcon = isInf ? 'heart' : 'brain';
    const age = Utils.calculateAge(p.tugilgan_sana || p.tugilgan_yil) || '—';
    const stBadge = Utils.statusBadge(p.status);
    const jins = p.jins || p.jinsi || '—';

    return `
      <tr onclick="Router.go('bemor-karta', {kt_no:'${p.kt_no}', type:'${type}', id:'${p.id || ''}'})">
        <td>
          <span class="badge ${bColor} flex items-center gap-1.5 w-fit">
            ${icon(typeIcon, 14)} ${typeLabel}
          </span>
        </td>
        <td class="font-mono text-xs text-gray-500">${p.kt_no}</td>
        <td>
          <div class="font-semibold text-gray-900">${p.fio || '—'}</div>
        </td>
        <td>${age} yosh · ${jins}</td>
        <td>
          <div class="flex items-center gap-1.5 text-gray-600">
            ${icon('map-pin', 14)} ${p.viloyat || '—'}
          </div>
        </td>
        <td>
          <div class="flex flex-col">
            <span class="text-gray-900">${Utils.formatDate(p.qabul_vaqt)}</span>
            <span class="text-xs text-gray-500">${Utils.formatDateTime(p.qabul_vaqt).split(', ')[1] || ''}</span>
          </div>
        </td>
        <td>${stBadge}</td>
        <td class="text-right text-gray-400">${icon('chevron-right', 20)}</td>
      </tr>
    `;
  }
};

window.openSidebar = function() {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('sidebar-overlay')?.classList.add('open');
}
window.closeSidebar = function() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-overlay')?.classList.remove('open');
}

// ==================== NOTIFICATIONS ====================
const Notifications = {
  _list: [],
  _loaded: false,
  _open: false,
  _outsideHandler: null,

  async load() {
    if (this._loaded) return;
    try {
      const sb = getSupabase();
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
      const [{ data: infs }, { data: ins }] = await Promise.all([
        sb.from('infarkt_qabul')
          .select('kt_no, fio, viloyat, status, created_at, muassasa')
          .gte('created_at', since).order('created_at', { ascending: false }).limit(10),
        sb.from('insult_qabul')
          .select('kt_no, fio, viloyat, status, created_at, muassasa')
          .gte('created_at', since).order('created_at', { ascending: false }).limit(10)
      ]);

      const build = (p, regType) => ({
        id: `${regType}_${p.kt_no}`,
        type: p.status === 'vafot' ? 'danger' : regType,
        title: p.status === 'vafot' ? 'Vafot holati qayd etildi'
          : `Yangi ${regType === 'infarkt' ? 'Infarkt' : 'Insult'} bemori`,
        body: p.fio || 'Ism kiritilmagan',
        sub: p.viloyat || p.muassasa || '',
        time: p.created_at,
        kt_no: p.kt_no,
        ptype: regType,
        read: false
      });

      const list = [
        ...(infs || []).map(p => build(p, 'infarkt')),
        ...(ins  || []).map(p => build(p, 'insult'))
      ];
      list.sort((a, b) => new Date(b.time) - new Date(a.time));
      this._list = list.slice(0, 15);
      this._loaded = true;
      this._updateBadge();
    } catch (err) {
      console.warn('Notifications.load error:', err);
    }
  },

  toggle() {
    if (this._open) { this.close(); return; }
    this._open = true;
    const el = document.getElementById('notif-dropdown');
    if (!el) return;
    el.classList.remove('hidden');
    if (!this._loaded) {
      this.load().then(() => {
        this._list.forEach(n => n.read = true);
        this._updateBadge();
        this.renderDropdown();
      });
    } else {
      this._list.forEach(n => n.read = true);
      this._updateBadge();
      this.renderDropdown();
    }
    setTimeout(() => {
      this._outsideHandler = (e) => {
        if (!document.getElementById('notif-wrapper')?.contains(e.target)) this.close();
      };
      document.addEventListener('click', this._outsideHandler);
    }, 0);
  },

  close() {
    this._open = false;
    document.getElementById('notif-dropdown')?.classList.add('hidden');
    if (this._outsideHandler) {
      document.removeEventListener('click', this._outsideHandler);
      this._outsideHandler = null;
    }
  },

  markAllRead() {
    this._list.forEach(n => n.read = true);
    this._updateBadge();
    this.renderDropdown();
  },

  _updateBadge() {
    const unread = this._list.filter(n => !n.read).length;
    const badge = document.getElementById('notif-badge');
    if (!badge) return;
    badge.textContent = unread > 9 ? '9+' : unread;
    badge.classList.toggle('hidden', unread === 0);
  },

  renderDropdown() {
    const el = document.getElementById('notif-dropdown');
    if (!el) return;
    const unread = this._list.filter(n => !n.read).length;

    const colorMap = {
      infarkt: ['bg-red-100 text-red-600',    'heart'],
      insult:  ['bg-purple-100 text-purple-600', 'brain'],
      danger:  ['bg-red-100 text-red-700',    'alert-circle']
    };

    const items = this._list.length === 0
      ? `<div class="py-10 text-center text-slate-400">
           ${icon('bell-off', 32, 'mx-auto mb-3')}
           <p class="text-sm">So'nggi 48 soatda yangi bemor yo'q</p>
         </div>`
      : this._list.map(n => {
          const [clr, ic] = colorMap[n.type] || ['bg-blue-100 text-blue-600', 'bell'];
          return `
            <div class="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 cursor-pointer border-b border-slate-50 last:border-0 transition-colors ${n.read ? 'opacity-60' : ''}"
                 onclick="Notifications._goTo('${n.kt_no}','${n.ptype}')">
              <div class="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${clr}">
                ${icon(ic, 16)}
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-start justify-between gap-1">
                  <p class="text-xs font-bold text-slate-800 leading-tight">${n.title}</p>
                  ${!n.read ? '<span class="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0 mt-1"></span>' : ''}
                </div>
                <p class="text-sm text-slate-700 truncate font-medium">${n.body}</p>
                ${n.sub ? `<p class="text-xs text-slate-400 truncate">${n.sub}</p>` : ''}
                <p class="text-xs text-slate-400 mt-1">${Utils.relativeTime(n.time)}</p>
              </div>
            </div>`;
        }).join('');

    el.innerHTML = `
      <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
        <span class="font-bold text-slate-800 text-sm">Bildirishnomalar</span>
        ${unread > 0
          ? `<button class="text-xs text-blue-600 font-semibold hover:underline" onclick="Notifications.markAllRead()">Ko'rildi deb belgilash</button>`
          : `<span class="text-xs text-slate-400">Hammasi ko'rildi</span>`}
      </div>
      <div class="overflow-y-auto max-h-[360px] custom-scrollbar">${items}</div>
      <div class="px-4 py-3 border-t border-slate-100 text-center bg-slate-50">
        <button class="text-xs text-blue-600 font-semibold hover:underline"
          onclick="Notifications.close(); Router.go('bemorlar')">
          Barcha bemorlarni ko'rish →
        </button>
      </div>`;
    initIcons();
  },

  _goTo(kt_no, ptype) {
    this.close();
    const n = this._list.find(x => x.kt_no === kt_no);
    if (n) { n.read = true; this._updateBadge(); }
    Router.go('bemor-karta', { kt_no, type: ptype });
  }
};
