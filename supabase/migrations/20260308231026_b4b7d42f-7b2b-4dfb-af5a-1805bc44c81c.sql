SELECT cron.schedule(
  'scheduled-cleanup-every-5-min',
  '*/5 * * * *',
  $$
  SELECT
    net.http_post(
        url:='https://kkbuaqoehzmucybqoocd.supabase.co/functions/v1/scheduled-cleanup',
        headers:='{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtrYnVhcW9laHptdWN5YnFvb2NkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc2Mzg2NTksImV4cCI6MjA4MzIxNDY1OX0.47o2TeAr-hyDaZ0_iOyaZVHPRNAkBpTVBQ939UcTmRM"}'::jsonb,
        body:='{}'::jsonb
    ) as request_id;
  $$
);