// ==================== SUPABASE CLIENT ====================
let _supabase = null;

function getSupabase() {
  if (!_supabase) {
    _supabase = supabase.createClient(
      APP_CONFIG.SUPABASE_URL,
      APP_CONFIG.SUPABASE_ANON_KEY,
      {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false
        }
      }
    );
  }
  return _supabase;
}

// ==================== AUTH ====================
const Auth = {
  _userCache: null,

  async signIn(email, password) {
    const sb = getSupabase();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    Auth._userCache = data?.user || null;

    const profile = data?.user ? await Profile.get(data.user.id) : null;
    if (!profile || profile.role === 'pending') {
      await sb.auth.signOut();
      Auth._userCache = null;
      Profile._cache = {};
      const approvalError = new Error(
        profile?.role === 'pending' ? 'ACCOUNT_PENDING_APPROVAL' : 'PROFILE_NOT_READY'
      );
      approvalError.code = approvalError.message;
      throw approvalError;
    }
    return data;
  },

  async signUp(email, password, metadata = {}) {
    const sb = getSupabase();
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: metadata }
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const sb = getSupabase();
    const { error } = await sb.auth.signOut();
    if (error) throw error;
    Auth._userCache = null;
    Profile._cache = {};
  },

  // getSession() local localStorage dan o'qiydi — network so'rovsiz, tez
  async getUser() {
    if (Auth._userCache) return Auth._userCache;
    const sb = getSupabase();
    const { data: { session } } = await sb.auth.getSession();
    Auth._userCache = session?.user || null;
    return Auth._userCache;
  },

  async getSession() {
    const sb = getSupabase();
    const { data: { session } } = await sb.auth.getSession();
    return session;
  },

  // Sessiya tugaganini bildiruvchi xatomi? Sessiyasiz so'rovni baza 401 yoki
  // 42501 ("permission denied") bilan rad etadi. Ikkinchisi oldin tanilmasdi:
  // sahifa "Qayta urinish" tugmasi bilan qolib, sessiyasiz so'rovlar davom etardi.
  isAuthError(err) {
    if (!err) return false;
    const code = String(err.code || '');
    const status = Number(err.status || err.statusCode || 0);
    const msg = String(err.message || err || '');
    return status === 401 || code === '42501' || code === 'PGRST301' || code === 'PGRST303' ||
      /jwt|permission denied|not authenticated|refresh token|session (?:missing|expired)/i.test(msg);
  },

  // Sessiya xatosi bo'lsa: sessiyani bir marta yangilashga urinadi, bo'lmasa kirish
  // sahifasiga qaytaradi. true — foydalanuvchi kirish sahifasiga yuborildi.
  _redirecting: false,
  async handleAuthError(err) {
    if (!Auth.isAuthError(err)) return false;
    let session = null;
    try { session = await Auth.getSession(); } catch (e) { session = null; }
    if (session) {
      try {
        const { data, error } = await getSupabase().auth.refreshSession();
        if (!error && data?.session) return false;   // sessiya tirik: bu oddiy ruxsat xatosi
      } catch (e) { /* quyida kirish sahifasiga qaytaramiz */ }
    }
    if (Auth._redirecting) return true;
    Auth._redirecting = true;
    try {
      try { await getSupabase().auth.signOut({ scope: 'local' }); } catch (e) { /* baribir qaytaramiz */ }
      Auth._userCache = null;
      Profile._cache = {};
      if (typeof Router !== 'undefined' && Router._current !== 'login') {
        showToast(t('auth.sessionExpired'), 'warning', 5000);
        Router.go('login');
      }
    } finally {
      setTimeout(() => { Auth._redirecting = false; }, 3000);
    }
    return true;
  },

  onAuthStateChange(callback) {
    return getSupabase().auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN') Auth._userCache = session?.user || null;
      if (event === 'SIGNED_OUT') { Auth._userCache = null; Profile._cache = {}; }
      callback(event, session);
    });
  },

  async updatePassword(newPassword) {
    const { data, error } = await getSupabase().auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data;
  }
};

// ==================== USER ACTIVITY LOG ====================
const UserLog = {
  async write(action) {
    try {
      const profile = await Profile.getCurrent();
      if (!profile) return;
      await getSupabase().from('user_logs').insert({
        user_id:   profile.id,
        email:     profile.email,
        full_name: profile.full_name,
        role:      profile.role,
        viloyat:   profile.viloyat,
        action,
        user_agent: navigator.userAgent.slice(0, 200)
      });
    } catch(_) { /* log yozish muvaffaqiyatsiz bo'lsa dastur ishini to'xtatmasin */ }
  },

  async list({ limit = 200, userId } = {}) {
    let q = getSupabase()
      .from('user_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (userId) q = q.eq('user_id', userId);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }
};

// ==================== DATABASE ====================
const DB = {
  // Supabase max-rows=1000 cheklovini aylanib o'tadi: birinchi sahifa jami sonni
  // beradi, qolgan sahifalar ketma-ket emas, parallel so'raladi.
  // Ikkinchi sahifa jami sonni kutmasdan birga so'raladi (bo'sh chiqsa zarari yo'q).
  // build(opts) har chaqiruvda yangi so'rov qaytarishi va barqaror tartib (order) berishi kerak.
  async fetchAllPages(build, pageSize = 1000) {
    const [first, second] = await Promise.all([
      build({ count: 'exact' }).range(0, pageSize - 1),
      build().range(pageSize, 2 * pageSize - 1)
    ]);
    if (first.error) throw first.error;
    const rows = first.data || [];
    const total = first.count ?? rows.length;
    if (rows.length < pageSize || total <= pageSize) return rows;
    const pages = [Promise.resolve(second)];
    for (let from = 2 * pageSize; from < total; from += pageSize) {
      pages.push(build().range(from, from + pageSize - 1));
    }
    for (const page of await Promise.all(pages)) {
      if (page.error) throw page.error;
      rows.push(...(page.data || []));
    }
    return rows;
  },

  // Bemorni VA barcha bog'liq (child) yozuvlarini o'chiradi (orphan qolmasin)
  // Kasallik tarixi (K/T) raqamini o'zgartirish — asosiy va barcha bog'liq jadvallarda.
  // MUHIM: bazada UNIQUE (kt_no, muassasa) — raqam turli muassasalarda takrorlanishi mumkin.
  // Bola-jadvallar esa faqat kt_no bo'yicha bog'langan, shuning uchun eski raqam bir nechta
  // bemorda uchrasa amal rad etiladi (yozuvlar kimniki ekani noaniq bo'lib qoladi).
  async renameKtNo(oldKt, newKt, type, patientId) {
    const sb = getSupabase();
    newKt = (newKt || '').trim();
    if (!newKt) throw new Error('Yangi K/T raqami bo\'sh bo\'lishi mumkin emas');
    if (!patientId) throw new Error('Bemor identifikatori topilmadi — sahifani yangilab qayta urinib ko\'ring');
    const mainTable = type === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
    const chiqarishTable = type === 'infarkt' ? 'infarkt_chiqarish' : 'insult_chiqarish';
    // Bazada UNIQUE (kt_no, muassasa) — bir xil raqam turli muassasalarda bo'lishi normal.
    // Shuning uchun band-lik faqat SHU muassasa doirasida tekshiriladi.
    const { data: p0 } = await sb.from(mainTable).select('muassasa').eq('id', patientId).maybeSingle();
    const muassasa = p0?.muassasa || null;
    if (muassasa) {
      const { data: taken } = await sb.from(mainTable).select('fio')
        .eq('kt_no', newKt).eq('muassasa', muassasa).limit(1);
      if (taken && taken.length) {
        throw new Error(`"${newKt}" raqami shu muassasada allaqachon band (${taken[0].fio})`);
      }
    }
    // Eski raqamda nechta bemor borligini tekshiramiz
    const { data: sameKt } = await sb.from(mainTable).select('id,fio').eq('kt_no', oldKt);
    if (sameKt && sameKt.length > 1) {
      throw new Error(`"${oldKt}" raqami ${sameKt.length} ta bemorda bir xil (${sameKt.map(x => x.fio).join(', ')}). ` +
        `Avval takroriy raqamlarni ajratish kerak — aks holda muolaja va chiqarish yozuvlari qaysi bemorniki ekani noaniq qoladi.`);
    }
    const { error } = await sb.from(mainTable).update({ kt_no: newKt }).eq('id', patientId);
    if (error) throw error;
    // Bog'liq jadvallar — deletePatientCascade bilan bir xil ro'yxat
    const childTables = [chiqarishTable, 'holat_dinamikasi', 'navbatchi_jurnal',
      'dinamika_muolajalar', 'holat_baxolash', 'kuzatuv', 'davolash',
      'transfer_log', 'bemor_fayllari'];
    for (const t of childTables) {
      try { await sb.from(t).update({ kt_no: newKt }).eq('kt_no', oldKt); } catch (e) { /* jadval yo'q bo'lsa o'tkazamiz */ }
    }
    return newKt;
  },

  async deletePatientCascade(kt_no, type, patientId) {
    const sb = getSupabase();
    const mainTable = type === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
    const chiqarishTable = type === 'infarkt' ? 'infarkt_chiqarish' : 'insult_chiqarish';
    // K/T raqami turli muassasalarda takrorlanishi mumkin. Shunday bo'lsa kt_no bo'yicha
    // o'chirish boshqa bemorni ham o'chirib yuboradi — faqat shu qabul (id) va unga
    // aniq bog'langan yozuvlar o'chiriladi; id berilmagan bo'lsa rad etiladi.
    const { data: sameKt } = await sb.from(mainTable).select('id').eq('kt_no', kt_no);
    if (sameKt && sameKt.length > 1) {
      if (!patientId) throw new Error(`"${kt_no}" raqami ${sameKt.length} ta bemorda bir xil — bemor kartasidan alohida o'chiring.`);
      const fk = type === 'infarkt' ? 'infarkt_qabul_id' : 'insult_qabul_id';
      await sb.from(chiqarishTable).delete().eq(fk, patientId);
      await sb.from('dinamika_muolajalar').delete().eq('qabul_id', patientId);
      for (const t of ['holat_dinamikasi', 'navbatchi_jurnal', 'holat_baxolash', 'kuzatuv', 'davolash', 'transfer_log', 'bemor_fayllari']) {
        try { await sb.from(t).delete().eq('qabul_id', patientId); } catch (e) { /* jadval yo'q bo'lsa o'tkazamiz */ }
      }
      const { error } = await sb.from(mainTable).delete().eq('id', patientId);
      if (error) throw error;
      return;
    }
    // Barcha child jadvallar kt_no orqali bog'langan
    const childTables = [chiqarishTable, 'holat_dinamikasi', 'navbatchi_jurnal',
      'dinamika_muolajalar', 'holat_baxolash', 'kuzatuv', 'davolash',
      'transfer_log', 'bemor_fayllari'];
    for (const t of childTables) {
      try { await sb.from(t).delete().eq('kt_no', kt_no); } catch(e) { /* jadval yo'q bo'lsa o'tkazamiz */ }
    }
    const { error } = await sb.from(mainTable).delete().eq('kt_no', kt_no);
    if (error) throw error;
  },

  // F.I.O normalize qilingan holda bir xil bemor bazada bormi tekshiradi
  // Dublikat tekshiruvi — o'sha kunning barcha yozuvlari ikkala registrdan olinadi.
  // Qaytaradi: null | { row, exact, turi }
  //   exact=true  — F.I.O to'liq va tug'ilgan yil mos (aniq dublikat, saqlash bloklanadi)
  //   exact=false — familiya+ism mos va muassasa bir xil (shubhali, tasdiq so'raladi)
  async checkDuplicate(table, fio, tugilganYil, qabulVaqtIso, muassasa) {
    if (!fio || !qabulVaqtIso) return null;
    const sb = getSupabase();
    const norm = s => Utils.normalizeFio(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const ikkiSoz = s => norm(s).split(' ').slice(0, 2).join(' ');
    const nFio = norm(fio), nIkki = ikkiSoz(fio);
    // UZT (UTC+5) bo'yicha kun — yarim tunda off-by-one bo'lmasligi uchun
    const day = new Date(new Date(qabulVaqtIso).getTime() + 5*3600000).toISOString().slice(0, 10);
    const cols = 'id,kt_no,fio,tugilgan_yil,qabul_vaqt,muassasa,status';
    const olish = async t => {
      const { data } = await sb.from(t).select(cols)
        .gte('qabul_vaqt', `${day}T00:00:00+05:00`)
        .lte('qabul_vaqt', `${day}T23:59:59+05:00`);
      return (data || []).map(r => ({ ...r, _turi: t === 'infarkt_qabul' ? 'infarkt' : 'insult' }));
    };
    // Bir xil bemor boshqa registrga ham kiritilgan bo'lishi mumkin — ikkalasini ko'ramiz
    const [insRows, infRows] = await Promise.all([olish('insult_qabul'), olish('infarkt_qabul')]);
    const rows = [...insRows, ...infRows];
    const aniq = rows.find(r => norm(r.fio) === nFio &&
      String(r.tugilgan_yil || '') === String(tugilganYil || ''));
    // otkazilgan=true — bu bemor boshqa muassasadan o'tkazilgan. U holda ikkinchi
    // yozuv dublikat emas, marshrutning davomi (qabul qiluvchi muassasa o'z
    // yozuvini kiritadi). Chaqiruvchi buni tekshirib, ruxsat berishi mumkin.
    if (aniq) return {
      row: aniq, exact: true, turi: aniq._turi,
      otkazilgan: (aniq.status || '') === 'otkazildi'
    };
    // Familiya+ism mos, o'sha kuni, o'sha muassasada — "Xxx" kabi to'ldirmalar tufayli
    // to'liq mos kelmaydigan qayta kiritishlarni ushlaydi
    const shubhali = muassasa ? rows.find(r => ikkiSoz(r.fio) === nIkki && r.muassasa === muassasa) : null;
    return shubhali ? { row: shubhali, exact: false, turi: shubhali._turi } : null;
  },

  // ===== REPERFUZIYA NOMZODLIGI =====
  // Bemor reperfuziyaga mos bo'lib, muolaja qilinmagan bo'lsa — saqlashda
  // sabab so'raladi. Maqsad: "nima uchun qilinmadi" ni raqam bilan bilish.
  // 2026-08 o'lchovi: oynada kelgan 993 bemordan 23 tasiga TLT qilingan.
  REPERFUZIYA_SABABLARI: [
    'Qarshi ko\'rsatma bor',
    'Preparat yo\'q',
    'Angiografiya zali / jamoa mavjud emas',
    'Bemor yoki qarindoshlari rad etdi',
    'Boshqa markazga yo\'naltirildi',
    'Transport imkoniyati yo\'q',
    'Vaqt oynasi o\'tgan (aniqlashtirildi)',
    'Boshqa sabab'
  ],

  // simptom_vaqt matnidan soatni ajratadi ("3 soat", "0–3 soat ichida", ...)
  _simptomSoat(txt) {
    const s = String(txt || '');
    if (!s) return null;
    if (/24\s*soatdan/i.test(s)) return 999;
    let m = s.match(/[–—-]\s*(\d+)/);   // oraliq — yuqori chegara
    if (m) return parseInt(m[1]);
    m = s.match(/^\s*(\d+)\s*soat/i);   // aniq soat
    return m ? parseInt(m[1]) : null;
  },

  // Bemor reperfuziyaga nomzod bo'lib, muolaja qilinmaganmi?
  // Qaytaradi: null | { nomi, oyna }
  reperfuziyaNomzodi(turi, d) {
    const soat = this._simptomSoat(d.simptom_vaqt);
    if (soat === null || soat > 24) return null;
    const mm = ((d.muolaja_turi || '') + ' ' + (d.dinamika_muolaja_turi || '')).toLowerCase();
    if (turi === 'insult') {
      // TIA nomida ham "ishemik" so'zi bor, lekin unga trombolizis qilinmaydi — nomzod emas
      const ishemik = /ishemik/i.test(d.insult_turi || '') && !/tia|tranzitor/i.test(d.insult_turi || '');
      if (!ishemik || soat > 4) return null;
      const qilingan = d.trombolizis_vaqti || d.trombektomiya_vaqti ||
        /tlt|trombolit|trombektomiya|tromboekstr|tromboaspir/.test(mm);
      return qilingan ? null : { nomi: 'Trombolizis', oyna: `${soat} soat` };
    }
    const stemi = /stemi/i.test(d.infarkt_turi || '') && !/nstemi|elevatsiyasiz/i.test(d.infarkt_turi || '');
    if (!stemi || soat > 12) return null;
    const qilingan = d.pci_vaqt || d.tlt_vaqt || /stent|pci|tlt|trombolit/.test(mm);
    return qilingan ? null : { nomi: 'Reperfuziya (PCI yoki TLT)', oyna: `${soat} soat` };
  },

  // ===== KENGAYTIRILGAN HISOBOT (hisobot_rpc.sql) =====
  // Barcha agregatsiya serverda. Foizlar ham SQL da hisoblanadi —
  // ekranda va Excelda bir xil raqam chiqishi uchun.
  async hisobotInfarkt(from, to, viloyat) {
    const { data, error } = await getSupabase().rpc('get_hisobot_infarkt', {
      p_from: from, p_to: to, p_viloyat: viloyat || null
    });
    if (error) throw error;
    return data || [];
  },

  async hisobotInsult(from, to, viloyat) {
    const { data, error } = await getSupabase().rpc('get_hisobot_insult', {
      p_from: from, p_to: to, p_viloyat: viloyat || null
    });
    if (error) throw error;
    return data || [];
  },

  async hisobotMarshrutMuassasa(from, to, kasallik, viloyat) {
    const { data, error } = await getSupabase().rpc('get_hisobot_marshrut_muassasa', {
      p_from: from, p_to: to, p_kasallik: kasallik, p_viloyat: viloyat || null
    });
    if (error) throw error;
    return data || [];
  },

  async hisobotMarshrutMatritsa(from, to, kasallik) {
    const { data, error } = await getSupabase().rpc('get_hisobot_marshrut_matritsa', {
      p_from: from, p_to: to, p_kasallik: kasallik
    });
    if (error) throw error;
    return data || [];
  },

  // Nozologiya kesimida — bitta chaqiruvda infarkt va insult birga keladi
  async hisobotOyna(from, to, viloyat) {
    const { data, error } = await getSupabase().rpc('get_hisobot_oyna', {
      p_from: from, p_to: to, p_viloyat: viloyat || null
    });
    if (error) throw error;
    return data || [];
  },

  // Oxirgi `kun` kun ichida registrga yozuv kiritmagan muassasalar.
  // Viloyat cheklovi serverda: viloyat administratori faqat o'z viloyatini oladi.
  async kiritmayotganMuassasalar(kun, viloyat) {
    const { data, error } = await getSupabase().rpc('get_kiritmayotgan_muassasalar', {
      p_kun: kun || 30, p_viloyat: viloyat || null
    });
    if (error) throw error;
    return data || [];
  },

  async hisobotKaskad(from, to, kasallik, viloyat) {
    const { data, error } = await getSupabase().rpc('get_hisobot_kaskad', {
      p_from: from, p_to: to, p_kasallik: kasallik, p_viloyat: viloyat || null
    });
    if (error) throw error;
    return data || [];
  },

  // ===== QABUL KUTILMOQDA =====
  // Boshqa muassasadan shu muassasaga yuborilgan, lekin hali qabul qilinmagan
  // bemorlar. "Qabul qilingan" belgisi — shu muassasada bemorning yangi
  // kartasi ochilgani (transfer_log emas — pastdagi izohga qarang).
  // muassasa berilsa — aniq manzil bo'yicha. Bo'sh bo'lsa (profilda muassasa
  // to'ldirilmagan) viloyatdagi barcha muassasalar bo'yicha ko'rsatamiz —
  // shifokor qaysi biriga yuborilganini kartochkada ko'radi.
  // hammasi=true — super_admin/rahbar uchun: respublika bo'yicha barcha
  // kutilayotgan bemorlar (ularda ish joyi bo'lmaydi, kuzatuv uchun ko'radi).
  async kutilayotganBemorlar(muassasa, viloyat, kunlar = 30, hammasi = false) {
    const manzillar = hammasi ? null : (muassasa
      ? [muassasa]
      : (viloyat ? (APP_CONFIG.MUASSASALAR[viloyat] || []) : []));
    if (!hammasi && !manzillar.length) return [];
    const sb = getSupabase();
    const chegara = new Date(Date.now() - kunlar * 864e5).toISOString();

    // Muassasa nomini solishtirish kaliti. Kirill/lotin, apostrof variantlari,
    // katta-kichik harf, tinish belgisi va bo'sh joy farqini yo'qotadi:
    // "Ulug'nor TTB" == "Ulugnor TTB" == "УЛУҒНОР ТТБ".
    // Nomlar qo'lda ham yozilishi mumkin ("Boshqa (ro'yxatda yo'q)"), shuning
    // uchun bazadagi aniq mos kelishga tayanib bo'lmaydi.
    const nomKalit = (s) => Utils.cyrToLat(String(s || '')).toLowerCase().replace(/[^a-z0-9]/g, '');
    const manzilSet = manzillar ? new Set(manzillar.map(nomKalit).filter(Boolean)) : null;
    // Viloyat rejimi — profilda muassasa ko'rsatilmagan admin/shifokor
    const viloyatRejim = !hammasi && !muassasa && !!viloyat;
    // Respublikadagi barcha tanish muassasalar: nomi ro'yxatda umuman yo'q
    // manzil (qo'lda yozilgan) viloyat adminidan yashirinib qolmasligi uchun
    const tanishMuassasalar = new Set(
      Object.values(APP_CONFIG.MUASSASALAR || {}).flat().map(nomKalit)
    );
    const manzilMos = (nom) => {
      if (!manzilSet) return true;                 // super_admin — respublika bo'yicha
      const k = nomKalit(nom);
      if (!k) return false;
      if (manzilSet.has(k)) return true;
      // Ro'yxatda umuman yo'q nom — viloyat adminiga ko'rsatamiz, aks holda
      // bemor hech kimning ro'yxatiga tushmay yo'qoladi (RLS baribir viloyat bilan cheklaydi)
      return viloyatRejim && !tanishMuassasalar.has(k);
    };

    const cols = 'id,kt_no,fio,tugilgan_sana,tugilgan_yil,jins,vazn,boy,fuqarolik,' +
                 'yashash_viloyat,yashash_tuman,chet_el_davlati,viloyat,muassasa,' +
                 'qabul_vaqt,muolaja_turi,otkazilgan_muassasa,status';
    // Manzil bo'yicha saralash serverda emas, shu yerda — nomlar aynan mos
    // kelmasligi mumkin. RLS yozuvlarni viloyat bilan cheklab turadi.
    const olish = async (t, turi) => {
      const { data } = await sb.from(t)
        .select(cols + (turi === 'infarkt' ? ',infarkt_turi,otkazish_sababi' : ',insult_turi'))
        .eq('status', 'otkazildi')
        .gte('qabul_vaqt', chegara)
        .not('otkazilgan_muassasa', 'is', null)
        .neq('otkazilgan_muassasa', '')
        .order('qabul_vaqt', { ascending: false })
        .limit(1500);
      return (data || [])
        .filter(r => manzilMos(r.otkazilgan_muassasa))
        .map(r => ({ ...r, _turi: turi }));
    };
    const qabulYozuvlari = async (t, turi) => {
      const { data } = await sb.from(t)
        .select('kt_no,fio,tugilgan_yil,tugilgan_sana,muassasa,qabul_vaqt')
        .gte('qabul_vaqt', chegara)
        .limit(5000);
      return (data || []).map(r => ({ ...r, _turi: turi }));
    };
    // Bir-biriga bog'liq bo'lmagan so'rovlar ketma-ket emas, birga yuboriladi
    // (har ketma-ket bosqich ~0.4-1 s qo'shardi).
    const qabulPromise = Promise.all([
      qabulYozuvlari('infarkt_qabul', 'infarkt'),
      qabulYozuvlari('insult_qabul', 'insult')
    ]);
    const muassasalarPromise = DB.getMuassasalarFiltered(null, null);
    qabulPromise.catch(() => {});
    muassasalarPromise.catch(() => {});

    const [inf, ins] = await Promise.all([
      olish('infarkt_qabul', 'infarkt'),
      olish('insult_qabul', 'insult')
    ]);
    const rows = [...inf, ...ins];
    if (!rows.length) return [];

    // Allaqachon qabul qilinganlarni chiqarib tashlaymiz.
    //
    // DIQQAT: bu yerda transfer_log ishlatilmaydi. Unga yozuvni YUBORUVCHI tomon
    // o'tkazish paytining o'zida yozadi (infarkt-yangi.js va bemor-karta.js),
    // ya'ni transfer_log "yuborildi" degani — "qabul qilindi" degani emas.
    // Oldin shu jurnal bo'yicha filtrlangani uchun yuborilgan bemor darhol
    // ro'yxatdan tushib qolar va qabul qiluvchi muassasa uni umuman ko'rmasdi.
    //
    // Haqiqiy qabul belgisi — qabul qiluvchi muassasada shu bemorga yangi karta
    // ochilgani (qabul qiluvchi yangi kt_no bilan alohida yozuv yaratadi).
    // F.I.O ni aynan solishtirib bo'lmaydi — amalda ikki tomon bir odamni
    // turlicha yozadi: "Alimova Mavludaxon Xxx" / "Alimova Mavludaxon",
    // "Ismailov ... Xusanbayevich" / "... Xusanboyevich",
    // "Norquziyeva Dilbar" / "Norquziyeba Dilbar", "Safar" / "Sapar".
    // Shuning uchun: otasining ismi tashlanadi (u ko'pincha "Xxx" yoki
    // umuman yo'q), faqat familiya + ism olinadi, kirill/lotin va tinish
    // belgilari farqi yo'qoladi.
    const fioKalit = (fio) => Utils.cyrToLat(String(fio || ''))
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(w => w && w !== 'xxx' && w !== 'xx' && w !== 'x')
      .slice(0, 2)
      .join('');
    // Tug'ilgan yil ba'zi yozuvlarda to'liq sana ('1981-11-10') sifatida saqlangan
    const yilKalit = (yil, sana) => {
      const y = String(yil || '').slice(0, 4);
      return /^\d{4}$/.test(y) ? y : String(sana || '').slice(0, 4);
    };
    // Bir-ikki harflik imlo farqiga yo'l qo'yamiz (Levenshtein).
    // Tug'ilgan yil va muassasa allaqachon mos kelgani uchun bu xavfsiz.
    const farq = (a, b, max = 2) => {
      if (a === b) return 0;
      if (Math.abs(a.length - b.length) > max) return max + 1;
      const qator = new Array(b.length + 1);
      for (let j = 0; j <= b.length; j++) qator[j] = j;
      for (let i = 1; i <= a.length; i++) {
        let oldi = qator[0];
        qator[0] = i;
        let engKichik = i;
        for (let j = 1; j <= b.length; j++) {
          const vaqt = qator[j];
          qator[j] = Math.min(qator[j] + 1, qator[j - 1] + 1,
                              oldi + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (qator[j] < engKichik) engKichik = qator[j];
          oldi = vaqt;
        }
        if (engKichik > max) return max + 1;
      }
      return qator[b.length];
    };

    const familiya = (fio) => Utils.cyrToLat(String(fio || ''))
      .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)[0] || '';

    const [qInf, qIns] = await qabulPromise;
    // Guruh kaliti: tug'ilgan yil + qabul qilgan muassasa. Guruh ichida
    // F.I.O taxminiy solishtiriladi (guruhlar kichik — bir necha yozuv).
    const qabulMap = new Map();
    [...qInf, ...qIns].forEach(r => {
      if (!r.muassasa || !r.qabul_vaqt) return;
      const yil = yilKalit(r.tugilgan_yil, r.tugilgan_sana);
      if (!yil) return;
      const k = `${yil}|${nomKalit(r.muassasa)}`;
      const guruh = qabulMap.get(k) || [];
      guruh.push({
        f: fioKalit(r.fio), fam: familiya(r.fio),
        ms: new Date(r.qabul_vaqt).getTime(),
        kt_no: r.kt_no, fio: r.fio, turi: r._turi, vaqt: r.qabul_vaqt,
        tug: r.tugilgan_sana || r.tugilgan_yil || ''
      });
      qabulMap.set(k, guruh);
    });

    // Qabul qiluvchi registrga o'zi bemor kiritadimi? Kiritmasa (yoki nomi
    // muassasalar jadvalida umuman bo'lmasa) bemorni ro'yxatdan tushiradigan
    // tomon yo'q — bunday yozuv abadiy turib qoladi. Uni "_kuzatuv" deb
    // belgilaymiz, qabul.js uni alohida bo'limda ko'rsatadi.
    let manzilHolat = null;   // nomKalit -> registrga_kiritadi (boolean)
    try {
      const mlist = await muassasalarPromise;
      if (mlist && mlist.length) {
        manzilHolat = new Map();
        mlist.forEach(m => manzilHolat.set(nomKalit(m.nomi), m.registrga_kiritadi !== false));
      }
    } catch (e) { /* RPC yoki ustun hali yangilanmagan — hammasi asosiy ro'yxatda qoladi */ }

    // Har bir yozuv uchun qabul qiluvchi muassasada o'xshash karta bor-yo'qligini
    // qidiramiz. Bu FAQAT ogohlantirish uchun — yozuv o'z-o'zidan ro'yxatdan
    // tushmaydi. Ro'yxatni shifokorning o'zi yopadi: "Qabul qilish" bosib yoki
    // "Bu bemor muassasada mavjud" ni tasdiqlab (qabul_tasdiq jadvali).
    //   aniq (farq <= 2) — deyarli shubhasiz o'sha bemor, kuchli belgi ko'rsatiladi
    //   ehtimol          — familiya yoki yaqin imlo mos, shifokor tekshirsin
    const oxshashKarta = (r) => {
      const yil = yilKalit(r.tugilgan_yil, r.tugilgan_sana);
      const f = fioKalit(r.fio);
      if (!yil || !f) return null;
      const guruh = qabulMap.get(`${yil}|${nomKalit(r.otkazilgan_muassasa)}`);
      if (!guruh) return null;
      // Vaqt kiritishdagi kichik xatolikka 12 soat yon beramiz
      const chek = new Date(r.qabul_vaqt).getTime() - 12 * 3600000;
      const fam = familiya(r.fio);
      let eng = null;
      for (const c of guruh) {
        if (c.ms < chek) continue;
        const d = farq(f, c.f, 6);
        const mos = d <= 6 || (fam && c.fam === fam);
        if (!mos) continue;
        if (!eng || d < eng.d) eng = { d, c };
      }
      if (!eng) return null;
      return {
        aniq: eng.d <= 2,
        kt_no: eng.c.kt_no, fio: eng.c.fio, turi: eng.c.turi,
        vaqt: eng.c.vaqt, tug: eng.c.tug
      };
    };

    // Shifokor yopgan yozuvlar — faqat shular ro'yxatdan chiqadi
    // Raqam har yili 1 dan boshlanadi, shuning uchun tasdiq avval yozuvning
    // o'z identifikatori bo'yicha solishtiriladi. Identifikatorsiz eski
    // tasdiqlar uchungina raqam va registr turi bo'yicha solishtiriladi.
    const yopilgan = DB._yopilganTopluv([]);
    try {
      const { data } = await sb.from('qabul_tasdiq')
        .select('manba_kt_no,registr_turi,manba_qabul_id')
        .in('manba_kt_no', rows.map(r => r.kt_no).filter(Boolean));
      DB._yopilganTopluv(data || [], yopilgan);
    } catch (e) { /* jadval hali yaratilmagan — qabul_tasdiq.sql ishga tushirilsin */ }

    return rows
      .filter(r => !DB._yopilganmi(yopilgan, r))
      .map(r => ({
        ...r,
        _mavjud: oxshashKarta(r),
        _kuzatuv: manzilHolat ? manzilHolat.get(nomKalit(r.otkazilgan_muassasa)) !== true : false
      }))
      .sort((a, b) => new Date(b.qabul_vaqt) - new Date(a.qabul_vaqt));
  },

  // "Qabul kutilmoqda" dagi yozuvni yopish. Faqat shifokorning amali bilan
  // chaqiriladi: bemor qabul qilinganda yoki muassasada allaqachon borligi
  // tasdiqlanganda.
  _yopilganTopluv(tasdiqlar, t = { idlar: new Set(), raqamlar: new Set() }) {
    tasdiqlar.forEach(x => {
      if (x.manba_qabul_id) t.idlar.add(`${x.manba_qabul_id}|${x.registr_turi}`);
      else t.raqamlar.add(`${x.manba_kt_no}|${x.registr_turi}`);
    });
    return t;
  },

  _yopilganmi(t, r) {
    return t.idlar.has(`${r.id}|${r._turi}`) || t.raqamlar.has(`${r.kt_no}|${r._turi}`);
  },

  async qabulTasdiqla({ manba_kt_no, manba_qabul_id, registr_turi, qabul_muassasa, yangi_kt_no, sabab }) {
    if (!manba_kt_no || !registr_turi) return;
    const { error } = await getSupabase().from('qabul_tasdiq').insert({
      manba_kt_no, registr_turi,
      manba_qabul_id: manba_qabul_id || null,
      qabul_muassasa: qabul_muassasa || null,
      yangi_kt_no: yangi_kt_no || null,
      sabab: sabab || 'qabul_qilindi'
    });
    // Takror tasdiq (unique) — xato emas
    if (error && !/duplicate|unique/i.test(error.message || '')) throw error;
  },

  // Bitta yuborilgan bemorni kt_no bo'yicha olish (formani to'ldirish uchun)
  // Raqam har yili 1 dan boshlanadi va muassasalar orasida takrorlanadi, shuning
  // uchun avval aniq qabul (id) bo'yicha olinadi; id bo'lmasa eng oxirgi qabul.
  async yuborilganBemor(kt_no, turi, qabulId) {
    if (!kt_no && !qabulId) return null;
    const t = turi === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
    const sb = getSupabase();
    if (qabulId) {
      const { data } = await sb.from(t).select('*').eq('id', qabulId).maybeSingle();
      if (data) return data;
    }
    if (!kt_no) return null;
    const { data } = await sb.from(t).select('*').eq('kt_no', kt_no)
      .order('qabul_vaqt', { ascending: false }).limit(1);
    return (data && data[0]) || null;
  },

  // Raqam shu muassasada shu yilda band-mi? (bazadagi cheklov: raqam + muassasa + qabul yili)
  // Topilsa { id, kt_no }, aks holda null. Tekshirib bo'lmasa ham null — saqlashda baza baribir tekshiradi.
  async ktBandmi(turi, kt_no, muassasa, qabul_vaqt) {
    const raqam = String(kt_no || '').trim();
    if (!raqam || !muassasa) return null;
    const t = turi === 'infarkt' ? 'infarkt_qabul' : 'insult_qabul';
    const yil = DB._qabulYili(qabul_vaqt);
    try {
      let q = getSupabase().from(t).select('id,kt_no').eq('kt_no', raqam).eq('muassasa', muassasa);
      if (yil) q = q.eq('qabul_yili', yil);
      const { data, error } = await q.limit(1);
      if (error) return null;
      return (data && data[0]) || null;
    } catch (e) { return null; }
  },

  // Qabul vaqtining Toshkent bo'yicha yili (bazadagi qabul_yili ustuni bilan bir xil hisob)
  _qabulYili(qabul_vaqt) {
    let d;
    if (!qabul_vaqt) d = new Date();
    else if (/Z$|[+-]\d\d:\d\d$/.test(qabul_vaqt)) d = new Date(qabul_vaqt);
    else d = new Date(String(qabul_vaqt).length <= 10 ? qabul_vaqt + 'T00:00:00+05:00' : qabul_vaqt + ':00+05:00');
    if (isNaN(d)) return null;
    return new Date(d.getTime() + 5 * 3600000).getUTCFullYear();
  },

  _ktBandXato(kt_no, qabul_vaqt) {
    const err = new Error(t('registry.ktTaken', { kt: kt_no, year: DB._qabulYili(qabul_vaqt) || '' }));
    err.code = 'KT_TAKEN';
    return err;
  },

  // O'tkazilgan bemor yangi muassasada qabul qilinganda marshrutni yozamiz.
  // Shu sabab o'tkir yo'naltirish endi transfer_log ga tushadi va "Marshrut"
  // sahifasidagi oqim matritsasida ko'rinadi.
  async marshrutQabulYoz(oldRow, yangiMuassasa, qabulVaqtIso) {
    if (!oldRow?.kt_no || !yangiMuassasa || !qabulVaqtIso) return;
    try {
      const mavjud = await TransferLog.getByKtNo(oldRow.kt_no, oldRow.id).catch(() => []);
      // Yuboruvchi tomon allaqachon yozgan bo'lsa — takrorlamaymiz
      if (mavjud.some(r => (r.muassasa_ga || '') === yangiMuassasa)) return;
      const d = new Date(new Date(qabulVaqtIso).getTime() + 5 * 3600000);
      const rec = {
        kt_no: oldRow.kt_no,
        ...(oldRow.id ? { qabul_id: oldRow.id } : {}),
        muassasa_dan: oldRow.muassasa || '',
        muassasa_ga: yangiMuassasa,
        sana: d.toISOString().slice(0, 10),
        vaqt: d.toISOString().slice(11, 16)
      };
      // vaqt ustuni hali qo'shilmagan bazalarda usiz yozamiz
      await TransferLog.add(rec).catch(() => {
        const { vaqt, ...noVaqt } = rec;
        return TransferLog.add(noVaqt);
      });
    } catch (e) { /* marshrut yozuvi ixtiyoriy — saqlashni to'xtatmaydi */ }
  },

  // Infarkt CRUD
  // Klinik qaror yordamchisining saqlanadigan natijasi (insult_qabul va infarkt_qabul)
  CDSS_USTUNLAR: ['cdss_versiya','cdss_vaqt','cdss_daraja','cdss_kodlar','cdss_xulosa','cdss_tavsiya','cdss_profilaktika'],

  // CDSS.saqlashUchun() natijasidan faqat bazadagi ustunlarni ajratadi
  cdssMaydonlari(obj) {
    const r = {};
    for (const k of DB.CDSS_USTUNLAR) if (obj && obj[k] !== undefined) r[k] = obj[k];
    return r;
  },

  // Xato "cdss_* ustuni topilmadi" bo'lsa, shu maydonlarni olib tashlaydi va true qaytaradi
  _cdssUstunYoq(error, clean) {
    const m = String(error?.message || '');
    const bor = DB.CDSS_USTUNLAR.some(k => clean[k] !== undefined);
    if (!bor || !/cdss_/.test(m) || !(error.code === 'PGRST204' || error.code === '42703' || /column/i.test(m))) return false;
    for (const k of DB.CDSS_USTUNLAR) delete clean[k];
    return true;
  },

  async infarktQabul(data) {
    const user = await Auth.getUser();
    // Faqat mavjud ustunlarni yuboramiz
    const allowed = [
      'viloyat','muassasa','kt_no','qabul_vaqt','murojaat_yoli','yuborgan_muassasa',
      'fio','tugilgan_yil','tugilgan_sana','jins','vazn','boy',
      'fuqarolik','yashash_viloyat','yashash_tuman','chet_el_davlati',
      'aha_bali','simptom_vaqt','birlamchi_yoki_takroriy',
      'infarkt_turi','killip','qon_bosimi','puls','ekg_vaqti','ekg_vaqti_ts','troponin','kkfmb','grace_bali',
      'ekg_natija','xavf_omil',
      'tez_yordam_kelgan_vaqt','tlt_vaqt','pci_vaqt',
      'muolaja_turi','angio_natija','otkazilgan_muassasa','otkazish_sababi',
      'dinamika_muolaja_turi','dinamika_izoh','reperfuziya_rad_sababi',
      'shifokor_fio','shifokor_tel','status',
      ...DB.CDSS_USTUNLAR
    ];
    const clean = {};
    for (const k of allowed) {
      if (data[k] !== undefined) clean[k] = data[k];
    }
    if (clean.fio) clean.fio = Utils.normalizeFio(clean.fio);
    // INTEGER maydonlar: bo'sh string → null
    if (clean.grace_bali === '' || clean.grace_bali === null) delete clean.grace_bali;
    else if (clean.grace_bali !== undefined) clean.grace_bali = parseInt(clean.grace_bali) || null;
    // (kt_no, muassasa) juftligi takrorlansa:
    //   - AVTOMATIK raqam bo'lsa  → yangisini o'ylab topamiz (5 urinish)
    //   - QO'LDA yozilgan raqam bo'lsa → jimgina almashtirmaymiz, xato ko'rsatamiz
    //     (aks holda kasallik tarixi qog'ozidagi raqam bilan reyestr bog'lanmay qoladi)
    if (typeof clean.kt_no === 'string') clean.kt_no = clean.kt_no.trim();
    const _avto = /^[A-Z]+-\d{6}-\d+$/.test(clean.kt_no || '');
    for (let attempt = 0; attempt < (_avto ? 5 : 1); attempt++) {
      if (attempt > 0) clean.kt_no = Utils.generateKtNo(clean.muassasa || '');
      const { data: result, error } = await getSupabase()
        .from('infarkt_qabul')
        .insert({ ...clean, user_id: user?.id })
        .select()
        .single();
      if (!error) return result;
      // Klinik qaror yordamchisi ustunlari bazada hali bo'lmasa — ularsiz qayta yozamiz
      if (DB._cdssUstunYoq(error, clean)) { attempt--; continue; }
      // 23505 = unique_violation; constraint nomi o'zgarsa ham ishlaydi
      const isKtDup = error.code === '23505' || error.message?.includes('kt_no');
      if (!isKtDup) throw error;
    }
    throw DB._ktBandXato(clean.kt_no, clean.qabul_vaqt);
  },

  // Ro'yxat uchun faqat kerakli ustunlar (select * emas)
  _LIST_COLS_INF: 'id,kt_no,fio,tugilgan_sana,tugilgan_yil,jins,viloyat,muassasa,qabul_vaqt,status,infarkt_turi,muolaja_turi,killip,otkazilgan_muassasa,created_at',

  async infarktList(filters = {}) {
    const cols = filters.allCols ? '*' : DB._LIST_COLS_INF;
    const pageSize = filters.pageSize || 50;
    const page     = filters.page     || 0;

    const applyFilters = (q) => {
      if (filters.status)   q = q.eq('status',   filters.status);
      if (filters.viloyat)  q = q.eq('viloyat',  filters.viloyat);
      if (filters.muassasa) q = q.eq('muassasa', filters.muassasa);
      if (filters.muolaja)  q = q.eq('muolaja_turi', filters.muolaja);
      if (filters.tashxis) {
        // Eski yozuvlarda qisqa ('STEMI'), yangilarida to'liq nom saqlangan — ikkalasini qamraymiz
        const t = filters.tashxis;
        if (t === 'STEMI')       q = q.or('infarkt_turi.eq.STEMI,infarkt_turi.ilike.%elevatsiya bilan%');
        else if (t === 'NSTEMI') q = q.or('infarkt_turi.eq.NSTEMI,infarkt_turi.ilike.%elevatsiyasiz%');
        else if (t === 'AMI')    q = q.ilike('infarkt_turi', '%miokard%');
        else                     q = q.eq('infarkt_turi', t);
      }
      if (filters.from)     q = q.gte('qabul_vaqt', filters.from);
      if (filters.to)       q = q.lte('qabul_vaqt', filters.to);
      if (filters.search) { const s = filters.search.replace(/[,()*%_.\\]/g, '').trim(); if (s) q = q.or(`fio.ilike.%${s}%,kt_no.ilike.%${s}%,muassasa.ilike.%${s}%`); }
      return q;
    };

    if (filters.from || filters.to) {
      // Paginate in 1000-row batches to bypass Supabase server max-rows=1000 hard cap
      let allData = [], offset = 0;
      while (true) {
        const q = applyFilters(
          getSupabase().from('infarkt_qabul').select(cols).order('created_at', { ascending: false })
        ).range(offset, offset + 999);
        const { data, error } = await q;
        if (error) { if (error.code === 'PGRST103') break; throw error; }
        if (!data || data.length === 0) break;
        allData = allData.concat(data);
        if (data.length < 1000) break;
        offset += 1000;
      }
      return { data: allData, count: allData.length };
    }

    const q = applyFilters(
      getSupabase().from('infarkt_qabul').select(cols, { count: 'exact' }).order('created_at', { ascending: false })
    ).range(page * pageSize, page * pageSize + pageSize - 1);
    const { data, error, count } = await q;
    if (error) {
      if (error.code === 'PGRST103') return { data: [], count: 0 };
      throw error;
    }
    return { data: data || [], count: count || 0 };
  },

  // kt_no bo'yicha qidirish: avval aniq mos, topilmasa bo'shliq/belgi farqlariga chidamli qidiruv
  // id berilsa — aniq qabul yozuvi (K/T raqami muassasalar orasida takrorlanadi).
  async _byKtNo(table, kt_no, id) {
    const p = await Profile.getCurrent();
    const sb = getSupabase();
    const run = async (build) => {
      let q = build(sb.from(table).select('*')).order('created_at', { ascending: false });
      if (p?.role !== 'super_admin' && p?.viloyat) q = q.eq('viloyat', p.viloyat);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    };
    if (id) {
      const byId = await run(q => q.eq('id', id));
      if (byId.length) return byId[0];
    }
    let data = await run(q => q.eq('kt_no', kt_no));
    if (data.length === 0) {
      // Bo'shliq/ko'rinmas belgi farqi bo'lsa ham topamiz
      const like = String(kt_no).trim().replace(/[%_]/g, '\\$&').replace(/\s+/g, '%');
      if (like) data = await run(q => q.ilike('kt_no', `%${like}%`));
    }
    if (data.length === 0) throw new Error('Bemor topilmadi');
    if (data.length > 1) showToast(`⚠️ "${kt_no}" raqamli ${data.length} ta bemor bor — eng oxirgi kiritilgani ochildi`, 'warning', 7000);
    return data[0];
  },

  async infarktByKtNo(kt_no, id) {
    return DB._byKtNo('infarkt_qabul', kt_no, id);
  },

  async infarktUpdate(kt_no, updates) {
    const p = await Profile.getCurrent();
    const sb = getSupabase();
    // Duplikat kt_no bo'lsa faqat bitta (eng oxirgi) yozuv yangilanishi uchun id orqali
    let idq = sb.from('infarkt_qabul').select('id').eq('kt_no', kt_no).order('created_at', { ascending: false }).limit(1);
    if (p?.role !== 'super_admin' && p?.viloyat) idq = idq.eq('viloyat', p.viloyat);
    const { data: rows, error: idErr } = await idq;
    if (idErr) throw idErr;
    if (!rows || rows.length === 0) throw new Error('Bemor topilmadi');
    const { data, error } = await sb.from('infarkt_qabul').update(updates).eq('id', rows[0].id).select();
    if (error) throw error;
    // RLS o'zgartirishni rad etsa — yangilangan qator qaytmaydi. Oldin bu
    // "Cannot coerce the result to a single JSON object" degan tushunarsiz
    // PostgREST xatosiga aylanardi.
    if (!data || !data.length) throw new Error(DB._ruxsatXatosi(rows[0]));
    return data[0];
  },

  // O'zgartirishga ruxsat bo'lmaganda tushunarli xabar
  _ruxsatXatosi(row) {
    return "Bu yozuvni o'zgartirishga ruxsat yo'q.\n\n" +
      "Bemor boshqa viloyat yozuvi bo'lishi mumkin — ko'rish mumkin, lekin " +
      "tahrirlashni faqat o'sha viloyat shifokori yoki administrator bajaradi.\n\n" +
      "Agar bemor sizniki bo'lsa — profilingizdagi viloyat to'g'ri ko'rsatilganini " +
      "tekshiring (Sozlamalar) yoki administratorga murojaat qiling.";
  },

  // Insult CRUD
  async insultQabul(data) {
    const user = await Auth.getUser();
    // Faqat mavjud ustunlarni yuboramiz
    const allowed = [
      'viloyat','muassasa','kt_no','qabul_vaqt','murojaat_yoli','yuborgan_muassasa',
      'fio','tugilgan_yil','tugilgan_sana','jins','vazn','boy',
      'fuqarolik','yashash_viloyat','yashash_tuman','chet_el_davlati',
      'simptom_vaqt','birlamchi_yoki_takroriy','nihss_qabul','gcs_bali','insult_turi','qon_bosimi','puls',
      'xavf_omil','aha_bali',
      'mskt','mskt_angiografiya','okklyuziya_segmenti','muolaja_turi','otkazilgan_muassasa',
      'aspects_c','aspects_l','aspects_ic','aspects_i',
      'aspects_m1','aspects_m2','aspects_m3','aspects_m4','aspects_m5','aspects_m6','aspects_baholandi',
      'tez_yordam_kelgan_vaqt','kt_vaqti','trombolizis_vaqti','trombektomiya_vaqti',
      'dinamika_muolaja_turi','dinamika_izoh','reperfuziya_rad_sababi',
      'shifokor_fio','shifokor_tel','status',
      ...DB.CDSS_USTUNLAR
    ];
    const clean = {};
    for (const k of allowed) {
      if (data[k] !== undefined) clean[k] = data[k];
    }
    if (clean.fio) clean.fio = Utils.normalizeFio(clean.fio);
    // (kt_no, muassasa) juftligi takrorlansa:
    //   - AVTOMATIK raqam bo'lsa  → yangisini o'ylab topamiz (5 urinish)
    //   - QO'LDA yozilgan raqam bo'lsa → jimgina almashtirmaymiz, xato ko'rsatamiz
    //     (aks holda kasallik tarixi qog'ozidagi raqam bilan reyestr bog'lanmay qoladi)
    if (typeof clean.kt_no === 'string') clean.kt_no = clean.kt_no.trim();
    const _avto = /^[A-Z]+-\d{6}-\d+$/.test(clean.kt_no || '');
    for (let attempt = 0; attempt < (_avto ? 5 : 1); attempt++) {
      if (attempt > 0) clean.kt_no = Utils.generateKtNo(clean.muassasa || '');
      const { data: result, error } = await getSupabase()
        .from('insult_qabul')
        .insert({ ...clean, user_id: user?.id })
        .select()
        .single();
      if (!error) return result;
      // Klinik qaror yordamchisi ustunlari bazada hali bo'lmasa — ularsiz qayta yozamiz
      if (DB._cdssUstunYoq(error, clean)) { attempt--; continue; }
      // 23505 = unique_violation; constraint nomi o'zgarsa ham ishlaydi
      const isKtDup = error.code === '23505' || error.message?.includes('kt_no');
      if (!isKtDup) throw error;
    }
    throw DB._ktBandXato(clean.kt_no, clean.qabul_vaqt);
  },

  _LIST_COLS_INS: 'id,kt_no,fio,tugilgan_sana,tugilgan_yil,jins,viloyat,muassasa,qabul_vaqt,status,insult_turi,muolaja_turi,nihss_qabul,otkazilgan_muassasa,created_at',

  // INSULT NAZORAT botiga yuborish: holat (RPC) va yuborish (Edge Function, ruxsatni server tekshiradi)
  async insultBotHolat(id) {
    const { data, error } = await getSupabase().rpc('get_insult_bot_holat', { p_id: id });
    if (error) throw error;
    return (data && data[0]) || null;
  },

  // «Nazorat yubora oladi» galochkasi (faqat super admin boshqaradi)
  async insultNazoratRuxsatim() {
    const { data, error } = await getSupabase().rpc('insult_nazorat_ruxsatim');
    if (error) throw error;
    return data === true;
  },

  async insultNazoratShifokorlar() {
    const { data, error } = await getSupabase().rpc('insult_nazorat_shifokorlar');
    if (error) throw error;
    return (data || []).map(r => (typeof r === 'string' ? r : r.insult_nazorat_shifokorlar));
  },

  async insultNazoratRuxsatSaqla(profilId, ruxsat) {
    const { data, error } = await getSupabase().rpc('insult_nazorat_ruxsat_saqla', { p_profil: profilId, p_ruxsat: !!ruxsat });
    if (error) throw error;
    return data === true;
  },

  async insultBotYubor(id) {
    const { data, error } = await getSupabase().functions.invoke('insult-bot-yuborish', { body: { id } });
    if (!error) return data;
    let body = null;
    try { body = await error.context.json(); } catch (e) { /* tarmoq xatosi */ }
    const err = new Error((body && body.error) || t('bot.networkError'));
    err.code = body && body.code;
    throw err;
  },

  // Yuborilgan bemorga yangi bog'lash kodi (eski kod bekor bo'ladi)
  async insultBotYangiKod(id) {
    const { data, error } = await getSupabase().functions.invoke('insult-bot-yuborish', { body: { id, amal: 'yangi_kod' } });
    if (!error) return data;
    let body = null;
    try { body = await error.context.json(); } catch (e) { /* tarmoq xatosi */ }
    const err = new Error((body && body.error) || t('bot.networkError'));
    err.code = body && body.code;
    throw err;
  },

  async insultSavollar() {
    return this.insultNazorat(null, 'savollar');
  },

  // Super admin: shifokorlar bo'yicha nazoratdagi bemorlar (bot bazasidan)
  async insultNazoratHisobot() {
    return this.insultNazorat(null, 'hisobot');
  },

  async insultNazorat(id, amal, extra = {}) {
    const { data, error } = await getSupabase().functions.invoke('insult-bot-nazorat', { body: { id, amal, ...extra } });
    if (!error) return data;
    let body = null;
    try { body = await error.context.json(); } catch (e) { /* tarmoq xatosi */ }
    const err = new Error((body && body.error) || t('bot.networkError'));
    err.code = body && body.code;
    throw err;
  },

  async insultList(filters = {}) {
    const cols = filters.allCols ? '*' : DB._LIST_COLS_INS;
    const pageSize = filters.pageSize || 50;
    const page     = filters.page     || 0;

    const applyFilters = (q) => {
      if (filters.status)   q = q.eq('status',   filters.status);
      if (filters.viloyat)  q = q.eq('viloyat',  filters.viloyat);
      if (filters.muassasa) q = q.eq('muassasa', filters.muassasa);
      if (filters.muolaja)  q = q.eq('muolaja_turi', filters.muolaja);
      if (filters.tashxis)  q = q.eq('insult_turi', filters.tashxis);
      if (filters.from)     q = q.gte('qabul_vaqt', filters.from);
      if (filters.to)       q = q.lte('qabul_vaqt', filters.to);
      if (filters.search) { const s = filters.search.replace(/[,()*%_.\\]/g, '').trim(); if (s) q = q.or(`fio.ilike.%${s}%,kt_no.ilike.%${s}%,muassasa.ilike.%${s}%`); }
      return q;
    };

    if (filters.from || filters.to) {
      // Paginate in 1000-row batches to bypass Supabase server max-rows=1000 hard cap
      let allData = [], offset = 0;
      while (true) {
        const q = applyFilters(
          getSupabase().from('insult_qabul').select(cols).order('created_at', { ascending: false })
        ).range(offset, offset + 999);
        const { data, error } = await q;
        if (error) { if (error.code === 'PGRST103') break; throw error; }
        if (!data || data.length === 0) break;
        allData = allData.concat(data);
        if (data.length < 1000) break;
        offset += 1000;
      }
      return { data: allData, count: allData.length };
    }

    const q = applyFilters(
      getSupabase().from('insult_qabul').select(cols, { count: 'exact' }).order('created_at', { ascending: false })
    ).range(page * pageSize, page * pageSize + pageSize - 1);
    const { data, error, count } = await q;
    if (error) {
      if (error.code === 'PGRST103') return { data: [], count: 0 };
      throw error;
    }
    return { data: data || [], count: count || 0 };
  },

  async insultByKtNo(kt_no, id) {
    return DB._byKtNo('insult_qabul', kt_no, id);
  },

  async insultUpdate(kt_no, updates) {
    const p = await Profile.getCurrent();
    const sb = getSupabase();
    // Duplikat kt_no bo'lsa faqat bitta (eng oxirgi) yozuv yangilanishi uchun id orqali
    let idq = sb.from('insult_qabul').select('id').eq('kt_no', kt_no).order('created_at', { ascending: false }).limit(1);
    if (p?.role !== 'super_admin' && p?.viloyat) idq = idq.eq('viloyat', p.viloyat);
    const { data: rows, error: idErr } = await idq;
    if (idErr) throw idErr;
    if (!rows || rows.length === 0) throw new Error('Bemor topilmadi');
    const { data, error } = await sb.from('insult_qabul').update(updates).eq('id', rows[0].id).select();
    if (error) throw error;
    if (!data || !data.length) throw new Error(DB._ruxsatXatosi(rows[0]));
    return data[0];
  },

  // Chiqarish
  async insultChiqarish(data) {
    const sb = getSupabase();
    // Bitta bemorda bitta varaqa — qayta to'ldirilsa eskisi almashtiriladi (takroriy bo'lmasin)
    await sb.from('insult_chiqarish').delete().eq('kt_no', data.kt_no);
    const { data: result, error } = await sb.from('insult_chiqarish').insert(data);
    if (error) throw error;
    return result;
  },

  // ===== ПҚ-20 OYLIK SHAKL =====
  // ЎМИ  = infarkt registri, FAQAT STEMI va NSTEMI (AMI kirmaydi)
  // ЎЦВК = insult registri (ishemik, gemorragik, TIA)
  async pq20Oylik(fromISO, toISO, muassasa) {
    const sb = getSupabase();
    const olish = async (t, cols) => {
      let q = sb.from(t).select(cols).gte('qabul_vaqt', fromISO).lt('qabul_vaqt', toISO);
      if (muassasa) q = q.eq('muassasa', muassasa);
      const { data, error } = await q.limit(5000);
      if (error) throw error;
      return data || [];
    };
    const infCols = 'kt_no,fio,tugilgan_sana,tugilgan_yil,jins,yashash_viloyat,yashash_tuman,' +
      'viloyat,muassasa,qabul_vaqt,simptom_vaqt,tez_yordam_kelgan_vaqt,ekg_vaqti_ts,' +
      'tlt_vaqt,pci_vaqt,infarkt_turi,muolaja_turi,otkazilgan_muassasa,status';
    const insCols = 'kt_no,fio,tugilgan_sana,tugilgan_yil,jins,yashash_viloyat,yashash_tuman,' +
      'viloyat,muassasa,qabul_vaqt,simptom_vaqt,tez_yordam_kelgan_vaqt,kt_vaqti,' +
      'trombolizis_vaqti,trombektomiya_vaqti,insult_turi,mskt,mskt_angiografiya,' +
      'muolaja_turi,otkazilgan_muassasa,status';
    const [infHammasi, ins] = await Promise.all([
      olish('infarkt_qabul', infCols),
      olish('insult_qabul', insCols)
    ]);
    // AMI chiqarib tashlanadi — ЎМИ faqat STEMI va NSTEMI
    const inf = infHammasi.filter(r => /stemi/i.test(r.infarkt_turi || ''));

    // O'lim vaqtini hisoblash uchun chiqarish sanalari
    const ktList = [...inf, ...ins].filter(r => r.status === 'vafot').map(r => r.kt_no);
    const chiqMap = new Map();
    if (ktList.length) {
      const [ci, cs] = await Promise.all([
        sb.from('infarkt_chiqarish').select('kt_no,chiqish_sana').in('kt_no', ktList),
        sb.from('insult_chiqarish').select('kt_no,chiqish_sana').in('kt_no', ktList)
      ]);
      [...(ci.data || []), ...(cs.data || [])].forEach(c => chiqMap.set(c.kt_no, c.chiqish_sana));
    }
    return { inf, ins, chiqMap, tashlangan: infHammasi.length - inf.length };
  },

  // ===== ROL RUXSATLARI (galochkalar) =====
  // Jadval hali yaratilmagan bo'lsa bo'sh ro'yxat qaytadi — panel yashiriladi.
  async rolRuxsatlari() {
    const { data, error } = await getSupabase()
      .from('rol_ruxsatlari').select('rol,amal,ruxsat');
    if (error) return [];
    return data || [];
  },

  async rolRuxsatSaqla(rol, amal, ruxsat) {
    const { error } = await getSupabase().rpc('rol_ruxsat_saqla', {
      p_rol: rol, p_amal: amal, p_ruxsat: !!ruxsat
    });
    if (error) throw error;
    return true;
  },

  // Bemorni chiqarish. Shifokorda jadvalni to'g'ridan-to'g'ri o'zgartirish
  // ruxsati yo'q (tahrirlash yopiq) — chiqarish shu SECURITY DEFINER
  // funksiya orqali bajariladi. U faqat status va otkazilgan_muassasa ni
  // yangilaydi hamda chiqarish varaqasini yozadi.
  // RPC hali o'rnatilmagan bo'lsa — eski yo'l bilan ishlaydi (admin/super_admin uchun).
  // qabulId — aynan qaysi qabul ekanini bildiradi: raqam har yili qaytadan boshlanadi,
  // shu sabab faqat raqam bo'yicha bemor noaniq bo'lishi mumkin.
  async bemorChiqarish(turi, kt_no, status, otkazilganMuassasa, chiqarish, qabulId) {
    const { data, error } = await getSupabase().rpc('bemor_chiqarish', {
      p_turi: turi,
      p_kt_no: kt_no,
      p_status: status,
      p_otkazilgan_muassasa: otkazilganMuassasa || null,
      p_chiqarish: chiqarish || null,
      p_qabul_id: qabulId || null
    });
    if (!error) return data;
    // Funksiya bazada yo'q — eski yo'lga qaytamiz
    const yoq = error.code === 'PGRST202' || /does not exist|not find the function/i.test(error.message || '');
    if (!yoq) throw error;
    if (turi === 'infarkt') {
      await DB.infarktUpdate(kt_no, { status, otkazilgan_muassasa: otkazilganMuassasa || null,
        ...(chiqarish?.otkazish_sababi ? { otkazish_sababi: chiqarish.otkazish_sababi } : {}) });
      if (chiqarish) { const { otkazish_sababi, ...varaqa } = chiqarish; await DB.infarktChiqarish({ ...varaqa, kt_no }); }
    } else {
      await DB.insultUpdate(kt_no, { status, otkazilgan_muassasa: otkazilganMuassasa || null,
        ...(chiqarish?.otkazish_sababi ? { otkazish_sababi: chiqarish.otkazish_sababi } : {}) });
      if (chiqarish) { const { otkazish_sababi, ...varaqa } = chiqarish; await DB.insultChiqarish({ ...varaqa, kt_no }); }
    }
    return null;
  },

  async infarktChiqarish(data) {
    const sb = getSupabase();
    // Bitta bemorda bitta varaqa — qayta to'ldirilsa eskisi almashtiriladi (takroriy bo'lmasin)
    await sb.from('infarkt_chiqarish').delete().eq('kt_no', data.kt_no);
    const { data: result, error } = await sb.from('infarkt_chiqarish').insert(data);
    if (error) throw error;
    return result;
  },

  // Davolash
  async davolashQosh(data) {
    const { data: result, error } = await getSupabase()
      .from('davolash').insert(data).select().single();
    if (error) throw error;
    return result;
  },

  async davolashList(registr_turi, kt_no) {
    const { data, error } = await getSupabase()
      .from('davolash')
      .select('*')
      .eq('registr_turi', registr_turi)
      .eq('kt_no', kt_no)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async davolashUpdate(id, updates) {
    const { data, error } = await getSupabase()
      .from('davolash').update(updates).eq('id', id).select().single();
    if (error) throw error;
    return data;
  },

  // Holat baholash
  async holatBaholashQosh(data) {
    const { data: result, error } = await getSupabase()
      .from('holat_baxolash').insert(data).select().single();
    if (error) throw error;
    return result;
  },

  async holatBaholashList(registr_turi, kt_no) {
    const { data, error } = await getSupabase()
      .from('holat_baxolash')
      .select('*')
      .eq('registr_turi', registr_turi)
      .eq('kt_no', kt_no)
      .order('vaqt', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  // Kuzatuv (Follow-up)
  async addKuzatuv(data) {
    const { data: result, error } = await getSupabase()
      .from('kuzatuv').insert(data).select().single();
    if (error) throw error;
    return result;
  },

  async getKuzatuv(kt_no, qabulId) {
    let q = getSupabase()
      .from('kuzatuv')
      .select('*')
      .eq('kt_no', kt_no);
    if (qabulId) q = q.or(`qabul_id.eq.${qabulId},qabul_id.is.null`);
    const { data, error } = await q.order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  // qabulId berilsa — faqat shu qabulga bog'langan (yoki hali bog'lanmagan eski) yozuvlar.
  async getDinamikaMuolajalar(kt_no, qabulId) {
    let q = getSupabase()
      .from('dinamika_muolajalar')
      .select('*')
      .eq('kt_no', kt_no);
    if (qabulId) q = q.or(`qabul_id.eq.${qabulId},qabul_id.is.null`);
    const { data, error } = await q.order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async addDinamikaMuolaja(data) {
    const { data: result, error } = await getSupabase()
      .from('dinamika_muolajalar')
      .insert(data)
      .select()
      .single();
    if (error) throw error;
    return result;
  },

  async updateDinamikaMuolaja(id, updates) {
    // Faqat ruxsat etilgan maydonlar
    const allowed = ['muolaja_turi', 'izoh', 'shifokor_fio', 'created_at'];
    const clean = {};
    allowed.forEach(k => { if (updates[k] !== undefined) clean[k] = updates[k]; });
    const { error } = await getSupabase()
      .from('dinamika_muolajalar')
      .update(clean)
      .eq('id', id);
    if (error) throw error;
  },

  async deleteDinamikaMuolaja(id) {
    const { error } = await getSupabase()
      .from('dinamika_muolajalar')
      .delete()
      .eq('id', id);
    if (error) throw error;
  },

  async getHolatDinamikasi(kt_no, qabulId) {
    let q = getSupabase()
      .from('holat_dinamikasi').select('*').eq('kt_no', kt_no);
    if (qabulId) q = q.or(`qabul_id.eq.${qabulId},qabul_id.is.null`);
    const { data, error } = await q.order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async addHolatDinamikasi(data) {
    const { data: result, error } = await getSupabase()
      .from('holat_dinamikasi').insert(data).select().single();
    if (error) throw error;
    return result;
  },

  async getNavbatchiJurnal(kt_no, qabulId) {
    let q = getSupabase()
      .from('navbatchi_jurnal').select('*').eq('kt_no', kt_no);
    if (qabulId) q = q.or(`qabul_id.eq.${qabulId},qabul_id.is.null`);
    const { data, error } = await q.order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async addNavbatchiJurnal(data) {
    const { data: result, error } = await getSupabase()
      .from('navbatchi_jurnal').insert(data).select().single();
    if (error) throw error;
    return result;
  },

  // Dashboard stats
  async getDashboardStats(overrideViloyat, overrideMuassasa, dateFrom, dateTo, snapshot = false) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    // Bugungi sana: O'zbekiston vaqti (UTC+5) da 00:00 dan 23:59 gacha
    // UTC+5 => bugungi 00:00 UZT = UTC 19:00 (kecha), 23:59 UZT = UTC 18:59 (bugun)
    const nowUzt = new Date();
    const uztOffset = 5 * 60; // daqiqada
    const localMs = nowUzt.getTime() + uztOffset * 60000;
    const uztDate = new Date(localMs);
    const yy = uztDate.getUTCFullYear();
    const mm = String(uztDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(uztDate.getUTCDate()).padStart(2, '0');
    // Bugungi 00:00 UZT = shu kecha UTC 19:00
    const todayISO    = `${yy}-${mm}-${dd}T00:00:00+05:00`;
    const todayEndISO = `${yy}-${mm}-${dd}T23:59:59.999999+05:00`;

    // Barcha statistikani bitta RPC chaqiruvida olamiz (14 ta alohida so'rov o'rniga)
    const { data: rpcData, error: rpcErr } = await getSupabase().rpc(snapshot ? 'get_dashboard_snapshot' : 'get_dashboard_stats', {
      p_viloyat:     viloyat || null,
      p_muassasa:    overrideMuassasa || null,
      p_today_start: todayISO,
      p_today_end:   todayEndISO,
      p_from:        dateFrom || null,
      p_to:          dateTo   || null
    });
    if (rpcErr) throw rpcErr;
    const s = (snapshot ? rpcData?.stats : rpcData) || {};
    const stats = {
      jamiInfarkt:        s.jami_infarkt        || 0,
      jamiInsult:         s.jami_insult         || 0,
      jami:              (s.jami_infarkt         || 0) + (s.jami_insult         || 0),
      infarktAktiv:       s.aktiv_infarkt       || 0,
      insultAktiv:        s.aktiv_insult        || 0,
      vafotInfarkt:       s.vafot_infarkt       || 0,
      vafotInsult:        s.vafot_insult        || 0,
      vafot:             (s.vafot_infarkt        || 0) + (s.vafot_insult        || 0),
      chiqarilganInfarkt: s.chiqarildi_infarkt  || 0,
      chiqarilganInsult:  s.chiqarildi_insult   || 0,
      infarktBugun:       s.bugun_infarkt       || 0,
      insultBugun:        s.bugun_insult        || 0,
      kritikInfarkt:      s.kritik_infarkt      || 0,
      kritikInsult:       s.kritik_insult       || 0,
      otkazilganInfarkt:  s.otkazildi_infarkt   || 0,
      otkazilganInsult:   s.otkazildi_insult    || 0,
      otkazildi:         (s.otkazildi_infarkt    || 0) + (s.otkazildi_insult    || 0),
      // Infarkt klinik
      stemi:              s.stemi               || 0,
      stemiDavol:         s.stemi_davol         || 0,
      stemiVafot:         s.stemi_vafot         || 0,
      nstemi:             s.nstemi              || 0,
      nstemiDavol:        s.nstemi_davol        || 0,
      nstemiVafot:        s.nstemi_vafot        || 0,
      miokard:            s.miokard             || 0,
      miokardDavol:       s.miokard_davol       || 0,
      miokardVafot:       s.miokard_vafot       || 0,
      koronar:            s.koronar             || 0,
      koronarDavol:       s.koronar_davol       || 0,
      koronarVafot:       s.koronar_vafot       || 0,
      trombolizis:        s.trombolizis         || 0,
      trombolizisDavol:   s.trombolizis_davol   || 0,
      trombolizisVafot:   s.trombolizis_vafot   || 0,
      medikamentoz:       s.medikamentoz_inf    || 0,
      medikamentozDavol:  s.medikamentoz_inf_davol || 0,
      medikamentozVafot:  s.medikamentoz_inf_vafot || 0,
      // Insult klinik
      ishemik:                s.ishemik             || 0,
      ishemikDavol:           s.ishemik_davol       || 0,
      ishemikVafot:           s.ishemik_vafot       || 0,
      gemorragik:             s.gemorragik          || 0,
      gemorragikDavol:        s.gemorragik_davol    || 0,
      gemorragikVafot:        s.gemorragik_vafot    || 0,
      tia:                    s.tia                 || 0,
      tiaDavol:               s.tia_davol           || 0,
      tiaVafot:               s.tia_vafot           || 0,
      mskt:                   s.mskt                || 0,
      msktDavol:              s.mskt_davol          || 0,
      msktVafot:              s.mskt_vafot          || 0,
      trombektomiya:          s.trombektomiya       || 0,
      trombektomiyaDavol:     s.trombektomiya_davol || 0,
      trombektomiyaVafot:     s.trombektomiya_vafot || 0,
      insultMedikamentoz:       s.medikamentoz_ins        || 0,
      insultMedikamentozDavol:  s.medikamentoz_ins_davol  || 0,
      insultMedikamentozVafot:  s.medikamentoz_ins_vafot  || 0,
    };
    if (!snapshot) return stats;
    if (!rpcData?.flows || !Array.isArray(rpcData.regions) || !Array.isArray(rpcData.sources)) throw new Error('Dashboard snapshot unavailable');
    for (const [d, suffix] of [['infarkt','Infarkt'],['insult','Insult']]) {
      const flow = TreatmentFlow.validate(rpcData.flows[d]);
      const count = outcome => flow.rows.filter(r=>r.outcome===outcome).reduce((n,r)=>n+r.n,0);
      if (flow.total!==stats['jami'+suffix] || count('Vafot etdi')!==stats['vafot'+suffix] ||
          count('__active__')!==stats[d+'Aktiv'] || count("Boshqa shifoxonaga o'tkazildi")!==stats['otkazilgan'+suffix]) {
        throw new Error('Dashboard totals do not reconcile');
      }
      const released=r=>!['__active__','Vafot etdi',"Boshqa shifoxonaga o'tkazildi"].includes(r.outcome);
      if(flow.rows.filter(released).reduce((n,r)=>n+r.n,0)!==stats['chiqarilgan'+suffix]) throw new Error('Discharge totals do not reconcile');
      const categories=d==='infarkt' ? {
        stemi:r=>r.subtype==='STEMI',nstemi:r=>r.subtype==='NSTEMI',miokard:r=>r.subtype==='AMI',
        koronar:r=>r.initial.includes('KAG'),trombolizis:r=>r.initial.includes('TLT'),medikamentoz:r=>r.initial==='Medikamentoz davo'
      } : {ishemik:r=>r.subtype==='Ishemik insult',gemorragik:r=>r.subtype==='Gemorragik insult',tia:r=>r.subtype==='TIA',
        trombektomiya:r=>/trombektom|tromboekstraksiya|tromboaspiratsiya/i.test(r.initial),insultMedikamentoz:r=>r.initial==='Medikamentoz (konservativ) davo'};
      for(const [key,predicate] of Object.entries(categories)) {
        const rows=flow.rows.filter(predicate), sum=rows=>rows.reduce((n,r)=>n+r.n,0);
        stats[key]=sum(rows);stats[key+'Davol']=sum(rows.filter(released));stats[key+'Vafot']=sum(rows.filter(r=>r.outcome==='Vafot etdi'));
      }
    }
    const rows=APP_CONFIG.MUROJAAT_YOLLARI.map(source=>({source,infarkt:0,insult:0}));
    const unknown={source:null,infarkt:0,insult:0};
    for(const row of rpcData.sources) {
      const target=rows.find(r=>r.source===row.source)||unknown;
      target.infarkt+=row.infarkt; target.insult+=row.insult;
    }
    if(unknown.infarkt||unknown.insult) rows.push(unknown);
    if(rows.reduce((n,r)=>n+r.infarkt+r.insult,0)!==stats.jami ||
       rpcData.regions.reduce((n,r)=>n+r.jami,0)!==stats.jami) throw new Error('Dashboard breakdown totals do not reconcile');
    const groups=['75+','60-74','45-59','30-44','≤29'];
    const ageSex={},risks={};
    for(const d of ['infarkt','insult']) {
      ageSex[d]={groups,data:Object.fromEntries(groups.map(g=>[g,{mTotal:0,fTotal:0,mDeath:0,fDeath:0}]))};
      for(const row of rpcData.ageSex.filter(r=>r.registr===d)) {
        const g=ageSex[d].data[row.yosh_guruhi],prefix=row.jins==='male'?'m':row.jins==='female'?'f':null;
        if(g&&prefix) {g[prefix+'Total']+=row.jami;g[prefix+'Death']+=row.vafot;}
      }
      risks[d]=rpcData.risks.filter(r=>r.registr===d).map(r=>[r.omil,r.cnt]);
    }
    return {stats,flows:rpcData.flows,generatedAt:rpcData.generatedAt,ageSex,risks,demographics:rpcData.demographics,
      regions:rpcData.regions.map(r=>[r.nom,r.jami,r.infarkt_count,r.insult_count]),sources:{total:stats.jami,rows},
      filters:{region:viloyat||'',facility:overrideMuassasa||'',from:dateFrom||'',to:dateTo||''}};
  },

  // Count admission records, not unique patients. HEAD keeps patient data off the wire.
  async getAdmissionSources(overrideViloyat, overrideMuassasa, dateFrom, dateTo) {
    const p = await Profile.getCurrent();
    if (!p) throw new Error('Profile unavailable');
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p.role === 'super_admin' ? null : p.viloyat));
    const sources = APP_CONFIG.MUROJAAT_YOLLARI;
    const count = async (table, source) => {
      let q = getSupabase().from(table).select('id', { count: 'exact', head: true });
      if (overrideMuassasa) q = q.eq('muassasa', overrideMuassasa);
      else if (viloyat) q = q.eq('viloyat', viloyat);
      if (dateFrom) q = q.gte('qabul_vaqt', dateFrom);
      if (dateTo) q = q.lte('qabul_vaqt', dateTo);
      // Older records used typographic apostrophes; keep them in the same category.
      if (source !== undefined) q = q.in('murojaat_yoli', [...new Set([source, ...['‘', '’', 'ʻ', 'ʼ'].map(mark => source.replace(/'/g, mark))])]);
      const result = await q;
      if (result.error) throw result.error;
      if (!Number.isSafeInteger(result.count) || result.count < 0) throw new Error('Admission count unavailable');
      return result.count;
    };
    const counts = await Promise.all(['infarkt_qabul', 'insult_qabul'].map(table =>
      Promise.all([count(table), ...sources.map(source => count(table, source))])
    ));
    const rows = sources.map((source, i) => ({ source, infarkt: counts[0][i + 1], insult: counts[1][i + 1] }));
    const unknown = counts.map(values => values[0] - values.slice(1).reduce((sum, n) => sum + n, 0));
    if (unknown.some(n => n < 0)) throw new Error('Admission counts changed; retry');
    if (unknown.some(n => n > 0)) rows.push({ source: null, infarkt: unknown[0], insult: unknown[1] });
    return { total: counts[0][0] + counts[1][0], rows };
  },

  // Drilldown fetches only non-identifying dimensions, using the same RLS client.
  async getAdmissionSourceRegions(disease, source, overrideViloyat, overrideMuassasa, dateFrom, dateTo) {
    if (!['infarkt', 'insult'].includes(disease)) throw new Error('Invalid disease');
    if (source !== null && !APP_CONFIG.MUROJAAT_YOLLARI.includes(source)) throw new Error('Invalid source');
    const p = await Profile.getCurrent();
    if (!p) throw new Error('Profile unavailable');
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p.role === 'super_admin' ? null : p.viloyat));
    const variants = value => [...new Set([value, ...['‘', '’', 'ʻ', 'ʼ'].map(mark => value.replace(/'/g, mark))])];
    const known = new Set(APP_CONFIG.MUROJAAT_YOLLARI.flatMap(variants));
    const records = await DB.fetchAllPages(() => {
      let q = getSupabase().from(`${disease}_qabul`).select('viloyat,murojaat_yoli', { count: 'exact' }).order('id');
      if (overrideMuassasa) q = q.eq('muassasa', overrideMuassasa);
      else if (viloyat) q = q.eq('viloyat', viloyat);
      if (dateFrom) q = q.gte('qabul_vaqt', dateFrom);
      if (dateTo) q = q.lte('qabul_vaqt', dateTo);
      if (source !== null) q = q.in('murojaat_yoli', variants(source));
      // Bog'langan o'tkazilgan bemor (davomi boshqa muassasada) — dashboard RPC lari bilan bir xil qoida:
      // super_admin/rahbar/admin uchun respublikada har doim, viloyatda davomi ham o'sha viloyatda bo'lsa
      // bir marta sanaladi; muassasa kesimida va shifokor (user) uchun o'zgarmaydi.
      if (!overrideMuassasa && ['super_admin', 'rahbar', 'admin'].includes(p.role)) {
        q = viloyat
          ? q.or(`davomi_qabul_id.is.null,davomi_viloyat.is.null,davomi_viloyat.neq."${String(viloyat).replace(/"/g, '\\"')}"`)
          : q.is('davomi_qabul_id', null);
      }
      return q;
    });
    const counts = new Map();
    for (const row of records) {
      if (source === null && known.has(row.murojaat_yoli)) continue;
      const region = row.viloyat || null;
      counts.set(region, (counts.get(region) || 0) + 1);
    }
    const rows = [...counts].map(([region, count]) => ({ region, count })).sort((a, b) => b.count - a.count || String(a.region).localeCompare(String(b.region)));
    return { total: rows.reduce((sum, row) => sum + row.count, 0), rows };
  },

  // Last 30 days trend — RPC orqali (Toshkent UTC+5 da)
  async getTrend30(overrideViloyat, overrideMuassasa) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const { data, error } = await getSupabase().rpc('get_trend_30', {
      p_viloyat:  viloyat || null,
      p_muassasa: overrideMuassasa || null
    });
    if (error) throw error;
    const rows = data || [];
    const labels  = rows.map(r => r.sana.slice(5));
    const infData = rows.map(r => r.infarkt_count || 0);
    const insData = rows.map(r => r.insult_count  || 0);
    return { labels, infData, insData };
  },

  // Last 12 months trend — RPC orqali
  async getTrend12Month(overrideViloyat, overrideMuassasa) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const { data, error } = await getSupabase().rpc('get_trend_12month', {
      p_viloyat:  viloyat || null,
      p_muassasa: overrideMuassasa || null
    });
    if (error) throw error;
    const monthNames = ['Yan','Fev','Mar','Apr','May','Iyn','Iyl','Avg','Sen','Okt','Noy','Dek'];
    const rows = data || [];
    const labels  = rows.map(r => `${monthNames[parseInt(r.oy.split('-')[1]) - 1]} ${r.oy.split('-')[0]}`);
    const infData = rows.map(r => Number(r.infarkt_count) || 0);
    const insData = rows.map(r => Number(r.insult_count)  || 0);
    return { labels, infData, insData };
  },

  // Risk factors distribution — RPC orqali
  async getRiskFactors(overrideViloyat, overrideMuassasa, dateFrom, dateTo) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const { data, error } = await getSupabase().rpc('get_risk_factors', {
      p_viloyat:  viloyat || null,
      p_muassasa: overrideMuassasa || null
    });
    if (error) throw error;
    const rows = data || [];
    const inf = rows.filter(r => r.registr === 'infarkt').map(r => [r.omil, r.cnt]);
    const ins = rows.filter(r => r.registr === 'insult').map(r => [r.omil, r.cnt]);
    return { infarkt: inf, insult: ins };
  },

  // Recent patients
  async getRecentPatients(limit = 10, overrideViloyat, overrideMuassasa) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const eqViloyat = (q) => overrideMuassasa ? q.eq('muassasa', overrideMuassasa) : (viloyat ? q.eq('viloyat', viloyat) : q);
    const infCols = 'kt_no,fio,tugilgan_yil,jins,muassasa,viloyat,qabul_vaqt,created_at,status,infarkt_turi,muolaja_turi';
    const insCols = 'kt_no,fio,tugilgan_yil,jins,muassasa,viloyat,qabul_vaqt,created_at,status,insult_turi,muolaja_turi';
    const [{ data: inf }, { data: ins }] = await Promise.all([
      eqViloyat(getSupabase().from('infarkt_qabul').select(infCols).order('created_at', { ascending: false }).limit(limit)),
      eqViloyat(getSupabase().from('insult_qabul').select(insCols).order('created_at', { ascending: false }).limit(limit))
    ]);
    const combined = [
      ...(inf || []).map(r => ({ ...r, _type: 'infarkt' })),
      ...(ins || []).map(r => ({ ...r, _type: 'insult' }))
    ];
    combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return combined.slice(0, limit);
  },

  // 15+ kun davolanayotganlar
  // Uzoq vaqt "davolanmoqda" bo'lib turgan bemorlar, muassasa bo'yicha.
  // Amalda bular ko'pincha chiqarilgan, lekin tizimda belgilanmagan bemorlar.
  async getLongStayPatients(overrideViloyat, overrideMuassasa, kunlar = 15) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const eqViloyat = (q) => overrideMuassasa ? q.eq('muassasa', overrideMuassasa) : (viloyat ? q.eq('viloyat', viloyat) : q);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (Number(kunlar) || 15));
    const cutoffISO = cutoff.toISOString();
    const [{ data: inf }, { data: ins }] = await Promise.all([
      eqViloyat(getSupabase().from('infarkt_qabul').select('kt_no,fio,tugilgan_yil,muassasa,viloyat,qabul_vaqt,status,infarkt_turi').eq('status', 'active').lte('qabul_vaqt', cutoffISO)),
      eqViloyat(getSupabase().from('insult_qabul').select('kt_no,fio,tugilgan_yil,muassasa,viloyat,qabul_vaqt,status,insult_turi').eq('status', 'active').lte('qabul_vaqt', cutoffISO))
    ]);
    const all = [
      ...(inf || []).map(r => ({ ...r, _type: 'infarkt' })),
      ...(ins || []).map(r => ({ ...r, _type: 'insult' }))
    ];
    // Muassasa bo'yicha guruhlash
    const map = {};
    all.forEach(r => {
      const key = r.muassasa || r.viloyat || 'Noma\'lum';
      if (!map[key]) map[key] = { muassasa: key, bemorlar: [] };
      const days = Math.floor((new Date() - new Date(r.qabul_vaqt)) / 86400000);
      map[key].bemorlar.push({ ...r, kunlar: days });
    });
    return Object.values(map).sort((a, b) => b.bemorlar.length - a.bemorlar.length);
  },

  // Jins bo'yicha vafot foizi — RPC orqali
  async getGenderMortality(overrideViloyat, overrideMuassasa) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const { data, error } = await getSupabase().rpc('get_gender_mortality', {
      p_viloyat:  viloyat || null,
      p_muassasa: overrideMuassasa || null
    });
    if (error) throw error;
    const rows = data || [];
    const build = (registr) => {
      const r = { male: 0, female: 0, maleDeath: 0, femaleDeath: 0 };
      rows.filter(x => x.registr === registr).forEach(x => {
        if (x.jins === 'male')   { r.male   = x.jami; r.maleDeath   = x.vafot; }
        if (x.jins === 'female') { r.female = x.jami; r.femaleDeath = x.vafot; }
      });
      return r;
    };
    return { infarkt: build('infarkt'), insult: build('insult') };
  },

  // Demographics
  async getDemographics(overrideViloyat, overrideMuassasa) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const { data, error } = await getSupabase().rpc('get_demographics', { p_viloyat: viloyat || null, p_muassasa: overrideMuassasa || null });
    if (error) {
      console.error('getDemographics RPC xato:', error.message);
      return {
        infarkt: { male: 0, female: 0, ages: { '≤29': 0, '30-44': 0, '45-59': 0, '60-74': 0, '75+': 0 } },
        insult:  { male: 0, female: 0, ages: { '≤29': 0, '30-44': 0, '45-59': 0, '60-74': 0, '75+': 0 } }
      };
    }
    return data;
  },

  // Age-Sex Pyramid ma'lumotlari — RPC orqali
  async getAgeSexPyramid(overrideViloyat, overrideMuassasa) {
    const p = await Profile.getCurrent();
    const viloyat = overrideMuassasa ? null : (overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat));
    const { data, error } = await getSupabase().rpc('get_age_sex_pyramid', {
      p_viloyat:  viloyat || null,
      p_muassasa: overrideMuassasa || null
    });
    const AGE_GROUPS = ['75+', '60-74', '45-59', '30-44', '≤29'];
    const emptyPyramid = () => {
      const res = {};
      AGE_GROUPS.forEach(g => { res[g] = { mTotal: 0, fTotal: 0, mDeath: 0, fDeath: 0 }; });
      return { groups: AGE_GROUPS, data: res };
    };
    if (error) {
      console.error('getAgeSexPyramid xato:', error.message);
      return { infarkt: emptyPyramid(), insult: emptyPyramid() };
    }
    const buildPyramid = (registr) => {
      const res = {};
      AGE_GROUPS.forEach(g => { res[g] = { mTotal: 0, fTotal: 0, mDeath: 0, fDeath: 0 }; });
      (data || []).filter(r => r.registr === registr).forEach(r => {
        const g = r.yosh_guruhi;
        if (!res[g]) return;
        if (r.jins === 'male')   { res[g].mTotal += r.jami; res[g].mDeath += r.vafot; }
        if (r.jins === 'female') { res[g].fTotal += r.jami; res[g].fDeath += r.vafot; }
      });
      return { groups: AGE_GROUPS, data: res };
    };
    return { infarkt: buildPyramid('infarkt'), insult: buildPyramid('insult') };
  },

  // Viloyat (yoki Muassasa) distribution — RPC orqali
  async getMuassasaStats(viloyat, dateFrom, dateTo) {
    // Supabase 1000-qator cheklovi — batch loop bilan hammasini olamiz
    const fetchAll = table => DB.fetchAllPages(opts => {
      let q = getSupabase().from(table).select('muassasa', opts).eq('viloyat', viloyat).order('id');
      if (dateFrom) q = q.gte('qabul_vaqt', dateFrom);
      if (dateTo)   q = q.lte('qabul_vaqt', dateTo);
      return q;
    });
    const [infData, insData] = await Promise.all([fetchAll('infarkt_qabul'), fetchAll('insult_qabul')]);
    const map = {};
    (infData||[]).forEach(r => { if (!map[r.muassasa]) map[r.muassasa] = {inf:0,ins:0}; map[r.muassasa].inf++; });
    (insData||[]).forEach(r => { if (!map[r.muassasa]) map[r.muassasa] = {inf:0,ins:0}; map[r.muassasa].ins++; });
    return Object.entries(map).map(([nom, v]) => [nom, v.inf+v.ins, v.inf, v.ins]);
  },

  async getViloyatStats(overrideViloyat, dateFrom, dateTo) {
    const p = await Profile.getCurrent();
    const userViloyat = overrideViloyat !== undefined ? overrideViloyat : (p?.role === 'super_admin' ? null : p?.viloyat);
    const params = { p_viloyat: userViloyat || null };
    if (dateFrom) params.p_from = dateFrom;
    if (dateTo)   params.p_to   = dateTo;
    const { data, error } = await getSupabase().rpc('get_viloyat_stats', params);
    if (error) throw error;
    return (data || []).map(r => [r.nom, r.jami, r.infarkt_count, r.insult_count]);
  },

  // Muassasa imkoniyatlari (MSKT/Angiografiya) — filtrlangan ro'yxat
  async getMuassasalarFiltered(talab = null, viloyat = null) {
    const { data, error } = await getSupabase().rpc('get_muassasalar_filtered', {
      p_talab: talab,
      p_viloyat: viloyat
    });
    if (error) throw error;
    return data || [];
  },

  // ===== MUASSASA QO'SHISH / O'CHIRISH (faqat super_admin) =====
  // RPC ikkala manbaga ham yozadi: muassasalar jadvali (hisobot join'lari)
  // va muassasa_overrides (formalardagi ochiluvchi ro'yxat).
  async muassasaQosh(nomi, viloyat, daraja, mskt, angio) {
    const { data, error } = await getSupabase().rpc('muassasa_qosh', {
      p_nomi: nomi, p_viloyat: viloyat,
      p_daraja: daraja || null, p_mskt: !!mskt, p_angio: !!angio
    });
    if (error) throw error;
    return data;
  },

  // Yozuvi bor muassasani o'chirmaydi — RPC xato qaytaradi
  async muassasaOchir(id) {
    const { data, error } = await getSupabase().rpc('muassasa_ochir', { p_id: id });
    if (error) throw error;
    return data;
  },

  // Yozuvi bor muassasani iste'moldan chiqarish: tarix saqlanadi,
  // yangi formalarda ko'rinmaydi
  async muassasaYashir(id, yashir) {
    const { data, error } = await getSupabase().rpc('muassasa_yashir', {
      p_id: id, p_yashir: !!yashir
    });
    if (error) throw error;
    return data;
  },

  async muassasaIshlatilgan(nomi) {
    const { data, error } = await getSupabase().rpc('get_muassasa_ishlatilgan', { p_nomi: nomi });
    if (error) throw error;
    return data || {};
  },

  // Imkoniyat galochkalarini saqlash (faqat super_admin, RPC ichida tekshiriladi)
  async setMuassasaImkoniyat(items) {
    const { data, error } = await getSupabase().rpc('set_muassasa_imkoniyat', {
      p_items: items
    });
    if (error) throw error;
    return data;
  },

  // ===== MARSHRUT (v_marshrut ustidagi RPC'lar) =====
  // Agregatsiya serverda — 8000+ qator brauzerga tortilmaydi.
  async marshrutXulosa(viloyat, from, to) {
    const { data, error } = await getSupabase().rpc('get_marshrut_xulosa', {
      p_viloyat: viloyat || null, p_from: from || null, p_to: to || null
    });
    if (error) throw error;
    return data || [];
  },

  async marshrutMatritsa(bosqich, viloyat, from, to, limit = 50) {
    const { data, error } = await getSupabase().rpc('get_marshrut_matritsa', {
      p_bosqich: bosqich || null, p_viloyat: viloyat || null,
      p_from: from || null, p_to: to || null, p_limit: limit
    });
    if (error) throw error;
    return data || [];
  },

  async marshrutAudit(viloyat, from, to, limit = 200) {
    const { data, error } = await getSupabase().rpc('get_marshrut_audit', {
      p_viloyat: viloyat || null, p_from: from || null, p_to: to || null, p_limit: limit
    });
    if (error) throw error;
    return data || [];
  },

  // Bitta muassasaning imkoniyatlari (null = jadvalda topilmadi/jadval yo'q)
  async getMuassasaImkoniyat(nomi) {
    if (!nomi) return null;
    try {
      const { data, error } = await getSupabase()
        .from('muassasalar')
        .select('mskt_bor,angiografiya_bor')
        .eq('nomi', nomi)
        .maybeSingle();
      if (error) return null;
      return data;
    } catch (e) { return null; }
  },

  // Muolaja bemor yotgan muassasada angiografiya apparatini talab qiladimi
  // (o'tkazish variantlari talab qilmaydi — bemor apparatli muassasaga yuboriladi)
  muolajaAngioKerak(muolaja) {
    const s = (muolaja || '').toLowerCase();
    if (!s || s.startsWith('boshqa muassasaga')) return false;
    return s.includes('kag') || s.includes('angiograf') || s.includes('stentlash') ||
           s.includes('tlbap') || s.includes('trombektomiya') || s.includes('tromboekstraksiya') ||
           s.includes('tromboaspiratsiya');
  },

  // O'tkazish sababi matnidan qaysi imkoniyat kerakligini aniqlaydi
  muassasaTalab(sabab) {
    const s = (sabab || '').toLowerCase();
    if (s.includes('mskt')) return 'mskt';
    if (s.includes('angiograf') || s.includes('kag') || s.includes('endovaskul')) return 'angiografiya';
    return null;
  },

  // PQ-20 rasmiy hisoboti — bitta RPC, ikkala jadvalni ham JSON da qaytaradi
  async getPQ20Hisobot(muassasa, viloyat, fromISO, toISO) {
    const { data, error } = await getSupabase().rpc('get_pq20_hisobot', {
      p_muassasa: muassasa || null,
      p_viloyat:  viloyat  || null,
      p_from:     fromISO  || null,
      p_to:       toISO    || null
    });
    if (error) throw error;
    return data;
  },

  // Detailed Registry Stats (Viloyat or Muassasa level)
  async getRegistryStats(type, viloyat = null) {
    const sb = getSupabase();
    const fn = type === 'infarkt' ? 'get_infarkt_registry_stats' : 'get_insult_registry_stats';

    const { data, error } = await sb.rpc(fn, { p_viloyat: viloyat });
    if (error) throw error;

    const stats = {};

    if (viloyat && APP_CONFIG.MUASSASALAR[viloyat]) {
      APP_CONFIG.MUASSASALAR[viloyat].forEach(m => {
        stats[m] = { name: m, jami: 0, aktiv: 0, vafot: 0, chiqarildi: 0, otkazildi: 0 };
      });
    }

    const norm = (s) => s.toLowerCase().replace(/ttb|shtb|emergency department|politravma markazi|filiali|shoshilinch tibbiy yordam/g, '').trim();

    (data || []).forEach(r => {
      let key = r.name;
      if (!key) return;
      if (viloyat && !stats[key]) {
        const nKey = norm(key);
        const match = Object.keys(stats).find(name => norm(name) === nKey || norm(name).includes(nKey) || nKey.includes(norm(name)));
        if (match) key = match;
      }
      if (!stats[key]) stats[key] = { name: key, jami: 0, aktiv: 0, vafot: 0, chiqarildi: 0, otkazildi: 0 };
      stats[key].jami += Number(r.jami);
      stats[key].aktiv += Number(r.aktiv);
      stats[key].vafot += Number(r.vafot);
      stats[key].chiqarildi += Number(r.chiqarildi);
      stats[key].otkazildi += Number(r.otkazildi);
    });

    return Object.values(stats).sort((a, b) => b.jami - a.jami || a.name.localeCompare(b.name));
  },

  async fixInstitutionNames() {
    // Muassasa nomlarini APP_CONFIG.MUASSASALAR ro'yxatiga moslash
    const sb = getSupabase();
    let updatedCount = 0;
    const clean = (s) => s.toLowerCase().replace(/ttb|shtb|emergency department|politravma markazi|filiali|shoshilinch tibbiy yordam/g, '').trim();

    for (const table of ['infarkt_qabul', 'insult_qabul']) {
      // Faqat noto'g'ri muassasa nomlari bo'lgan qatorlarni olamiz
      const { data: distinct, error } = await sb.from(table)
        .select('viloyat, muassasa')
        .not('muassasa', 'is', null)
        .order('viloyat');
      if (error) continue;

      // Unikal (viloyat, muassasa) juftlarini olib ishlash
      const seen = new Set();
      for (const rec of (distinct || [])) {
        const key = `${rec.viloyat}|${rec.muassasa}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const newList = APP_CONFIG.MUASSASALAR[rec.viloyat] || [];
        if (newList.includes(rec.muassasa)) continue;
        const cOld = clean(rec.muassasa);
        const match = newList.find(m => clean(m) === cOld || clean(m).includes(cOld) || cOld.includes(clean(m)));
        if (match && match !== rec.muassasa) {
          const { count } = await sb.from(table).update({ muassasa: match })
            .eq('viloyat', rec.viloyat).eq('muassasa', rec.muassasa)
            .select('id', { count: 'exact', head: true });
          updatedCount += count || 0;
        }
      }
    }
    return updatedCount;
  }
};

// ==================== TRANSFER LOG ====================
const TransferLog = {
  // qabulId berilsa — faqat shu qabulga bog'langan (yoki eski bog'lanmagan) yozuvlar
  async getByKtNo(kt_no, qabulId) {
    let q = getSupabase()
      .from('transfer_log')
      .select('*')
      .eq('kt_no', kt_no);
    if (qabulId) q = q.or(`qabul_id.eq.${qabulId},qabul_id.is.null`);
    const { data, error } = await q.order('sana', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async add(record) {
    const { error } = await getSupabase().from('transfer_log').insert(record);
    if (error) throw error;
  },

  async remove(id) {
    const { error } = await getSupabase().from('transfer_log').delete().eq('id', id);
    if (error) throw error;
  }
};

// ==================== TELEGRAM ====================
const Telegram = {

  // Joriy foydalanuvchi access token bilan header (server auth uchun)
  async _authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    try {
      const { data } = await getSupabase().auth.getSession();
      const token = data?.session?.access_token;
      if (token) h['Authorization'] = `Bearer ${token}`;
    } catch(e) {}
    return h;
  },

  async notify(patient, type) {
    try {
      const text = Telegram.buildMessage(patient, type);

      const res = await fetch('/api/telegram', {
        method: 'POST',
        headers: await Telegram._authHeaders(),
        body: JSON.stringify({ type, text })
      });

      const json = await res.json();

      if (res.ok && json.ok) {
        showToast('📱 Telegram xabar yuborildi!', 'success', 3000);
      } else {
        const errMsg = json.error || "Noma'lum xato";
        showToast(`⚠️ Telegram xato: ${errMsg}`, 'warning', 6000);
      }
    } catch (e) {
      showToast(`⚠️ Telegram ulanmadi: ${e.message}`, 'warning', 6000);
    }
  },

  // Dinamik (kuzatuv) muolaja qo'shilganda xabar — bemor kartasidan chaqiriladi
  async notifyDinamika(patient, type, muolaja, shifokor, otkazilganMuassasa) {
    try {
      const tesc = s => s ? String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') : '';
      const emoji = type === 'infarkt' ? '🫀' : '🧠';
      const isOtk = (muolaja || '').includes("Boshqa muassasaga o'tkazildi");
      const pad = n => String(n).padStart(2,'0');
      // UZT (UTC+5) formatida sana-vaqt
      const fmt = (iso) => {
        if (!iso) return '—';
        const dt = new Date(iso);
        if (isNaN(dt)) return '—';
        const z = new Date(dt.getTime() + 5*3600000);
        return `${pad(z.getUTCDate())}.${pad(z.getUTCMonth()+1)}.${z.getUTCFullYear()} ${pad(z.getUTCHours())}:${pad(z.getUTCMinutes())}`;
      };
      const vaqtStr = fmt(new Date().toISOString());
      const qabulStr = fmt(patient.qabul_vaqt);
      const tashxis = type === 'infarkt' ? patient.infarkt_turi : patient.insult_turi;
      // O'tkazish sababini muolaja matnidan ajratamiz
      const dashIdx = (muolaja || '').indexOf('—');
      const sabab = (isOtk && dashIdx > -1) ? muolaja.slice(dashIdx + 1).trim() : '';

      const text = `${emoji} <b>${isOtk ? "BEMOR O'TKAZILDI" : 'YANGI MUOLAJA (dinamika)'}</b>
━━━━━━━━━━━━━━━━━━━━━━
📍 <b>Viloyat:</b> ${tesc(patient.viloyat) || '—'}
🏥 <b>Muassasa:</b> ${tesc(patient.muassasa) || '—'}
📋 <b>K/T No:</b> <code>${tesc(patient.kt_no) || '—'}</code>
👤 <b>Bemor:</b> ${tesc(patient.fio) || '—'}
━━━━━━━━━━━━━━━━━━━━━━
<b>QABUL MA'LUMOTLARI</b>
🕐 <b>Kelgan vaqti:</b> ${qabulStr}
${type === 'infarkt' ? '🔴' : '🔵'} <b>Tashxis:</b> ${tesc(tashxis) || '—'}
💊 <b>Dastlabki muolaja:</b> ${tesc(patient.muolaja_turi) || '—'}
━━━━━━━━━━━━━━━━━━━━━━
${isOtk ? `<b>O'TKAZISH</b>
➡️ <b>Qayerga:</b> ${tesc(otkazilganMuassasa) || '—'}
📝 <b>Sabab:</b> ${tesc(sabab) || tesc(muolaja)}` : `<b>YANGI MUOLAJA</b>
💉 <b>Muolaja:</b> ${tesc(muolaja)}`}
🕐 <b>Vaqt:</b> ${vaqtStr}
👨‍⚕️ <b>Shifokor:</b> ${tesc(shifokor) || '—'}
━━━━━━━━━━━━━━━━━━━━━━`;

      const res = await fetch('/api/telegram', {
        method: 'POST',
        headers: await Telegram._authHeaders(),
        body: JSON.stringify({ type, text })
      });
      const json = await res.json().catch(() => ({}));
      if (!(res.ok && json.ok)) {
        showToast(`⚠️ Telegram xato: ${json.error || "Noma'lum"}`, 'warning', 5000);
      }
    } catch (e) {
      showToast(`⚠️ Telegram ulanmadi: ${e.message}`, 'warning', 5000);
    }
  },

  // Test funksiyasi — brauzer konsolidan chaqirish uchun: Telegram.test('infarkt')
  async test(type = 'infarkt') {
    const text = `✅ RSHTYOIM test xabari — ${new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}`;
    const res = await fetch('/api/telegram', {
      method: 'POST',
      headers: await Telegram._authHeaders(),
      body: JSON.stringify({ type, text })
    });
    const json = await res.json();
    if (res.ok && json.ok) {
      showToast('✅ Test xabar yuborildi!', 'success');
    } else {
      showToast(`❌ Test xato: ${json.error || ''}`, 'error', 8000);
    }
    return json;
  },

  // Savolnoma balli: "10 (yuqori xavf)" — 0–2 xavf yo'q, 3–8 past, 9+ yuqori
  ahaMatn(v, dash) {
    const n = Number(v);
    if (v == null || v === '' || !Number.isFinite(n)) return dash;
    if (n < 0 || n > 18) return String(v);
    return n < 3 ? `${n} (xavf mavjud emas)` : n <= 8 ? `${n} (o'rta xavf)` : `${n} (yuqori xavf)`;
  },

  buildMessage(patient, type) {
    // Telegram HTML da xavfli belgilarni tozalash
    const tesc = s => s ? String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') : '';

    const tugilgan = patient.tugilgan_sana || patient.tugilgan_yil || '';
    const age = tugilgan
      ? new Date().getFullYear() - parseInt(tugilgan.toString().slice(0, 4))
      : '?';

    const qabul = patient.qabul_vaqt
      ? (() => {
          const d = new Date(patient.qabul_vaqt);
          if (isNaN(d)) return String(patient.qabul_vaqt);
          const tz = new Date(d.getTime() + 5 * 60 * 60 * 1000);
          const pad = n => String(n).padStart(2, '0');
          return `${pad(tz.getUTCDate())}.${pad(tz.getUTCMonth()+1)}.${tz.getUTCFullYear()} ${pad(tz.getUTCHours())}:${pad(tz.getUTCMinutes())}`;
        })()
      : '—';

    const e = {
      heart:   '🫀', // 🫀
      brain:   '🧠', // 🧠
      pin:     '📍', // 📍
      hosp:    '🏥', // 🏥
      doc:     '👨‍⚕️', // 👨‍⚕️
      clip:    '📋', // 📋
      man:     '👨', // 👨
      woman:   '👩', // 👩
      red:     '🔴', // 🔴
      stetho:  '🩺', // 🩺
      pill:    '💊', // 💊
      inj:     '💉', // 💉
      chart:   '📊', // 📊
      clock:   '⏰',       // ⏰
      clock2:  '🕐', // 🕐
      warn:    '⚠️', // ⚠️
      test:    '🧪', // 🧪
      line:    '━━━━━━━━━━━━━━━━━━━━━━',
      dash:    '—'
    };

    const genderIcon = patient.jins === 'Ayol' ? e.woman : e.man;
    const dash = e.dash;
    const shifokor = tesc(patient.shifokor_fio) || dash;
    const shifokorTel = patient.shifokor_tel ? ` · 📞 ${tesc(patient.shifokor_tel)}` : '';
    const murojaat = tesc(patient.murojaat_yoli) || dash;
    const yuborgan = patient.yuborgan_muassasa ? ` (${tesc(patient.yuborgan_muassasa)})` : '';

    if (type === 'infarkt') {
      const killip = patient.killip || '';
      let kritik = '';
      if (killip.includes('III') || killip.includes('IV')) {
        kritik = `\n${e.warn} <b>DIQQAT: KRITIK HOLAT! (Killip ${killip.includes('IV') ? 'IV' : 'III'})</b>`;
      }
      const kagLine = patient.angio_natija
        ? `\n${e.test} <b>KAG natijasi:</b> ${patient.angio_natija}` : '';

      // GRACE Score — faqat NSTEMI uchun
      let graceLine = '';
      const isNSTEMI = (patient.infarkt_turi || '').toUpperCase().includes('NSTEMI');
      if (isNSTEMI && patient.grace_bali) {
        const g = parseInt(patient.grace_bali);
        let graceIcon, graceTavsiya;
        if (g > 140) {
          graceIcon    = '🔴';
          graceTavsiya = `Yuqori xavf (>3%) — KAG 24 soat ichida o'tkazilishi tavsiya etiladi`;
        } else if (g >= 109) {
          graceIcon    = '🟡';
          graceTavsiya = `O'rta xavf (1–3%) — KAG 72 soat ichida tavsiya etiladi`;
        } else {
          graceIcon    = '🟢';
          graceTavsiya = `Past xavf (<1%) — Konservativ davolash tavsiya etiladi`;
        }
        graceLine = `\n🧮${graceIcon} <b>GRACE Score: ${g} ball.</b> ${graceTavsiya}`;
      }

      return `${e.heart} <b>YANGI INFARKT BEMOR QABUL QILINDI</b>
${e.line}
${e.pin} <b>Viloyat:</b> ${tesc(patient.viloyat) || dash}
${e.hosp} <b>Muassasa:</b> ${tesc(patient.muassasa) || dash}
${e.doc} <b>Shifokor:</b> ${shifokor}${shifokorTel}
${e.clip} <b>K/T No:</b> <code>${tesc(patient.kt_no) || dash}</code>
${genderIcon} <b>Bemor:</b> ${tesc(patient.fio) || dash}, ${age} yosh, ${tesc(patient.jins) || dash}
🚑 <b>Murojaat yo'li:</b> ${murojaat}${yuborgan}
${e.red} <b>${tesc(patient.infarkt_turi) || dash}</b>
${e.stetho} <b>Killip:</b> ${tesc(killip) || dash}${graceLine}
${e.pill} <b>Muolaja:</b> ${tesc(patient.muolaja_turi) || dash}${kagLine}
${e.chart} <b>Savolnoma bali:</b> ${Telegram.ahaMatn(patient.aha_bali, dash)}
${e.clock} <b>Simptom:</b> ${tesc(patient.simptom_vaqt) || dash}
${e.clock2} <b>Qabul:</b> ${qabul}
${e.line}${kritik}`;

    } else {
      const nihss = patient.nihss_qabul ?? dash;
      const gcs   = patient.gcs_bali ?? patient.gcs_qabul ?? dash;
      let kritik = '';
      if (patient.nihss_qabul != null && patient.nihss_qabul >= 15) {
        kritik = `\n${e.warn} <b>DIQQAT: OG'IR HOLAT! (NIHSS = ${patient.nihss_qabul})</b>`;
      }
      const gcsN = parseInt(gcs);
      if (gcsN >= 3 && gcsN <= 9) {
        kritik += `\n🔴 <b>GCS ${gcsN}:</b> intubatsiya va sun'iy nafas olish apparatiga ulash tavsiya etiladi, reanimatsiyaga o'tkazing`;
      } else if (gcsN >= 10 && gcsN <= 12) {
        kritik += `\n🟡 <b>GCS ${gcsN}:</b> nafas va ong holatini uzluksiz kuzating, intubatsiyaga tayyor turing`;
      }

      // MSKT Angiografiya va ASPECTS — faqat Ishemik insult + Angiografiya Ha uchun
      const msktDone = Utils.msktDone(patient.mskt);
      const isIshemikInsult = (patient.insult_turi || '') === 'Ishemik insult';
      let msktAngioLine = '';
      if (msktDone && isIshemikInsult && patient.mskt_angiografiya) {
        msktAngioLine = `\n🔬 <b>MSKT Angiografiya:</b> ${patient.mskt_angiografiya}`;
      }
      let aspectsLine = '';
      if (msktDone && isIshemikInsult && patient.mskt_angiografiya === 'Ha') {
        const aKeys = ['aspects_c','aspects_l','aspects_ic','aspects_i','aspects_m1','aspects_m2','aspects_m3','aspects_m4','aspects_m5','aspects_m6'];
        const aLabels = { aspects_c:'C', aspects_l:'L', aspects_ic:'IC', aspects_i:'I', aspects_m1:'M1', aspects_m2:'M2', aspects_m3:'M3', aspects_m4:'M4', aspects_m5:'M5', aspects_m6:'M6' };
        const damaged = aKeys.filter(k => patient[k]);
        const ball = (patient.aspects_ball != null) ? patient.aspects_ball : (10 - damaged.length);
        const sign = ball >= 6 ? '(≥6)' : '(<6 ⚠️)';
        const hududlar = damaged.length ? ` — ${damaged.map(k=>aLabels[k]).join(', ')}` : '';
        aspectsLine = `\n🧮 <b>ASPECTS:</b> ${ball} ball ${sign}${hududlar}`;
      }

      return `${e.brain} <b>YANGI INSULT BEMOR QABUL QILINDI</b>
${e.line}
${e.pin} <b>Viloyat:</b> ${tesc(patient.viloyat) || dash}
${e.hosp} <b>Muassasa:</b> ${tesc(patient.muassasa) || dash}
${e.doc} <b>Shifokor:</b> ${shifokor}${shifokorTel}
${e.clip} <b>K/T №:</b> <code>${tesc(patient.kt_no) || dash}</code>
${genderIcon} <b>Bemor:</b> ${tesc(patient.fio) || dash}, ${age} yosh, ${tesc(patient.jins) || dash}
🚑 <b>Murojaat yo'li:</b> ${murojaat}${yuborgan}
${e.stetho} <b>Insult turi:</b> ${tesc(patient.insult_turi) || dash}
${e.chart} <b>NIHSS/GCS:</b> ${nihss} / ${gcs}
${e.clip} <b>Savolnoma bali:</b> ${Telegram.ahaMatn(patient.aha_bali, dash)}${msktAngioLine}${aspectsLine}
${e.clock} <b>Simptom:</b> ${tesc(patient.simptom_vaqt) || dash}
${e.inj} <b>Muolaja:</b> ${tesc(patient.muolaja_turi) || dash}
${e.clock2} <b>Qabul:</b> ${qabul}
${e.line}${kritik}`;
    }
  }
};

// ==================== REALTIME ====================
const Realtime = {
  _channels: {},

  async subscribeBemorlar(callback) {
    const sb = getSupabase();

    // Avval eski channelni o'chir (xato oldini olish uchun)
    if (this._channels['bemorlar']) {
      try {
        await sb.removeChannel(this._channels['bemorlar']);
      } catch (e) {
        console.warn('Realtime: eski channel o\'chirishda xato:', e.message);
      }
      delete this._channels['bemorlar'];
    }

    // Har safar yangi unikal channel nomi (takrorlanishni oldini oladi)
    const channelName = `bemorlar-changes-${Date.now()}`;

    const ch = sb.channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'infarkt_qabul' }, callback)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'insult_qabul' }, callback)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
        } else if (status === 'CHANNEL_ERROR') {
        }
      });

    this._channels['bemorlar'] = ch;
    return ch;
  },

  async unsubscribe(key) {
    if (this._channels[key]) {
      try {
        await getSupabase().removeChannel(this._channels[key]);
      } catch (e) {
        console.warn('Realtime unsubscribe xato:', e.message);
      }
      delete this._channels[key];
    }
  },

  async unsubscribeAll() {
    for (const k of Object.keys(this._channels)) {
      await this.unsubscribe(k);
    }
  }
};

// ==================== PROFILE ====================
const Profile = {
  _cache: {},
  async get(userId) {
    if (this._cache[userId]) return this._cache[userId];
    const sb = getSupabase();
    const { data, error } = await sb.from('profiles').select('*').eq('id', userId).single();
    if (error) {
      console.warn('Profile get error:', error);
      return null;
    }
    // 'rahbar' roli — respublika bo'yicha FAQAT O'QISH.
    // Ko'rish doirasi super_admin bilan bir xil bo'lishi uchun role ni shu yerda
    // 'super_admin' ga o'giramiz; haqiqiy rol real_role da qoladi.
    // Yozish huquqlari real_role bo'yicha tekshiriladi (pastdagi funksiyalar).
    // ASOSIY HIMOYA — bazadagi RESTRICTIVE RLS siyosatlari; bu faqat UI uchun.
    if (data && data.role === 'rahbar') {
      data.real_role = 'rahbar';
      data.role = 'super_admin';
    }
    if (data) this._cache[userId] = data;
    return data;
  },
  _muaSync: false,
  async getCurrent() {
    const user = await Auth.getUser();
    if (!user) return null;
    const p = await this.get(user.id);

    // Ro'yxatdan o'tishda tanlangan muassasa profilga ko'chirilmagan bo'lsa —
    // birinchi kirishda bir marta ko'chiramiz. (Profil qatorini baza triggeri
    // yaratadi; u faqat viloyatni ko'chiradi.) Siyosat muassasani bo'sh
    // bo'lgandagina yozishga ruxsat beradi, ya'ni qayta yozib yubormaydi.
    const meta = user.user_metadata || {};
    if (p && !this._muaSync && !(p.muassasa || '').trim() && (meta.muassasa || '').trim()) {
      this._muaSync = true;
      try {
        await getSupabase().from('profiles')
          .update({ muassasa: meta.muassasa }).eq('id', user.id);
        p.muassasa = meta.muassasa;
        this._cache[user.id] = p;
      } catch (e) { /* muhim emas — Sozlamalarda qo'lda tanlanadi */ }
    }
    return p;
  },
  // Yozuvlarda "shifokor" sifatida saqlanadigan nom.
  // Eski profillarda ism `full_name` da, yangilarida `fio` da bo'lishi mumkin.
  async currentName() {
    const p = await this.getCurrent();
    const user = await Auth.getUser();
    return (p?.fio || p?.full_name || user?.email || '').trim() || 'Noma\'lum';
  },
  // super_admin yoki admin bo'lsa true
  async isAdmin() {
    const p = await this.getCurrent();
    if (p?.real_role === 'rahbar') return false;
    return p?.role === 'admin' || p?.role === 'super_admin';
  },
  // Faqat super_admin uchun
  async isSuperAdmin() {
    const p = await this.getCurrent();
    if (p?.real_role === 'rahbar') return false;
    return p?.role === 'super_admin';
  },
  // Tahrirlash huquqi: super_admin va admin uchun
  async canEdit() {
    const p = await this.getCurrent();
    if (p?.real_role === 'rahbar') return false;
    return p?.role === 'admin' || p?.role === 'super_admin';
  },
  // Foydalanuvchilarni boshqarish: faqat super_admin
  async canManageUsers() {
    const p = await this.getCurrent();
    if (p?.real_role === 'rahbar') return false;
    return p?.role === 'super_admin';
  },
  // O'chirish huquqi: faqat super_admin
  async canDelete() {
    const p = await this.getCurrent();
    if (p?.real_role === 'rahbar') return false;
    return p?.role === 'super_admin';
  },
  async listAll() {
    return DB.fetchAllPages(opts => getSupabase().from('profiles').select('*', opts)
      .order('created_at', { ascending: false }).order('id'));
  },
  async setRole(userId, role) {
    const { data, error } = await getSupabase().from('profiles').update({ role }).eq('id', userId).select().single();
    if (error) throw error;
    this._cache[userId] = data;
    return data;
  },
  async setViloyat(userId, viloyat) {
    const { data, error } = await getSupabase().from('profiles').update({ viloyat }).eq('id', userId).select().single();
    if (error) throw error;
    this._cache[userId] = data;
    return data;
  },
  // "Qabul kutilmoqda" ro'yxati aynan shu maydon bo'yicha aniq ishlaydi
  async setMuassasa(userId, muassasa) {
    const { data, error } = await getSupabase().from('profiles').update({ muassasa }).eq('id', userId).select().single();
    if (error) throw error;
    this._cache[userId] = data;
    return data;
  },
  async deleteProfile(userId) {
    const { error } = await getSupabase().rpc('admin_delete_user', { target_user_id: userId });
    if (error) throw error;
    delete this._cache[userId];
  },

  async update(updates) {
    const user = await Auth.getUser();
    if (!user) throw new Error('Foydalanuvchi tizimga kirmagan');
    const { error } = await getSupabase()
      .from('profiles').update(updates).eq('id', user.id);
    if (error) throw error;
    delete this._cache[user.id];
  }
};

// ==================== MUASSASA CONFIG DB ====================
const MuassasaDB = {
  async getOverrides() {
    try {
      const { data, error } = await getSupabase()
        .from('muassasa_overrides').select('*').order('created_at');
      if (error) throw error;
      return data || [];
    } catch(e) {
      return [];
    }
  },

  async addOverride(viloyat, nomi, action) {
    const sb = getSupabase();
    const opposite = action === 'add' ? 'remove' : 'add';
    await sb.from('muassasa_overrides').delete()
      .eq('viloyat', viloyat).eq('nomi', nomi).eq('action', opposite);
    const { data: existing } = await sb.from('muassasa_overrides').select('id')
      .eq('viloyat', viloyat).eq('nomi', nomi).eq('action', action);
    if (existing && existing.length > 0) return;
    const { error } = await sb.from('muassasa_overrides').insert({ viloyat, nomi, action });
    if (error) throw error;
    // Yangi muassasa imkoniyat jadvalida ham ko'rinsin (galochkalar false bilan boshlanadi)
    if (action === 'add') {
      try {
        await sb.from('muassasalar').upsert({ nomi, viloyat }, { onConflict: 'nomi', ignoreDuplicates: true });
      } catch (e) { /* jadval/ruxsat hali yo'q bo'lsa — sync_muassasa_overrides.sql orqali keyin tushadi */ }
    }
  },

  async deleteOverride(id) {
    const { error } = await getSupabase().from('muassasa_overrides').delete().eq('id', id);
    if (error) throw error;
  },

  applyToConfig(overrides) {
    if (!APP_CONFIG._MUASSASALAR_BASE) {
      APP_CONFIG._MUASSASALAR_BASE = {};
      Object.keys(APP_CONFIG.MUASSASALAR).forEach(v => {
        APP_CONFIG._MUASSASALAR_BASE[v] = [...APP_CONFIG.MUASSASALAR[v]];
      });
    }
    const result = {};
    Object.keys(APP_CONFIG._MUASSASALAR_BASE).forEach(v => {
      result[v] = [...APP_CONFIG._MUASSASALAR_BASE[v]];
    });
    overrides.forEach(ov => {
      if (!result[ov.viloyat]) result[ov.viloyat] = [];
      if (ov.action === 'add' && !result[ov.viloyat].includes(ov.nomi)) {
        result[ov.viloyat].push(ov.nomi);
      } else if (ov.action === 'remove') {
        result[ov.viloyat] = result[ov.viloyat].filter(n => n !== ov.nomi);
      }
    });
    APP_CONFIG.MUASSASALAR = result;
  },

  async fetchAllRecords() {
    const sb = getSupabase();
    const cols = 'kt_no,fio,tugilgan_yil,viloyat,muassasa,qabul_vaqt,status,otkazilgan_muassasa';
    const fetchAll = table => DB.fetchAllPages(opts => sb.from(table).select(cols, opts).order('id'));
    const [infs, ins] = await Promise.all([
      fetchAll('infarkt_qabul'),
      fetchAll('insult_qabul')
    ]);
    return [
      ...infs.map(p => ({ ...p, _type: 'infarkt' })),
      ...ins.map(p => ({ ...p, _type: 'insult' }))
    ];
  },

  // Bir xil F.I.O + tug'ilgan yili + qabul sanasi (kun) bilan, bir xil muassasadagi yozuvlarni topadi
  findDuplicates(records) {
    const dupKey = (r) => {
      const fio = Utils.normalizeFio(r.fio || '').toLowerCase();
      const yil = r.tugilgan_yil || '';
      const sana = r.qabul_vaqt ? new Date(new Date(r.qabul_vaqt).getTime()+5*3600000).toISOString().slice(0, 10) : '';
      const muassasa = (r.muassasa || '').trim().toLowerCase();
      if (!fio || !sana || !muassasa) return null;
      return `${r._type}|${fio}|${yil}|${sana}|${muassasa}`;
    };
    const groups = {};
    for (const r of records) {
      const key = dupKey(r);
      if (!key) continue;
      (groups[key] = groups[key] || []).push(r);
    }
    return Object.values(groups).filter(g => g.length > 1);
  },

  // Barcha vaqt: FIO+tug'ilgan yil bo'yicha guruhlaydi, har guruhni duplicate/qayta_murojaat deb belgilaydi
  findAllDuplicates(records) {
    const normKey = (r) => {
      const fio = Utils.normalizeFio(r.fio || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const yil = String(r.tugilgan_yil || '').slice(0, 4);
      if (!fio || fio.length < 3 || !yil) return null;
      return `${fio}|${yil}`;
    };
    const groups = {};
    for (const r of records) {
      const key = normKey(r);
      if (!key) continue;
      (groups[key] = groups[key] || []).push(r);
    }
    return Object.values(groups)
      .filter(g => g.length > 1)
      .map(g => {
        const hasDup = g.some((a, i) =>
          g.slice(i + 1).some(b => {
            const sanaA = (a.qabul_vaqt || '').slice(0, 10);
            const sanaB = (b.qabul_vaqt || '').slice(0, 10);
            const mA = (a.muassasa || '').trim().toLowerCase();
            const mB = (b.muassasa || '').trim().toLowerCase();
            return sanaA && sanaB && sanaA === sanaB && mA === mB;
          })
        );
        return { records: g, type: hasDup ? 'duplicate' : 'qayta_murojaat' };
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'duplicate' ? -1 : 1;
        return b.records.length - a.records.length;
      });
  }
};
