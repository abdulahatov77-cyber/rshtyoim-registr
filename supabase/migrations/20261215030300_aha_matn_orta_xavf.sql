-- Savolnoma: 3–8 ball "past xavf" emas, "o'rta xavf" deb yoziladi (Telegram).
CREATE OR REPLACE FUNCTION public.aha_matn(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT CASE
    WHEN v IS NULL OR btrim(v) = '' THEN '—'
    WHEN v !~ '^-?[0-9]+$' THEN v
    WHEN v::int < 0 OR v::int > 18 THEN v
    WHEN v::int < 3 THEN v || ' (xavf mavjud emas)'
    WHEN v::int <= 8 THEN v || ' (o''rta xavf)'
    ELSE v || ' (yuqori xavf)'
  END
$f$;
