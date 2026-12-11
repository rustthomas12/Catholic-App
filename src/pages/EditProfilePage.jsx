import { tx } from '../utils/tx'
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeftIcon, BuildingLibraryIcon, XMarkIcon, CameraIcon, CheckCircleIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../hooks/useAuth.jsx'
import { supabase } from '../lib/supabase'
import { uploadAvatar } from '../utils/storage'
import Avatar from '../components/shared/Avatar'
import { AVATAR_PRESETS, EMBLEMS, presetAvatarUrl } from '../lib/sacredEmblems'
import Button from '../components/shared/Button'
import Modal from '../components/shared/Modal'
import LoadingSpinner from '../components/shared/LoadingSpinner'
import { toast } from '../components/shared/Toast'
import { fuzzyIlike } from '../utils/search'
import useGoBack from '../hooks/useGoBack'
import { invalidateFollowedParishesCache } from '../hooks/useParish.js'
import { PICK_MAX_BYTES } from '../utils/imageResize'
import { useTranslation } from 'react-i18next'
import SacredIcon from '../components/shared/SacredIcon'

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/

const VOCATIONS = [
  { value: 'single', icon: 'cross', label: 'Single' },
  { value: 'married', icon: 'wedding', label: 'Married' },
  { value: 'religious', icon: 'rosary', label: 'Religious' },
  { value: 'ordained', icon: 'chalice', label: 'Ordained' },
]

export default function EditProfilePage() {
  const { t } = useTranslation()
  useEffect(() => { document.title = 'Edit Profile | inFold' }, [])
  const { profile, updateProfile, user } = useAuth()
  const navigate = useNavigate()
  const goBack = useGoBack('/settings')
  const fileRef = useRef(null)

  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [usernameStatus, setUsernameStatus] = useState(null) // null | 'checking' | 'available' | 'taken' | 'invalid'
  const [bio, setBio] = useState('')
  const [vocation, setVocation] = useState('')
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [avatarFile, setAvatarFile] = useState(null)
  const [parish, setParish] = useState(null)
  const [parishQuery, setParishQuery] = useState('')
  const [parishResults, setParishResults] = useState([])
  const [parishSearching, setParishSearching] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const parishDebounceRef = useRef(null)
  const usernameDebounceRef = useRef(null)
  const dropdownRef = useRef(null)

  const [saving, setSaving] = useState(false)
  const [showDiscardModal, setShowDiscardModal] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)

  // Revoke preview object URL to avoid memory leaks
  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview)
    }
  }, [avatarPreview])

  // Init from profile
  useEffect(() => {
    if (!profile) return
    setFullName(profile.full_name || '')
    setUsername(profile.username || '')
    setBio(profile.bio || '')
    setVocation(profile.vocation_state || '')
    setAvatarUrl(profile.avatar_url || null)

    if (profile.parish_id) {
      supabase.from('parishes').select('id, name, city, state, diocese')
        .eq('id', profile.parish_id).single()
        .then(({ data }) => { if (data) setParish(data) })
    }
  }, [profile])

  // Track changes
  useEffect(() => {
    if (!profile) return
    const changed =
      fullName !== (profile.full_name || '') ||
      username !== (profile.username || '') ||
      bio !== (profile.bio || '') ||
      vocation !== (profile.vocation_state || '') ||
      avatarFile !== null ||
      (avatarUrl || null) !== (profile.avatar_url || null) ||
      (parish?.id || null) !== (profile.parish_id || null)
    setHasChanges(changed)
  }, [fullName, username, bio, vocation, avatarFile, avatarUrl, parish, profile])

  // Username availability check
  useEffect(() => {
    const val = username.trim()
    const original = profile?.username || ''

    // No check needed if unchanged or empty
    if (val === original) { setUsernameStatus(null); return }
    if (val === '') { setUsernameStatus(null); return }

    if (!USERNAME_REGEX.test(val)) {
      setUsernameStatus('invalid')
      return
    }

    setUsernameStatus('checking')
    clearTimeout(usernameDebounceRef.current)
    usernameDebounceRef.current = setTimeout(async () => {
      const { count } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('username', val)
        .neq('id', user?.id)
      setUsernameStatus(count > 0 ? 'taken' : 'available')
    }, 400)

    return () => clearTimeout(usernameDebounceRef.current)
  }, [username, profile?.username, user?.id])

  // Parish search debounce
  useEffect(() => {
    if (!parishQuery || parishQuery.length < 2) {
      setParishResults([])
      setShowDropdown(false)
      return
    }
    clearTimeout(parishDebounceRef.current)
    parishDebounceRef.current = setTimeout(async () => {
      setParishSearching(true)
      const { data } = await supabase
        .from('parishes')
        .select('id, name, city, state, diocese')
        .or(`name.ilike.${fuzzyIlike(parishQuery)},city.ilike.${fuzzyIlike(parishQuery)},zip.eq.${parishQuery.replace(/[^0-9]/g, '') || '0'}`)
        .limit(8)
      setParishResults(data || [])
      setShowDropdown(true)
      setParishSearching(false)
    }, 400)
    return () => clearTimeout(parishDebounceRef.current)
  }, [parishQuery])

  function handleAvatarChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) {
      toast.error(t('common:editprofile.please_choose_a_jpeg_png_or', 'Please choose a JPEG, PNG, or WebP image'))
      return
    }
    if (file.size > PICK_MAX_BYTES) {
      toast.error(t('common:editprofile.image_is_too_large', 'Image is too large'))
      return
    }
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
  }

  async function handleSave() {
    if (!hasChanges) return
    if (!fullName.trim()) {
      toast.error(t('common:editprofile.name_is_required', 'Name is required.'))
      return
    }
    if (usernameStatus === 'taken') {
      toast.error(t('common:editprofile.that_username_is_already_taken', 'That username is already taken.'))
      return
    }
    if (usernameStatus === 'invalid') {
      toast.error(t('common:editprofile.username_must_be_3_20_characters', 'Username must be 3–20 characters: letters, numbers, or underscores.'))
      return
    }
    if (usernameStatus === 'checking') {
      toast.error(t('common:editprofile.still_checking_username_availability_please_wait', 'Still checking username availability, please wait.'))
      return
    }
    setSaving(true)
    try {
      let finalAvatarUrl = avatarUrl

      if (avatarFile) {
        const { url, error } = await uploadAvatar(user.id, avatarFile)
        if (error) { toast.error(error); setSaving(false); return }
        finalAvatarUrl = url
      }

      const { error } = await updateProfile({
        full_name: fullName.trim(),
        username: username.trim() || null,
        bio: bio.trim() || null,
        vocation_state: vocation || null,
        avatar_url: finalAvatarUrl,
        parish_id: parish?.id || null,
      })

      if (error) {
        toast.error(error)
      } else {
        // A home parish is also followed (as in onboarding and "Set as my
        // parish"); the feed shows posts from followed parishes only
        if (parish?.id && parish.id !== profile.parish_id) {
          await supabase.from('parish_follows').upsert(
            { parish_id: parish.id, user_id: user.id },
            { onConflict: 'parish_id,user_id', ignoreDuplicates: true }
          )
          invalidateFollowedParishesCache()
        }
        toast.success(t('common:editprofile.profile_saved', 'Profile saved'))
        setAvatarPreview(null)
        navigate(`/profile/${user.id}`, { replace: true })
      }
    } finally {
      setSaving(false)
    }
  }

  function handleBack() {
    if (hasChanges) {
      setShowDiscardModal(true)
    } else {
      goBack()
    }
  }

  if (!profile) return <LoadingSpinner fullPage />

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <div className="max-w-2xl mx-auto pb-24">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4 bg-white border-b border-gray-100 sticky sticky-top z-20">
          <button onClick={handleBack} className="flex items-center gap-1 text-navy min-h-[44px] px-1">
            <ArrowLeftIcon className="w-5 h-5" />
            <span className="text-sm font-medium">{t('common:editprofile.back', 'Back')}</span>
          </button>
          <h1 className="text-base font-bold text-navy">{t('common:editprofile.edit_profile', 'Edit Profile')}</h1>
          <button
            onClick={handleSave}
            disabled={!hasChanges || saving}
            className={`text-sm font-semibold min-h-[44px] px-2 transition-colors ${hasChanges ? 'text-navy' : 'text-gray-500'}`}>
            {saving ? t('common:editprofile.saving', 'Saving...') : t('common:editprofile.save', 'Save')}
          </button>
        </div>

        <div className="px-4 py-6 flex flex-col gap-6">

          {/* Avatar */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <Avatar
                src={avatarPreview || avatarUrl}
                name={fullName}
                size="lg"
              />
              <button aria-label={t('common:editprofile.change_photo', 'Change photo')}
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-8 h-8 bg-navy rounded-full flex items-center justify-center border-2 border-white">
                <CameraIcon className="w-4 h-4 text-white" />
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
              className="hidden" onChange={handleAvatarChange} />
            <button onClick={() => fileRef.current?.click()}
              className="text-sm text-navy font-medium hover:underline min-h-[44px]">
              {t('common:editprofile.change_photo', 'Change photo')}
            </button>
            {(avatarUrl || avatarPreview) && (
              <button onClick={() => { setAvatarUrl(null); setAvatarPreview(null); setAvatarFile(null) }}
                className="text-sm text-red-500 hover:underline">
                {t('common:editprofile.remove_photo', 'Remove photo')}
              </button>
            )}
          </div>

          {/* Built-in profile pictures (src/lib/sacredEmblems.js) for anyone
              who would rather not upload a photo */}
          <div>
            <p className="text-sm font-semibold text-navy mb-2">{t('common:editprofile.choose_design', 'Or choose a design')}</p>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
              {AVATAR_PRESETS.map(p => {
                const url = presetAvatarUrl(p.id)
                const on = !avatarPreview && avatarUrl === url
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={EMBLEMS[p.emblem].label}
                    aria-pressed={on}
                    title={EMBLEMS[p.emblem].label}
                    onClick={() => { setAvatarUrl(url); setAvatarPreview(null); setAvatarFile(null) }}
                    className={`aspect-square rounded-full overflow-hidden transition-shadow ${on ? 'ring-2 ring-gold ring-offset-2' : 'hover:ring-2 hover:ring-gray-200 hover:ring-offset-1'}`}
                  >
                    <img src={url} alt="" className="w-full h-full" loading="lazy" />
                  </button>
                )
              })}
            </div>
          </div>

          {/* Full name */}
          <div>
            <label className="block text-sm font-semibold text-navy mb-1">
              {t('common:editprofile.full_name', 'Full name')} <span className="text-red-500">*</span>
            </label>
            <input aria-label={t('common:editprofile.full_name', 'Full name')}
              value={fullName}
              onChange={e => setFullName(e.target.value.slice(0, 50))}
              maxLength={50}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-navy focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold"
            />
            <p className="text-xs text-gray-500 text-right mt-0.5">{fullName.length}/50</p>
          </div>

          {/* Username */}
          <div>
            <label className="block text-sm font-semibold text-navy mb-1">{t('common:editprofile.username', 'Username')}</label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-gray-500 font-medium select-none">@</span>
              <input
                value={username}
                onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))}
                maxLength={20}
                placeholder={tx('yourname')}
                className={`w-full rounded-lg border bg-white pl-7 pr-10 py-2.5 text-navy placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold ${
                  usernameStatus === 'taken' || usernameStatus === 'invalid'
                    ? 'border-red-400'
                    : usernameStatus === 'available'
                    ? 'border-green-400'
                    : 'border-gray-300'
                }`}
              />
              <div className="absolute right-3">
                {usernameStatus === 'checking' && <LoadingSpinner size="sm" />}
                {usernameStatus === 'available' && <CheckCircleIcon className="w-5 h-5 text-green-500" />}
                {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                  <ExclamationCircleIcon className="w-5 h-5 text-red-500" />
                )}
              </div>
            </div>
            <p className={`text-xs mt-0.5 ${
              usernameStatus === 'taken' ? 'text-red-500' :
              usernameStatus === 'invalid' ? 'text-red-500' :
              usernameStatus === 'available' ? 'text-green-600' :
              'text-gray-500'
            }`}>
              {usernameStatus === 'taken' && tx('This username is already taken.')}
              {usernameStatus === 'invalid' && tx('Must be 3–20 characters: letters, numbers, or underscores.')}
              {usernameStatus === 'available' && 'Available!'}
              {!usernameStatus && t('common:editprofile.letters_numbers_and_underscores_only_3', 'Letters, numbers, and underscores only. 3–20 characters.')}
            </p>
          </div>

          {/* Bio */}
          <div>
            <label className="block text-sm font-semibold text-navy mb-1">{t('common:editprofile.bio', 'Bio')}</label>
            <textarea
              value={bio}
              onChange={e => setBio(e.target.value.slice(0, 160))}
              rows={3}
              maxLength={160}
              placeholder={t('common:editprofile.tell_your_parish_community_about_yourself', 'Tell your parish community about yourself...')}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-navy placeholder-gray-400 resize-none focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold"
            />
            <p className="text-xs text-gray-500 text-right mt-0.5">{bio.length}/160</p>
          </div>

          {/* Parish */}
          <div ref={dropdownRef} className="relative">
            <label className="block text-sm font-semibold text-navy mb-1">{t('common:editprofile.parish', 'Parish')}</label>
            {parish ? (
              <div className="flex items-center gap-3 bg-lightbg border border-gray-200 rounded-lg px-3 py-2.5">
                <BuildingLibraryIcon className="w-5 h-5 text-navy flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-navy truncate">{parish.name}</p>
                  <p className="text-xs text-gray-500">{[parish.city, parish.state].filter(Boolean).join(', ')}</p>
                </div>
                <button aria-label={t('common:editprofile.clear_parish', 'Clear parish')} type="button" onClick={() => { setParish(null); setParishQuery('') }}
                  className="text-gray-500 hover:text-navy p-1">
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <BuildingLibraryIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 pointer-events-none" />
                  <input
                    type="text"
                    value={parishQuery}
                    onChange={e => setParishQuery(e.target.value)}
                    onFocus={() => parishResults.length > 0 && setShowDropdown(true)}
                    placeholder={t('common:editprofile.search_by_name_or_zip_code', 'Search by name or zip code...')}
                    className="w-full rounded-lg border border-gray-300 bg-white pl-10 pr-3 py-2.5 text-navy placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold text-sm"
                  />
                  {parishSearching && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <LoadingSpinner size="sm" />
                    </div>
                  )}
                </div>
                {showDropdown && parishResults.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-52 overflow-y-auto">
                    {parishResults.map(p => (
                      <button key={p.id} type="button"
                        className="w-full text-left px-3 py-2.5 hover:bg-lightbg border-b border-gray-50 last:border-0 text-sm"
                        onClick={() => { setParish(p); setParishQuery(''); setShowDropdown(false) }}>
                        <p className="font-semibold text-navy">{p.name}</p>
                        <p className="text-xs text-gray-500">{p.city}, {p.state}</p>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Vocation */}
          <div>
            <label className="block text-sm font-semibold text-navy mb-2">{t('common:editprofile.vocation', 'Vocation')}</label>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
              {VOCATIONS.map(v => (
                <button key={v.value} type="button"
                  onClick={() => setVocation(vocation === v.value ? '' : v.value)}
                  className={`flex items-center gap-2 py-3 px-3 rounded-xl border-2 text-sm font-medium transition-all min-h-[52px] ${
                    vocation === v.value ? 'border-navy bg-navy text-white' : 'border-gray-200 bg-white text-navy hover:border-navy'
                  }`}>
                  <SacredIcon name={v.icon} className="w-5 h-5 text-gold" />
                  <span>{t(`auth:signup.vocation_${v.value}`, v.label)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Save button (bottom) */}
          <Button onClick={handleSave} loading={saving} disabled={!hasChanges} fullWidth className="min-h-[52px] mt-2">
            {t('common:editprofile.save_changes', 'Save changes')}
          </Button>
        </div>
      </div>

      {/* Discard changes modal */}
      <Modal isOpen={showDiscardModal} onClose={() => setShowDiscardModal(false)} title={t('common:editprofile.discard_changes', 'Discard changes?')}>
        <p className="text-gray-500 text-sm mb-5">{t('common:editprofile.your_changes_have_not_been_saved', 'Your changes have not been saved.')}</p>
        <div className="flex flex-col gap-2">
          <Button variant="danger" fullWidth onClick={goBack}>{t('common:editprofile.discard', 'Discard')}</Button>
          <Button variant="secondary" fullWidth onClick={() => setShowDiscardModal(false)}>{t('common:editprofile.keep_editing', 'Keep editing')}</Button>
        </div>
      </Modal>
    </div>
  )
}
