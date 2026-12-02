import { useEffect, useState } from 'react'
import { useAuth } from './useAuth.jsx'
import { getMyMemberships, onMembershipsChanged } from '../lib/myMemberships'

/**
 * Whether the signed-in person has anywhere to post: a home or followed
 * parish, a group or an organization. null while loading.
 * (Without one, "Create a post" used to bounce them to a Home with no
 * composer and back again.)
 */
export function useCanPost() {
  const { user, profile } = useAuth()
  const [result, setResult] = useState({ userId: null, canPost: null })
  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    const check = () => getMyMemberships(user.id).then((m) => {
      if (!cancelled) setResult({ userId: user.id, canPost: !!(profile?.parish_id || m.parishFollows.length || m.groups.length || m.orgs.length) })
    }).catch(() => { if (!cancelled) setResult({ userId: user.id, canPost: true }) }) // unknown: don't block posting
    check()
    const off = onMembershipsChanged(check)
    return () => { cancelled = true; off() }
  }, [user?.id, profile?.parish_id])
  // A result for another (or no) user doesn't count
  return user?.id && result.userId === user.id ? result.canPost : null
}
