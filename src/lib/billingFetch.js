import { tx } from '../utils/tx'
import { apiUrl } from './platform'
import { authJsonHeaders } from './supabase'
import { reportError } from './errorReporting'

/**
 * POST to one of our Stripe API routes and return the Stripe URL to open.
 * Throws an Error with a message fit to show the person; every failure is
 * also reported (client_errors) so a "nothing happened" can be traced.
 * Gives up after 20 s instead of spinning forever on a dead connection.
 */
export async function billingFetch(path, body) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  try {
    const res = await fetch(apiUrl(path), {
      method: 'POST',
      headers: await authJsonHeaders(),
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (res.status === 401) throw new Error(tx('Your session has expired. Please sign out and sign in again, then try once more.'))
    if (!res.ok || !data.url) throw new Error(data.error || `Stripe couldn't be opened (error ${res.status}). Please try again.`)
    return data.url
  } catch (err) {
    const message = err?.name === 'AbortError'
      ? tx("Stripe didn't answer in time. Check your connection and try again.")
      : err?.message || tx('Something went wrong. Please try again.')
    reportError('error', new Error(`Billing: ${path}: ${message}`))
    throw new Error(message)
  } finally {
    clearTimeout(timer)
  }
}
