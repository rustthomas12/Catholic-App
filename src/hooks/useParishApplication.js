import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth.jsx'

/** The parish this person most recently applied for (migration 127), or null.
 *  undefined while loading. Dismissed ones are left out, so they can apply again. */
export function useParishApplication() {
  const { user } = useAuth()
  const [application, setApplication] = useState(undefined)
  const load = useCallback(() => {
    if (!user?.id) return
    supabase.from('parish_applications')
      .select('id, parish_name, city, state, contact_email, status, created_at, created_parish_id')
      .eq('applied_by', user.id).neq('status', 'dismissed')
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setApplication(data ?? null))
  }, [user?.id])
  useEffect(() => { load() }, [load])
  return { application, reload: load }
}
