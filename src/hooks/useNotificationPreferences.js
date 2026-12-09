import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth.jsx'

const DEFAULTS = {
  likes:                    true,
  comments:                 true,
  group_invites:            true,
  group_requests:           true,
  parish_message:           true,
  parish_weekly:            true,
  parish_posts:             true,
  community_posts:          true,
  prayer_responses:         true,
  confession_reminder:      true,
  direct_messages:          true,
  event_reminders:          true,
  post_flagged:             true,
  new_parish_member:        true,
  group_posts:              true,
  new_group_member:         true,
  chapter_requests:         true,
  new_org_member:           true,
  morning_offering_reminder: true,
  daily_readings_reminder:  true,
  reminder_interval_days:   30,
  // Local times in `timezone` (migration 082); the app keeps the zone current
  morning_offering_time:    '06:00:00',
  daily_readings_time:      '12:00:00',
  confession_reminder_time: '10:00:00',
  timezone:                 'America/New_York',
}

const LINKED_COLUMNS = {
  group_requests: ['group_invites'],
}

export function useNotificationPreferences() {
  const { user } = useAuth()
  const [preferences, setPreferences] = useState(DEFAULTS)
  const [loading, setLoading] = useState(true)

  // ── Fetch ────────────────────────────────────────────────
  useEffect(() => {
    if (!user) { setLoading(false); return }

    supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          console.error('Failed to load notification preferences:', error.message)
        }
        // No row yet: use defaults
        if (data) setPreferences({ ...DEFAULTS, ...data })
        setLoading(false)
      })
  }, [user])

  // ── Update a single column ────────────────────────────────
  // `previous` is what to restore if saving fails (switches: the opposite)
  const updatePreference = useCallback(async (column, value, previous = !value) => {
    if (!user) return

    // One switch can drive several columns (e.g. "Group Activity" covers
    // requests, approvals and invites) — keep them in step
    const changes = Object.fromEntries([column, ...(LINKED_COLUMNS[column] ?? [])].map(c => [c, value]))

    // Optimistic update
    setPreferences(prev => ({ ...prev, ...changes }))

    const { error } = await supabase
      .from('notification_preferences')
      .upsert(
        { user_id: user.id, ...changes, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )

    if (error) {
      // Revert on failure
      setPreferences(prev => ({ ...prev, ...Object.fromEntries(Object.keys(changes).map(c => [c, previous])) }))
      console.error('Failed to update notification preference:', error.message)
    }
  }, [user])

  // ── Turn off all ──────────────────────────────────────────
  const turnOffAll = useCallback(async () => {
    if (!user) return

    const allOff = {
      likes:                    false,
      comments:                 false,
      group_invites:            false,
      group_requests:           false,
      parish_message:           false,
      parish_weekly:            false,
      parish_posts:             false,
      community_posts:          false,
      prayer_responses:         false,
      confession_reminder:      false,
      direct_messages:          false,
      event_reminders:          false,
      post_flagged:             false,
      new_parish_member:        false,
      group_posts:              false,
      new_group_member:         false,
      chapter_requests:         false,
      new_org_member:           false,
      morning_offering_reminder: false,
      daily_readings_reminder:  false,
    }

    // Optimistic update
    setPreferences(prev => ({ ...prev, ...allOff }))

    const { error } = await supabase
      .from('notification_preferences')
      .upsert(
        { user_id: user.id, ...allOff, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )

    if (error) {
      // Revert
      setPreferences(prev => ({ ...prev, ...DEFAULTS }))
      console.error('Failed to turn off all notifications:', error.message)
    }
  }, [user])

  // ── Turn on all ───────────────────────────────────────────
  const turnOnAll = useCallback(async () => {
    if (!user) return
    const allOn = Object.fromEntries(Object.keys(DEFAULTS).filter(k => typeof DEFAULTS[k] === 'boolean').map(k => [k, true]))
    const previous = preferences
    setPreferences(prev => ({ ...prev, ...allOn }))
    const { error } = await supabase
      .from('notification_preferences')
      .upsert({ user_id: user.id, ...allOn, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) {
      setPreferences(previous)
      console.error('Failed to turn on all notifications:', error.message)
    }
  }, [user, preferences])

  return { preferences, loading, updatePreference, turnOffAll, turnOnAll }
}
