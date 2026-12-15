-- Savolnoma bali: 0–18 chegarasi (faqat yangi/o'zgargan qiymat uchun; eski noto'g'ri qiymatlar bloklanmaydi)
-- va Telegram xabarida daraja: "10 (yuqori xavf)".
CREATE OR REPLACE FUNCTION public.aha_matn(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT CASE
    WHEN v IS NULL OR btrim(v) = '' THEN '—'
    WHEN v !~ '^-?[0-9]+$' THEN v
    WHEN v::int < 0 OR v::int > 18 THEN v
    WHEN v::int < 3 THEN v || ' (xavf mavjud emas)'
    WHEN v::int <= 8 THEN v || ' (past xavf)'
    ELSE v || ' (yuqori xavf)'
  END
$f$;

DO $$ DECLARE d text; BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p WHERE p.proname = 'notify_telegram_new_patient';
  d := replace(d, $a$coalesce(nullif(j->>'aha_bali', ''), '—')$a$, $b$public.aha_matn(j->>'aha_bali')$b$);
  EXECUTE d;
END $$;

CREATE OR REPLACE FUNCTION public.trg_aha_bali_chegara() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $f$
BEGIN
  IF NEW.aha_bali IS NOT NULL AND (NEW.aha_bali < 0 OR NEW.aha_bali > 18)
     AND (TG_OP = 'INSERT' OR NEW.aha_bali IS DISTINCT FROM OLD.aha_bali) THEN
    RAISE EXCEPTION 'Savolnoma bali 0 dan 18 gacha bo''lishi kerak (kiritilgan: %)', NEW.aha_bali USING ERRCODE = '22003';
  END IF;
  RETURN NEW;
END $f$;

CREATE TRIGGER trg_insult_aha_bali_chegara BEFORE INSERT OR UPDATE OF aha_bali ON public.insult_qabul FOR EACH ROW EXECUTE FUNCTION public.trg_aha_bali_chegara();
CREATE TRIGGER trg_infarkt_aha_bali_chegara BEFORE INSERT OR UPDATE OF aha_bali ON public.infarkt_qabul FOR EACH ROW EXECUTE FUNCTION public.trg_aha_bali_chegara();
