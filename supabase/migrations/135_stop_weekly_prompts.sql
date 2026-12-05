-- Weekly discussion prompts are retired (no parish had them on), and so are
-- parish moderators (none appointed): the parish team handles reports.
SELECT cron.unschedule('weekly-prompts') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'weekly-prompts');
UPDATE parish_prompts SET enabled = false WHERE enabled;
