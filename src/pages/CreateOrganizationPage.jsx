import { tx } from '../utils/tx'
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import TopBar from '../components/shared/TopBar'
import { XMarkIcon, MagnifyingGlassIcon, BuildingOffice2Icon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { supabase } from '../lib/supabase'
import { toast } from '../components/shared/Toast'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import { checkEmail, checkUrl } from '../utils/validate'
import { canPurchaseInApp } from '../lib/platform'
import { invalidateMyMemberships } from '../lib/myMemberships'
import { useTranslation } from 'react-i18next'

const DESCRIPTION_MAX = 10000

const CATEGORIES = [
  'Apostolate', 'Charity', 'Education', 'Media', 'Men\'s Ministry',
  'Women\'s Ministry', 'Youth', 'Family', 'Pro-Life', 'Prayer',
  'Missions', 'Religious Order', 'Other',
]

export default function CreateOrganizationPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    name: '',
    category: '',
    description: '',
    city: '',
    state: '',
    website: '',
    email: '',
  })

  // Chapter request state
  // local | national (needs platform approval) | chapter (needs the national org's approval)
  const [kind, setKind] = useState('local')
  const isChapter = kind === 'chapter'
  const [parentSearch, setParentSearch] = useState('')
  const [parentResults, setParentResults] = useState([])
  const [parentSearching, setParentSearching] = useState(false)
  const [selectedParent, setSelectedParent] = useState(null)
  const [chapterMessage, setChapterMessage] = useState('')
  const searchTimeoutRef = useRef(null)

  useEffect(() => { document.title = 'New Organization | inFold' }, [])

  function handleChange(field, value) {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  // Search national orgs
  useEffect(() => {
    if (!isChapter || parentSearch.trim().length < 2) {
      setParentResults([])
      return
    }
    clearTimeout(searchTimeoutRef.current)
    searchTimeoutRef.current = setTimeout(async () => {
      setParentSearching(true)
      const { data } = await supabase
        .from('organizations')
        .select('id, name, city, state')
        .eq('org_type', 'national')
        .ilike('name', `%${parentSearch.trim()}%`)
        .limit(8)
      setParentResults(data || [])
      setParentSearching(false)
    }, 300)
    return () => clearTimeout(searchTimeoutRef.current)
  }, [parentSearch, isChapter])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim() || !form.category) {
      toast.error(t('common:createorg.name_and_category_are_required', 'Name and category are required.'))
      return
    }
    if (!user) return
    // Ticked "chapter" without choosing the national organization used to
    // create a standalone one without saying so
    if (isChapter && !selectedParent) {
      toast.error(t('common:createorg.choose_the_national_organization_this_chapter', 'Choose the national organization this chapter belongs to.'))
      return
    }
    const email = checkEmail(form.email)
    const website = checkUrl(form.website, 'website')
    if (email.error || website.error) { toast.error(email.error || website.error); return }
    setSaving(true)

    // Generate a slug from the name with a cryptographically random suffix
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(3)))
      .map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 5)
    const slug = form.name.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') +
      '-' + suffix

    const orgPayload = {
      name: form.name.trim(),
      slug,
      category: form.category,
      description: form.description.trim() || null,
      city: form.city.trim() || null,
      state: form.state.trim() || null,
      website: website.value,
      email: email.value,
      created_by: user.id,
      // Becomes national only once inFold approves it (migration 139)
      ...(kind === 'national' ? { national_requested_at: new Date().toISOString() } : {}),
    }

    // Chapters are linked to their national org only once its admins approve
    // the request below (approve_chapter_request, migration 035).

    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .insert(orgPayload)
      .select('id')
      .single()

    if (orgError) {
      toast.error(t('common:createorg.could_not_create_organization', 'Could not create organization.'))
      setSaving(false)
      return
    }

    // Add creator as admin member
    const { error: memberError } = await supabase
      .from('organization_members')
      .insert({ org_id: org.id, user_id: user.id, role: 'admin' })

    if (memberError) {
      toast.error(t('common:createorg.organization_created_but_could_not_add', 'Organization created but could not add you as admin.'))
    }
    invalidateMyMemberships() // the new org shows up in admin links right away

    // Chapter of a national org: always ask the national org's admins
    if (isChapter && selectedParent) {
      const { error: requestError } = await supabase.from('chapter_requests').insert({
        requesting_org_id: org.id,
        target_national_org_id: selectedParent.id,
        requested_by: user.id,
        message: chapterMessage.trim() || null,
        status: 'pending',
      })

      // National org admins are notified by a DB trigger (migration 036)

      if (requestError) toast.error(`Organization created, but the chapter request to ${selectedParent.name} could not be sent. Please contact info@getinfold.app and we'll link it.`)
      else toast.success(t('common:createorg.organization_created_your_chapter_request_has', 'Organization created! Your chapter request has been sent.'))
    } else if (kind === 'national') {
      toast.success(tx("Organization created! We'll review your request to be a national organization and let you know."))
    } else {
      toast.success(t('common:createorg.organization_created', 'Organization created!'))
    }

    navigate(`/org-admin/${org.id}`, { replace: true })
  }

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <TopBar title={t('common:createorg.new_organization', 'New Organization')} back="/organizations" />
      <div className="max-w-2xl mx-auto px-4 py-6 pb-24">

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-4">
            {/* Name */}
            <div>
              <label className="text-xs font-semibold text-gray-500 mb-1 block">
                {tx('Organization Name')}{' '}<span className="text-red-400">*</span>
              </label>
              <input
                value={form.name}
                onChange={e => handleChange('name', e.target.value)}
                placeholder={t('common:createorg.e_g_knights_of_columbus_council', 'e.g. Knights of Columbus Council 1234')}
                maxLength={120}
                required
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy"
              />
            </div>

            {/* Category */}
            <div>
              <label className="text-xs font-semibold text-gray-500 mb-1 block">
                {t('common:createorg.category', 'Category')} <span className="text-red-400">*</span>
              </label>
              <select aria-label={t('common:createorg.category', 'Category')}
                value={form.category}
                onChange={e => handleChange('category', e.target.value)}
                required
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy bg-white"
              >
                <option value="">{t('common:createorg.select_a_category', 'Select a category…')}</option>
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>{t(`organizations.cat.${c}`, c)}</option>
                ))}
              </select>
            </div>

            {/* Description */}
            <div>
              <label className="text-xs font-semibold text-gray-500 mb-1 block">{t('common:createorg.description', 'Description')}</label>
              <textarea
                value={form.description}
                onChange={e => handleChange('description', e.target.value)}
                placeholder={t('common:createorg.what_does_your_organization_do', 'What does your organization do?')}
                rows={6}
                maxLength={DESCRIPTION_MAX}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-y focus:outline-none focus:border-navy"
              />
              {form.description.length > DESCRIPTION_MAX - 1000 && (
                <p className="text-xs text-gray-500 text-right mt-1">{form.description.length.toLocaleString()} / {DESCRIPTION_MAX.toLocaleString()}</p>
              )}
            </div>

            {/* City + State */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">{t('common:createorg.city', 'City')}</label>
                <input
                  value={form.city}
                  onChange={e => handleChange('city', e.target.value)}
                  placeholder="Worcester"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">{t('common:createorg.state', 'State')}</label>
                <input
                  value={form.state}
                  onChange={e => handleChange('state', e.target.value)}
                  placeholder="MA"
                  maxLength={2}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy"
                />
              </div>
            </div>

            {/* Website */}
            <div>
              <label className="text-xs font-semibold text-gray-500 mb-1 block">{t('common:createorg.website', 'Website')}</label>
              <input
                value={form.website}
                onChange={e => handleChange('website', e.target.value)}
                placeholder="example.org"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy"
              />
            </div>

            {/* Email */}
            <div>
              <label className="text-xs font-semibold text-gray-500 mb-1 block">{t('common:createorg.contact_email', 'Contact Email')}</label>
              <input
                value={form.email}
                onChange={e => handleChange('email', e.target.value)}
                placeholder="info@example.org"
                type="email"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-navy"
              />
            </div>
          </div>

          {/* Kind: local, national (inFold approves) or a chapter (the national org approves) */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
            <p className="text-xs font-semibold text-gray-500 mb-2">{tx('Type of organization')}</p>
            <div role="radiogroup" aria-label={tx('Type of organization')} className="space-y-2">
              {[
                ['local', tx('Local organization'), tx('A group in one place, like a council, ministry or apostolate.')],
                ['national', tx('National organization'), tx('Has local chapters across the country. inFold reviews national organizations before they go live as national; until then it works as a local organization.')],
                ['chapter', t('common:createorg.this_is_a_chapter_of_a', 'This is a chapter of a national organization'), t('common:createorg.link_your_local_chapter_to_a', 'Link your local chapter to a national org presence')],
              ].map(([value, label, hint]) => (
                <button key={value} type="button" role="radio" aria-checked={kind === value}
                  onClick={() => { setKind(value); setSelectedParent(null); setParentSearch('') }}
                  className={`flex items-start gap-3 w-full text-left rounded-xl border px-3 py-2.5 transition-colors ${kind === value ? 'border-navy bg-lightbg' : 'border-gray-200 hover:border-navy/40'}`}>
                  <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${kind === value ? 'border-navy' : 'border-gray-300'}`}>
                    {kind === value && <span className="w-2 h-2 rounded-full bg-navy" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-navy">{label}</span>
                    <span className="block text-xs text-gray-500">{hint}</span>
                  </span>
                </button>
              ))}
            </div>

            {isChapter && (
              <div className="mt-4 space-y-3">
                {selectedParent ? (
                  <div className="flex items-center gap-2 bg-navy/5 rounded-xl px-3 py-2">
                    <BuildingOffice2Icon className="w-4 h-4 text-navy flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-navy truncate">{selectedParent.name}</p>
                      {(selectedParent.city || selectedParent.state) && (
                        <p className="text-xs text-gray-500">{[selectedParent.city, selectedParent.state].filter(Boolean).join(', ')}</p>
                      )}
                    </div>
                    <button aria-label={t('common:createorg.clear_selected_organization', 'Clear selected organization')}
                      type="button"
                      onClick={() => { setSelectedParent(null); setParentSearch('') }}
                      className="p-1 rounded-lg hover:bg-navy/10 text-gray-500 hover:text-navy transition-colors"
                    >
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2 gap-2 focus-within:border-navy">
                      <MagnifyingGlassIcon className="w-4 h-4 text-gray-500 flex-shrink-0" />
                      <input
                        value={parentSearch}
                        onChange={e => setParentSearch(e.target.value)}
                        placeholder={t('common:createorg.search_national_organizations', 'Search national organizations…')}
                        className="flex-1 text-sm focus:outline-none bg-transparent"
                      />
                      {parentSearching && <LoadingSpinner size="sm" color="gray" />}
                    </div>
                    {parentResults.length > 0 && (
                      <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden">
                        {parentResults.map(org => (
                          <button
                            key={org.id}
                            type="button"
                            onClick={() => { setSelectedParent(org); setParentSearch(''); setParentResults([]) }}
                            className="flex items-center gap-3 w-full px-3 py-2.5 hover:bg-navy/5 text-left transition-colors"
                          >
                            <BuildingOffice2Icon className="w-4 h-4 text-navy flex-shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-navy truncate">{org.name}</p>
                              {(org.city || org.state) && (
                                <p className="text-xs text-gray-500">{[org.city, org.state].filter(Boolean).join(', ')}</p>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                    {parentSearch.length >= 2 && !parentSearching && parentResults.length === 0 && (
                      <p className="text-xs text-gray-500 mt-1 px-1">{t('common:createorg.no_national_organizations_found', 'No national organizations found.')}</p>
                    )}
                  </div>
                )}

                {selectedParent && (
                  <div>
                    <label className="text-xs font-semibold text-gray-500 mb-1 block">{t('common:createorg.message_to_national_org_optional', 'Message to national org (optional)')}</label>
                    <textarea
                      value={chapterMessage}
                      onChange={e => setChapterMessage(e.target.value)}
                      placeholder={t('common:createorg.tell_them_about_your_chapter', 'Tell them about your chapter…')}
                      rows={2}
                      maxLength={300}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:border-navy"
                    />
                    <p className="text-xs text-gray-500 mt-1">{t('common:createorg.a_request_will_be_sent_to', "A request will be sent to the national org's admins for approval.")}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || !form.name.trim() || !form.category}
            className="w-full bg-gold text-navy font-bold py-3 rounded-xl hover:bg-gold/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            {saving && <LoadingSpinner size="sm" color="navy" />}
            {saving ? t('common:createorg.creating', 'Creating…') : t('common:createorg.create_organization', 'Create Organization')}
          </button>
          {canPurchaseInApp && (
            <p className="text-xs text-gray-500 text-center mt-3">
              {t('common:createorg.organization_dashboards_include_a_free_90', "Organization dashboards include a free 90-day trial. No card needed.")}
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
