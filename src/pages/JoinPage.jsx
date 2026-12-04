import { tx } from '../utils/tx'
import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { BuildingOffice2Icon, CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { supabase } from '../lib/supabase'

// /join/:inviteCode — resolves the invite, shows the organization, and joins
// it when the person taps Join (it used to join the moment the link opened)

export default function JoinPage() {
  const { inviteCode } = useParams()
  const navigate = useNavigate()
  const { user, isAuthenticated } = useAuth()

  const [status, setStatus] = useState('loading') // loading | confirm | joining | success | error | already_member
  const [org, setOrg] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    document.title = 'Join Organization | inFold'
  }, [])

  useEffect(() => {
    if (!inviteCode) { setStatus('error'); setErrorMsg('Invalid invite link.'); return }

    // Validate the code server-side (codes aren't readable directly — migration 042)
    const MESSAGES = {
      not_found: 'This invite link is invalid or has expired.',
      expired:   'This invite link has expired.',
      used_up:   'This invite link has reached its maximum number of uses.',
    }
    let cancelled = false
    ;(async () => {
      const { data: info, error } = await supabase.rpc('lookup_org_invite', { p_code: inviteCode })
      if (cancelled) return
      if (error || info?.status !== 'ok') {
        try { localStorage.removeItem('infold-pending-invite') } catch {}
        setStatus('error')
        setErrorMsg(MESSAGES[info?.status] || MESSAGES.not_found)
        return
      }
      setOrg(info.org)

      // If not logged in, store invite code and redirect to login (which
      // shows whose invite it is)
      if (!user) {
        try {
          localStorage.setItem('infold-pending-invite', inviteCode.toUpperCase())
          localStorage.setItem('infold-pending-invite-org', info.org?.name || '')
        } catch {}
        navigate(`/login?returnUrl=${encodeURIComponent(`/join/${inviteCode}`)}`, { replace: true })
        return
      }
      try { localStorage.removeItem('infold-pending-invite'); localStorage.removeItem('infold-pending-invite-org') } catch {}
      setStatus('confirm')
    })()
    return () => { cancelled = true }
  }, [inviteCode, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function join() {
    setStatus('joining')
    // Join + count the use atomically
    const { data: res, error: joinErr } = await supabase.rpc('redeem_org_invite', { p_code: inviteCode })
    if (res?.status === 'already_member') { setStatus('already_member'); return }
    if (joinErr || res?.status !== 'joined') {
      setStatus('error')
      setErrorMsg({ expired: 'This invite link has expired.', used_up: 'This invite link has reached its maximum number of uses.' }[res?.status]
        || 'Could not join organization. Please try again.')
      return
    }
    setStatus('success')
    setTimeout(() => navigate(`/organization/${res.org_id}`, { replace: true }), 2000)
  }

  return (
    <div className="min-h-screen bg-cream flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-8 text-center">

        {status === 'loading' && (
          <>
            <div className="w-16 h-16 bg-navy/5 rounded-2xl flex items-center justify-center mx-auto mb-4 animate-pulse">
              <BuildingOffice2Icon className="w-8 h-8 text-navy/30" />
            </div>
            <p className="font-bold text-navy text-lg mb-1">{tx('Checking invite…')}</p>
            <p className="text-gray-500 text-sm">{tx('Just a moment.')}</p>
          </>
        )}

        {(status === 'confirm' || status === 'joining') && org && (
          <>
            <div className="w-16 h-16 bg-navy/5 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <BuildingOffice2Icon className="w-8 h-8 text-navy" />
            </div>
            <p className="text-xs font-semibold text-gold uppercase tracking-widest mb-1">{tx("You're invited")}</p>
            <p className="font-bold text-navy text-lg mb-1">{org.name}</p>
            <p className="text-gray-500 text-sm mb-5">
              {tx("Join to see the organization's announcements and events, and to post with its members.")}
            </p>
            <button
              type="button"
              onClick={join}
              disabled={status === 'joining'}
              className="w-full bg-navy text-white text-sm font-bold px-5 min-h-[48px] rounded-xl hover:bg-navy/90 disabled:opacity-60"
            >
              {status === 'joining' ? 'Joining…' : `Join ${org.name}`}
            </button>
            <Link to="/" className="mt-3 inline-block text-sm text-gray-500 hover:text-navy min-h-[44px] leading-[44px]">
              {tx('Not now')}
            </Link>
          </>
        )}

        {status === 'success' && org && (
          <>
            <div className="w-16 h-16 bg-green-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <CheckCircleIcon className="w-9 h-9 text-green-500" />
            </div>
            <p className="font-bold text-navy text-lg mb-1">{tx('You joined!')}</p>
            <p className="text-gray-500 text-sm mb-4">
              {tx('Welcome to')}{' '}<span className="font-semibold text-navy">{org.name}</span>.
            </p>
            <p className="text-gray-500 text-xs">{tx('Redirecting you now…')}</p>
            <Link
              to={`/organization/${org.id}`}
              className="mt-4 inline-block text-sm font-semibold text-navy hover:underline"
            >
              {tx('Go to organization →')}
            </Link>
          </>
        )}

        {status === 'already_member' && org && (
          <>
            <div className="w-16 h-16 bg-navy/5 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <BuildingOffice2Icon className="w-8 h-8 text-navy" />
            </div>
            <p className="font-bold text-navy text-lg mb-1">{tx('Already a member')}</p>
            <p className="text-gray-500 text-sm mb-4">
              {tx('You are already a member of')}{' '}<span className="font-semibold text-navy">{org.name}</span>.
            </p>
            <Link
              to={`/organization/${org.id}`}
              className="inline-block bg-navy text-white text-sm font-bold px-5 py-2.5 rounded-xl hover:bg-navy/90 transition-colors"
            >
              {tx('Go to organization')}
            </Link>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <XCircleIcon className="w-9 h-9 text-red-400" />
            </div>
            <p className="font-bold text-navy text-lg mb-1">{tx('Invite not valid')}</p>
            <p className="text-gray-500 text-sm mb-4">{errorMsg}</p>
            <Link
              to="/organizations"
              className="inline-block text-sm font-semibold text-navy hover:underline"
            >
              {tx('Browse organizations')}
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
