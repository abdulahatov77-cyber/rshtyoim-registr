-- Bot to'xtasa ogohlantirish: har 5 daqiqada insult-bot-kuzatuv funksiyasini chaqirish.
-- Sarlavhadagi kalit — saytning ochiq anon kaliti (js/config.js dagi bilan bir xil), maxfiy emas.
select cron.unschedule(jobid) from cron.job where jobname = 'insult-bot-kuzatuv';
select cron.schedule(
  'insult-bot-kuzatuv',
  '*/5 * * * *',
  $cron$
  select net.http_post(
    url     := 'https://udayvbywwnulbxrvxknm.supabase.co/functions/v1/insult-bot-kuzatuv',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVkYXl2Ynl3d251bGJ4cnZ4a25tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY2Njk0NTYsImV4cCI6MjA5MjI0NTQ1Nn0.9lgD_V2H2TRKgdtPD0BO1jmE71st45JsOtlCIhmtP8U'
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $cron$
);
