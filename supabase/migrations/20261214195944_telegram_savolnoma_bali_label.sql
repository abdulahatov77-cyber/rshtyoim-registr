-- Telegram xabarida "AHA bali" / "AHA" yozuvi "Savolnoma bali" ga almashtirildi.
-- (notify_telegram_new_patient funksiyasi matnidagi ikki satr; mantiq o'zgarmagan.)
DO $$ DECLARE d text; BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p WHERE p.proname = 'notify_telegram_new_patient';
  d := replace(d, '<b>AHA bali:</b>', '<b>Savolnoma bali:</b>');
  d := replace(d, '<b>AHA:</b>', '<b>Savolnoma bali:</b>');
  EXECUTE d;
END $$;
