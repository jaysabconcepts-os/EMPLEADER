-- OPTIONAL REVIEW-ONLY SETUP. Install pg_cron using Supabase Database > Extensions first.
-- Run as the database owner AFTER 110 is reviewed, approved and applied.
-- No secrets, HTTP requests, email or push providers are required.
-- A named schedule updates the existing named job when rerun.
select cron.schedule(
 'empleader-unified-activities',
 '*/5 * * * *',
 'select public.em_run_activity_jobs();'
);
-- Inspect: select jobid,jobname,schedule,active from cron.job where jobname='empleader-unified-activities';
-- Monitor: select * from cron.job_run_details order by start_time desc limit 25;
-- Disable: select cron.unschedule('empleader-unified-activities');
