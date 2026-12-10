import { useEffect, useMemo, useState } from 'react'
import { getMyMemberships, onMembershipsChanged } from '../lib/myMemberships'
import { useAuth } from './useAuth.jsx'
import { useFollowedParishes } from './useParish.js'
import { useAdminAccess } from './useAdminAccess'

// Every parish you follow or run, and every organization you belong to —
// for the Home card and the My Communities page.
//   parishes: [{ id, name, city, state, isHome, isAdmin }]   home parish first
//   orgs:     [{ id, name, city, state, org_type, isAdmin }]
//
// The last list is remembered on the device, so Home and /communities show it
// at once (it takes three requests to build) and refresh it quietly.
const CACHE_PREFIX = 'infold-communities:'

function readSaved(userId) {
  if (!userId) return null
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_PREFIX + userId))
    return Array.isArray(saved?.parishes) && Array.isArray(saved?.orgs) ? saved : null
  } catch { return null }
}

export function useMyCommunities() {
  const { user, profile } = useAuth()
  const userId = user?.id
  const { parishes: followed, loading: followedLoading } = useFollowedParishes()
  const { parishAdminRecords, loading: adminLoading } = useAdminAccess()
  const [orgs, setOrgs] = useState([])
  const [orgsLoading, setOrgsLoading] = useState(true)

  useEffect(() => {
    if (!userId) { setOrgs([]); setOrgsLoading(false); return }
    let cancelled = false
    // The shared membership lookup already has the organizations (one fewer
    // request at startup); refreshed when you join or leave one
    const load = () => getMyMemberships(userId)
      .then((m) => {
        if (cancelled) return
        setOrgs(m.orgs
          .filter(r => r.organizations)
          .map(r => ({ ...r.organizations, isAdmin: r.role === 'admin' }))
          .sort((a, b) => a.name.localeCompare(b.name)))
      })
      .catch(() => { /* offline: keep what's shown (or the saved list) */ })
      .finally(() => { if (!cancelled) setOrgsLoading(false) })
    load()
    const off = onMembershipsChanged(load)
    return () => { cancelled = true; off() }
  }, [userId])

  const parishes = useMemo(() => {
    const homeId = profile?.parish_id
    const adminIds = new Set(parishAdminRecords.map(r => r.parish_id))
    const byId = new Map()
    for (const p of followed) byId.set(p.id, p)
    // Parishes you run but don't follow still belong on the list
    for (const r of parishAdminRecords) {
      if (!byId.has(r.parish_id) && r.parishes) byId.set(r.parish_id, { id: r.parish_id, ...r.parishes })
    }
    return [...byId.values()]
      .map(p => ({ id: p.id, name: p.name, city: p.city, state: p.state, avatar_url: p.avatar_url ?? null,
                   isHome: p.id === homeId, isAdmin: adminIds.has(p.id) }))
      .sort((a, b) => (b.isHome - a.isHome) || a.name.localeCompare(b.name))
  }, [followed, parishAdminRecords, profile?.parish_id])

  const loading = followedLoading || adminLoading || orgsLoading
  const saved = useMemo(() => readSaved(userId), [userId])

  useEffect(() => {
    if (loading || !userId) return
    try { localStorage.setItem(CACHE_PREFIX + userId, JSON.stringify({ parishes, orgs })) } catch { /* storage full or blocked */ }
  }, [loading, userId, parishes, orgs])

  if (loading && saved) return { parishes: saved.parishes, orgs: saved.orgs, loading: false }
  return { parishes, orgs, loading }
}
