-- Bemorga bog'liq jadvallar himoyasi.
-- Avval bu jadvallarda qoida "true" edi: tizimga kirgan har kim begona muassasa
-- yozuvini o'qiy, o'zgartira yoki o'chira olardi. Endi yozuv faqat bemorning o'zi
-- ko'rinadigan foydalanuvchiga ochiq (dinamika_muolajalar bilan bir xil tekshiruv).
--   ko'rish   — bemor ko'rinsa
--   qo'shish  — bemor ko'rinsa va rol rahbar bo'lmasa
--   tahrirlash / o'chirish — bemor ko'rinsa va rolda shu ruxsat bo'lsa
--   (saytda faqat bemorni o'chirish va K/T raqamini almashtirishda ishlatiladi)

-- holat_dinamikasi
DROP POLICY IF EXISTS hd_select ON public.holat_dinamikasi;
DROP POLICY IF EXISTS hd_insert ON public.holat_dinamikasi;
DROP POLICY IF EXISTS hd_delete ON public.holat_dinamikasi;
CREATE POLICY holat_dinamikasi_select_v2 ON public.holat_dinamikasi FOR SELECT TO authenticated
  USING (public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY holat_dinamikasi_insert_v2 ON public.holat_dinamikasi FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.auth_role()) <> 'rahbar' AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY holat_dinamikasi_update_v2 ON public.holat_dinamikasi FOR UPDATE TO authenticated
  USING ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi))
  WITH CHECK ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY holat_dinamikasi_delete_v2 ON public.holat_dinamikasi FOR DELETE TO authenticated
  USING ((SELECT public.rol_ruxsat('ochirish')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
REVOKE ALL ON public.holat_dinamikasi FROM anon;

-- navbatchi_jurnal
DROP POLICY IF EXISTS nj_select ON public.navbatchi_jurnal;
DROP POLICY IF EXISTS nj_insert ON public.navbatchi_jurnal;
DROP POLICY IF EXISTS nj_delete ON public.navbatchi_jurnal;
CREATE POLICY navbatchi_jurnal_select_v2 ON public.navbatchi_jurnal FOR SELECT TO authenticated
  USING (public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY navbatchi_jurnal_insert_v2 ON public.navbatchi_jurnal FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.auth_role()) <> 'rahbar' AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY navbatchi_jurnal_update_v2 ON public.navbatchi_jurnal FOR UPDATE TO authenticated
  USING ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi))
  WITH CHECK ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY navbatchi_jurnal_delete_v2 ON public.navbatchi_jurnal FOR DELETE TO authenticated
  USING ((SELECT public.rol_ruxsat('ochirish')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
REVOKE ALL ON public.navbatchi_jurnal FROM anon;

-- kuzatuv
DROP POLICY IF EXISTS kuzatuv_select ON public.kuzatuv;
DROP POLICY IF EXISTS kuzatuv_insert ON public.kuzatuv;
DROP POLICY IF EXISTS kuzatuv_update ON public.kuzatuv;
CREATE POLICY kuzatuv_select_v2 ON public.kuzatuv FOR SELECT TO authenticated
  USING (public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY kuzatuv_insert_v2 ON public.kuzatuv FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.auth_role()) <> 'rahbar' AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY kuzatuv_update_v2 ON public.kuzatuv FOR UPDATE TO authenticated
  USING ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi))
  WITH CHECK ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY kuzatuv_delete_v2 ON public.kuzatuv FOR DELETE TO authenticated
  USING ((SELECT public.rol_ruxsat('ochirish')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
REVOKE ALL ON public.kuzatuv FROM anon;

-- holat_baxolash
DROP POLICY IF EXISTS holat_select ON public.holat_baxolash;
DROP POLICY IF EXISTS holat_insert ON public.holat_baxolash;
DROP POLICY IF EXISTS holat_update ON public.holat_baxolash;
CREATE POLICY holat_baxolash_select_v2 ON public.holat_baxolash FOR SELECT TO authenticated
  USING (public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY holat_baxolash_insert_v2 ON public.holat_baxolash FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.auth_role()) <> 'rahbar' AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY holat_baxolash_update_v2 ON public.holat_baxolash FOR UPDATE TO authenticated
  USING ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi))
  WITH CHECK ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY holat_baxolash_delete_v2 ON public.holat_baxolash FOR DELETE TO authenticated
  USING ((SELECT public.rol_ruxsat('ochirish')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
REVOKE ALL ON public.holat_baxolash FROM anon;

-- davolash
DROP POLICY IF EXISTS dav_select ON public.davolash;
DROP POLICY IF EXISTS dav_insert ON public.davolash;
DROP POLICY IF EXISTS dav_update ON public.davolash;
CREATE POLICY davolash_select_v2 ON public.davolash FOR SELECT TO authenticated
  USING (public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY davolash_insert_v2 ON public.davolash FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.auth_role()) <> 'rahbar' AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY davolash_update_v2 ON public.davolash FOR UPDATE TO authenticated
  USING ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi))
  WITH CHECK ((SELECT public.rol_ruxsat('tahrirlash')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
CREATE POLICY davolash_delete_v2 ON public.davolash FOR DELETE TO authenticated
  USING ((SELECT public.rol_ruxsat('ochirish')) AND public.dinamika_bemor_korinadi(qabul_id, kt_no, registr_turi));
REVOKE ALL ON public.davolash FROM anon;
