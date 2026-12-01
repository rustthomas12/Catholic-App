import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Whether a parish is "on inFold" (its own plan or trial, a sponsorship, a
// diocese plan, or a team that has claimed it: parishes_on_infold, migration
// 112). Cards all over the app ask about one parish each; the lookups are
// batched into one request per screen and cached for the session.

const known = new Map()      // parishId -> boolean
const listeners = new Set()
let queue = new Set()
let timer = null

async function flush() {
  timer = null
  const ids = [...queue].filter((id) => !known.has(id))
  queue = new Set()
  // The function reads at most 50 ids per call
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    const { data, error } = await supabase.rpc('parishes_on_infold', { p_ids: chunk })
    // On error say nothing rather than wrongly telling people their parish is missing
    if (error) continue
    const on = new Set(data ?? [])
    for (const id of chunk) known.set(id, on.has(id))
  }
  for (const cb of [...listeners]) cb()
}

function request(id) {
  if (!id || known.has(id)) return
  queue.add(id)
  if (!timer) timer = setTimeout(flush, 30)
}

/** true / false once known, undefined while loading (or if the lookup failed). */
export function useParishOnInfold(parishId) {
  const [, force] = useState(0)
  useEffect(() => {
    if (!parishId) return
    const cb = () => force((n) => n + 1)
    listeners.add(cb)
    request(parishId)
    return () => listeners.delete(cb)
  }, [parishId])
  return parishId ? known.get(parishId) : undefined
}

/** For tests and after a parish joins (e.g. a pastor just claimed it). */
export function forgetParishOnInfold(parishId) {
  if (parishId) known.delete(parishId)
  else known.clear()
}
