import { tx } from '../../utils/tx'
import { useDialog } from '../../hooks/useDialog'
import { friendlyError } from '../../utils/errors'
import { useState, useRef, useEffect } from 'react'
import { PhotoIcon, XMarkIcon, BuildingLibraryIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth.jsx'
import { supabase } from '../../lib/supabase'
import { getMyMemberships } from '../../lib/myMemberships'
import { uploadPostImage } from '../../utils/storage'
import Avatar from '../shared/Avatar'
import LoadingSpinner from '../shared/LoadingSpinner'
import { toast } from '../shared/Toast'
import { askForPush } from '../../lib/pushAsk'
import { PICK_MAX_BYTES } from '../../utils/imageResize'
import SacredIcon from '../shared/SacredIcon'

const MAX_CHARS = 5000 // about 850 words: room for a reflection or homily (DB limit, migration 092)
const WARN_CHARS = 4800

// ── Destination selector sheet ─────────────────────────────
function DestinationSheet({ isOpen, onClose, options, selected, onSelect }) {
  const { t } = useTranslation('feed')
  const panelRef = useDialog(isOpen, onClose)
  if (!isOpen) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('post.destination_label')}
        className="relative bg-white rounded-t-2xl md:rounded-xl w-full md:max-w-sm shadow-xl outline-none safe-bottom">
        <div className="flex justify-center pt-3 pb-1 md:hidden">
          <div className="w-10 h-1 rounded-full bg-gray-300" />
        </div>
        <div className="p-4">
          <p className="text-sm font-semibold text-navy mb-3">{t('post.destination_label')}</p>
          {options.map((opt) => (
            <button
              key={opt.value}
              onClick={() => { onSelect(opt); onClose() }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-lightbg min-h-[52px] transition-colors"
            >
              <div className="w-9 h-9 bg-navy rounded-lg flex items-center justify-center flex-shrink-0">
                {opt.type === 'parish'
                  ? <BuildingLibraryIcon className="w-5 h-5 text-white" />
                  : <UserGroupIcon className="w-5 h-5 text-white" />}
              </div>
              <span className="text-sm font-medium text-navy text-left flex-1">{opt.label}</span>
              {selected?.value === opt.value && (
                <span className="text-gold font-bold text-lg">✓</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Compose modal ──────────────────────────────────────────
// What you were writing is kept on this device until it's posted, so a Back
// tap or a tap outside doesn't lose it
function readDraft(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {} } catch { return {} }
}
function writeDraft(key, draft) {
  try {
    if (draft.content.trim()) localStorage.setItem(key, JSON.stringify(draft))
    else localStorage.removeItem(key)
  } catch { /* storage blocked */ }
}

function ComposeModal({ isOpen, onClose, onPost, destinations, defaultDestination, orgId = null, place }) {
  const { t } = useTranslation('feed')
  const { user, profile, refreshProfile } = useAuth()
  const isSuspended = !!profile?.suspended_at
  // Community guidelines, accepted once before a first parish post (106).
  // Clergy and platform admins aren't asked.
  const [showGuidelines, setShowGuidelines] = useState(false)
  const [acceptingGuidelines, setAcceptingGuidelines] = useState(false)

  const [content, setContent] = useState('')
  const [image, setImage] = useState(null)        // File
  const [imagePreview, setImagePreview] = useState(null) // Object URL
  const [isPrayerRequest, setIsPrayerRequest] = useState(false)
  const [destination, setDestination] = useState(defaultDestination ?? null)
  const [destSheetOpen, setDestSheetOpen] = useState(false)
  const [posting, setPosting] = useState(false)

  const fileInputRef = useRef(null)
  const textareaRef = useRef(null)

  // Reset when modal opens (only then: the destinations can finish loading
  // after it opens, and that used to wipe what had been typed)
  const draftKey = `infold-draft:${user?.id}:${place}`
  useEffect(() => {
    if (isOpen) {
      const draft = readDraft(draftKey)
      setContent(draft.content ?? '')
      setImage(null)
      setImagePreview(null)
      setIsPrayerRequest(!!draft.isPrayerRequest)
      setTimeout(() => textareaRef.current?.focus(), 100)
    }
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isOpen) setDestination(defaultDestination ?? null)
  }, [isOpen, defaultDestination])

  // Auto-grow textarea
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [content])

  // Revoke image preview URL to avoid memory leaks
  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview)
    }
  }, [imagePreview])

  function handleImageSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowed.includes(file.type)) {
      toast.error(t('post.image_type'))
      return
    }
    // Photos are shrunk before upload; GIFs go up as-is so must fit 5 MB
    if (file.size > (file.type === 'image/gif' ? 5 * 1024 * 1024 : PICK_MAX_BYTES)) {
      toast.error(t('post.image_size'))
      return
    }
    setImage(file)
    setImagePreview(URL.createObjectURL(file))
  }

  function removeImage() {
    setImage(null)
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImagePreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const needsGuidelines = destination?.type === 'parish' && !orgId
    && !profile?.community_guidelines_accepted_at
    && !profile?.is_verified_clergy && !profile?.is_admin

  async function acceptGuidelines() {
    setAcceptingGuidelines(true)
    const { error } = await supabase.rpc('accept_community_guidelines')
    setAcceptingGuidelines(false)
    if (error) { toast.error(t('common:status.error', { ns: 'common' })); return }
    setShowGuidelines(false)
    await refreshProfile?.()
    handlePost(true)
  }

  async function handlePost(guidelinesJustAccepted = false) {
    const trimmed = content.trim()
    if (!trimmed && !image) return
    if (isSuspended) {
      toast.error(t('post.suspended'))
      return
    }
    if (needsGuidelines && guidelinesJustAccepted !== true) {
      setShowGuidelines(true)
      return
    }
    setPosting(true)

    let imageUrl = null
    if (image) {
      toast.info(t('post.uploading'))
      const { url, error: uploadError } = await uploadPostImage(user.id, image)
      if (uploadError) {
        toast.error(uploadError)
        setPosting(false)
        return
      }
      imageUrl = url
    }

    const parishId = destination?.type === 'parish' ? destination.parishId : null
    const groupId = destination?.type === 'group' ? destination.groupId : null

    const { data, error } = await supabase
      .from('posts')
      .insert({
        author_id: user.id,
        parish_id: parishId,
        group_id: groupId,
        org_id: orgId ?? null,
        content: trimmed,
        image_url: imageUrl,
        is_prayer_request: isPrayerRequest,
      })
      .select(`
        *,
        author:profiles!author_id(
          id, full_name, avatar_url,
          is_verified_clergy
        ),
        parish:parishes!parish_id(id, name, city, state),
        group:groups!group_id(id, name),
        likes(user_id),
        comments(id)
      `)
      .single()

    setPosting(false)

    if (error) {
      toast.error(friendlyError(error, t('common:status.error', { ns: 'common' })))
      return
    }

    // Update last_active_at
    supabase.from('profiles').update({ last_active_at: new Date().toISOString() }).eq('id', user.id).then(() => {})

    // Fire-and-forget: notify group admins of new post
    if (groupId && data?.id) {
      ;(async () => {
        const { data: admins } = await supabase
          .from('group_members')
          .select('user_id')
          .eq('group_id', groupId)
          .eq('role', 'admin')
          .neq('user_id', user.id)
        if (admins?.length) {
          await supabase.from('notifications').insert(
            admins.map(a => ({
              user_id: a.user_id,
              type: 'group_post',
              reference_id: data.id,
              message: destination?.groupName
                ? `${profile?.full_name || 'Someone'} posted in ${destination.groupName}`
                : `${profile?.full_name || 'Someone'} posted in your group`,
              actor_id: user.id,
              is_read: false,
            }))
          )
        }
      })()
    }

    // Parish announcements notify followers in the database (migration 068);
    // ordinary posts don't notify the whole parish (blocked by can_send_notification).

    writeDraft(draftKey, { content: '' })
    toast.success(t('post.success'))
    onPost?.(data)
    onClose()
    askForPush(isPrayerRequest ? 'prayer' : 'post')
  }

  // Escape, focus trap and focus return (the textarea's autoFocus is kept)
  const composerRef = useDialog(isOpen, onClose, { initialFocus: 'none' })

  if (!isOpen) return null

  const charCount = content.length
  const overLimit = charCount > MAX_CHARS

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-end md:items-center justify-center">
        <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />

        <div ref={composerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('post.create_title', 'Create post')}
          className="relative bg-white w-full md:max-w-lg md:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col max-h-[92vh] outline-none safe-bottom">
          {/* Drag handle (mobile) */}
          <div className="md:hidden flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 rounded-full bg-gray-300" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <button
              onClick={onClose}
              className="text-navy text-sm font-medium min-h-[44px] min-w-[44px] flex items-center"
            >
              {t('common:actions.cancel')}
            </button>
            <span className="text-base font-semibold text-navy">{t('post.create_title')}</span>
            <button
              onClick={() => handlePost()}
              disabled={(!content.trim() && !image) || posting || overLimit || isSuspended}
              className="bg-gold text-navy text-sm font-bold px-4 py-1.5 rounded-full min-h-[36px] disabled:opacity-40 flex items-center gap-1.5"
            >
              {posting && <LoadingSpinner size="sm" color="navy" />}
              {t('post.submit')}
            </button>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto px-4 pt-3 pb-2">
            {/* Destination selector */}
            <div className="mb-3">
              <span className="text-xs text-gray-500 mr-2">{t('post.destination_label')}:</span>
              <button
                onClick={() => setDestSheetOpen(true)}
                className="text-xs font-semibold text-navy bg-lightbg px-3 py-1.5 rounded-full hover:bg-gray-200 transition-colors"
              >
                {destination?.label ?? t('post.destination_public')}
              </button>
            </div>

            {/* Author row */}
            <div className="flex items-center gap-2 mb-3">
              <Avatar
                src={profile?.avatar_url}
                name={profile?.full_name || 'Me'}
                size="md"
                isVerifiedClergy={profile?.is_verified_clergy}
              />
              <span className="text-sm font-semibold text-navy">{profile?.full_name || tx('Parish Member')}</span>
            </div>

            {/* Text area */}
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => { setContent(e.target.value); writeDraft(draftKey, { content: e.target.value, isPrayerRequest }) }}
              aria-label={t('post.placeholder')}
              placeholder={t('post.placeholder')}
              className="w-full resize-none text-base text-navy placeholder-gray-400 outline-none min-h-[120px] leading-relaxed"
              style={{ height: 'auto' }}
            />

            {/* Image preview */}
            {imagePreview && (
              <div className="relative mt-2">
                <img src={imagePreview} alt="" className="w-full rounded-lg object-cover max-h-64" />
                <button
                  onClick={removeImage}
                  className="absolute top-2 right-2 bg-black/60 text-white rounded-full p-1"
                  aria-label={t('post.image_remove')}
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
                <p className="text-xs text-gray-500 mt-1 truncate">{image?.name}</p>
              </div>
            )}

            {/* Prayer request toggle */}
            <div className={`flex items-center justify-between mt-3 pt-3 border-t ${isPrayerRequest ? 'border-gold' : 'border-gray-100'}`}>
              <span className="text-sm text-gray-600 inline-flex items-center gap-1.5"><SacredIcon name="candle" className="w-4 h-4 text-gold" />{t('post.prayer_toggle')}</span>
              <button
                onClick={() => { setIsPrayerRequest(!isPrayerRequest); writeDraft(draftKey, { content, isPrayerRequest: !isPrayerRequest }) }}
                className={`relative w-11 h-6 rounded-full transition-colors ${isPrayerRequest ? 'bg-navy' : 'bg-gray-300'}`}
                role="switch"
                aria-checked={isPrayerRequest}
                aria-label={t('post.prayer_toggle')}
              >
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${isPrayerRequest ? 'translate-x-5' : 'translate-x-0'}`} />
              </button>
            </div>
          </div>

          {/* Bottom toolbar */}
          <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-500 hover:text-navy transition-colors"
              aria-label={t('post.image_add')}
            >
              <PhotoIcon className="w-6 h-6" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleImageSelect}
              className="hidden"
            />
            <span className={`text-xs font-medium ${overLimit ? 'text-red-500' : charCount >= WARN_CHARS ? 'text-amber-500' : 'text-gray-500'}`}>
              {charCount}/{MAX_CHARS}
            </span>
          </div>

          {showGuidelines && (
            <div className="absolute inset-0 z-10 bg-white md:rounded-2xl rounded-t-2xl flex flex-col safe-bottom" role="region" aria-label={t('guidelines.title', 'Community guidelines')}>
              <div className="flex-1 overflow-y-auto px-5 pt-5 pb-3">
                <h2 className="text-lg font-bold text-navy mb-1">{t('guidelines.title', 'Community guidelines')}</h2>
                <p className="text-sm text-gray-600 mb-4">{t('guidelines.intro', 'Before your first post: this is your parish family. Please help keep it a good place.')}</p>
                <ul className="space-y-3 text-sm text-gray-700">
                  <li>✓ {t('guidelines.kind', 'Be kind and charitable. Disagree without attacking anyone.')}</li>
                  <li>✓ {t('guidelines.topic', 'Keep it about faith and parish life. No selling, ads or political campaigning.')}</li>
                  <li>✓ {t('guidelines.privacy', "Respect privacy. Don't share someone's personal details or prayer needs without their permission.")}</li>
                  <li>✓ {t('guidelines.content', 'Nothing hateful, explicit or misleading.')}</li>
                  <li>✓ {t('guidelines.limit', 'Up to 3 community posts a day. Prayer requests are always open.')}</li>
                </ul>
                <p className="text-xs text-gray-500 mt-4">{t('guidelines.moderation', 'Your parish team can hide posts that break these guidelines.')}</p>
              </div>
              <div className="flex flex-col-reverse gap-1 px-5 pt-3 pb-3 border-t border-gray-100">
                <button onClick={() => setShowGuidelines(false)} className="w-full px-4 py-2 text-sm font-medium text-gray-600 hover:text-navy min-h-[44px]">
                  {t('common:actions.cancel', { ns: 'common' })}
                </button>
                <button onClick={acceptGuidelines} disabled={acceptingGuidelines}
                  className="w-full px-4 py-3 text-base font-bold text-navy bg-gold rounded-xl disabled:opacity-60 min-h-[52px] flex items-center justify-center gap-1.5">
                  {acceptingGuidelines && <LoadingSpinner size="sm" color="navy" />}
                  {t('guidelines.accept', 'I agree, post')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <DestinationSheet
        isOpen={destSheetOpen}
        onClose={() => setDestSheetOpen(false)}
        options={destinations}
        selected={destination}
        onSelect={setDestination}
      />
    </>
  )
}

// ── Compose trigger bar (shown at top of feed) ─────────────
export default function CreatePost({ onPost, groupId: contextGroupId = null, parishId: contextParishId = null, orgId: contextOrgId = null }) {
  const { t } = useTranslation('feed')
  const { user, profile } = useAuth()
  const [modalOpen, setModalOpen] = useState(false)
  const [destinations, setDestinations] = useState([])
  const [defaultDestination, setDefaultDestination] = useState(null)

  // Build destination options from user's parish + groups.
  // If a contextGroupId or contextParishId is provided (e.g. posting from a
  // group page or parish page), that context is pre-selected and pinned as default.
  useEffect(() => {
    if (!user) return
    async function loadDestinations() {
      const opts = []

      // On an organization page the post belongs to that organization only
      // (it used to also carry the home parish and show in that parish's feed)
      if (contextOrgId) {
        const { data: org } = await supabase.from('organizations').select('id, name').eq('id', contextOrgId).single()
        const only = { value: `org-${contextOrgId}`, type: 'org', label: org?.name ?? 'This organization' }
        setDestinations([only])
        setDefaultDestination(only)
        return
      }

      // Parish
      if (profile?.parish_id) {
        const { data: parish } = await supabase
          .from('parishes')
          .select('id, name')
          .eq('id', profile.parish_id)
          .single()
        if (parish) {
          opts.push({
            value: `parish-${parish.id}`,
            type: 'parish',
            label: `My Parish: ${parish.name}`,
            parishId: parish.id,
          })
        }
      }

      // Groups (from the shared membership lookup: no request of its own)
      const memberships = await getMyMemberships(user.id).then(m => m.groups.slice(0, 10)).catch(() => null)

      if (memberships) {
        memberships.forEach(({ groups: g }) => {
          if (g) {
            opts.push({
              value: `group-${g.id}`,
              type: 'group',
              label: `${g.name} group`,
              groupId: g.id,
              groupName: g.name,
            })
          }
        })
      }

      // The parish or group whose page this is, when it isn't already listed
      // (a followed parish that isn't your home parish, or a group past the
      // first 10). Otherwise the post silently went somewhere else.
      if (contextParishId && !opts.some(o => o.parishId === contextParishId)) {
        const { data: p } = await supabase.from('parishes').select('id, name').eq('id', contextParishId).single()
        if (p) opts.unshift({ value: `parish-${p.id}`, type: 'parish', label: p.name, parishId: p.id })
      }
      if (contextGroupId && !opts.some(o => o.groupId === contextGroupId)) {
        const { data: g } = await supabase.from('groups').select('id, name').eq('id', contextGroupId).single()
        if (g) opts.unshift({ value: `group-${g.id}`, type: 'group', label: `${g.name} group`, groupId: g.id, groupName: g.name })
      }

      if (opts.length === 0) {
        opts.push({ value: 'public', type: 'public', label: t('post.destination_public') })
      }

      setDestinations(opts)

      // Pin to context if provided, otherwise fall back to first option
      if (contextGroupId) {
        const match = opts.find(o => o.groupId === contextGroupId)
        setDefaultDestination(match ?? opts[0] ?? null)
      } else if (contextParishId) {
        const match = opts.find(o => o.parishId === contextParishId)
        setDefaultDestination(match ?? opts[0] ?? null)
      } else {
        setDefaultDestination(opts[0] ?? null)
      }
    }
    loadDestinations()
  }, [user, profile?.parish_id, contextGroupId, contextParishId, contextOrgId, t])

  function handlePost(rawPost) {
    if (!rawPost) return

    // Normalise the new post for the feed
    const likes = rawPost.likes ?? []
    const comments = rawPost.comments ?? []
    const normalised = {
      id: rawPost.id,
      content: rawPost.content,
      image_url: rawPost.image_url ?? null,
      is_prayer_request: rawPost.is_prayer_request ?? false,
      is_anonymous: rawPost.is_anonymous ?? false,
      is_removed: rawPost.is_removed ?? false,
      created_at: rawPost.created_at,
      author: rawPost.author ?? null,
      parish: rawPost.parish ?? null,
      group: rawPost.group ?? null,
      like_count: likes.length,
      comment_count: comments.length,
      is_liked_by_me: false,
    }
    onPost?.(normalised)
  }

  return (
    <>
      {/* Trigger bar */}
      <div data-tour="compose" className="bg-white border-b border-gray-100 md:rounded-xl md:border md:shadow-sm md:mb-2 px-4 py-3">
        <div className="flex items-center gap-3">
          <Avatar
            src={profile?.avatar_url}
            name={profile?.full_name || 'Me'}
            size="sm"
          />
          <button
            onClick={() => setModalOpen(true)}
            className="flex-1 min-w-0 bg-gray-100 rounded-full px-4 py-2 text-sm text-gray-500 text-left min-h-[40px] hover:bg-gray-200 transition-colors"
          >
            {t('post.placeholder')}
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-gold hover:text-gold/80 transition-colors"
            aria-label={t('post.image_add')}
          >
            <PhotoIcon className="w-6 h-6" />
          </button>
        </div>
      </div>

      <ComposeModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onPost={handlePost}
        destinations={destinations}
        defaultDestination={defaultDestination}
        orgId={contextOrgId}
        place={contextGroupId || contextOrgId || contextParishId || 'home'}
      />
    </>
  )
}
