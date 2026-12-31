-- 141: Confession Tracker dates move onto the person's device.
--
-- The app now keeps confession dates only on the phone (or in the browser)
-- and schedules its own reminder as a local notification, so inFold never
-- holds them. Here:
--   - the server's confession reminder stops (it read the dates);
--   - nobody can add or change rows any more;
--   - people can still read and delete their own old rows, which the app
--     does once: it copies them onto the device and deletes them here.
-- Apply after the app version that keeps dates on the device is out.
-- A later migration drops the table once the old rows are gone.

SELECT cron.unschedule('confession-reminders')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'confession-reminders');
DROP FUNCTION IF EXISTS send_confession_reminders();

DROP POLICY IF EXISTS "Users can insert own confession records" ON confession_tracker;
DROP POLICY IF EXISTS "Users can update own confession records" ON confession_tracker;
REVOKE INSERT, UPDATE ON confession_tracker FROM anon, authenticated;
