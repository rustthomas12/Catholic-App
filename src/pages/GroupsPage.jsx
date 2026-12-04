import { tx } from '../utils/tx'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import TopBar from '../components/shared/TopBar'
import { MagnifyingGlassIcon, XMarkIcon, PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { useTranslation } from 'react-i18next'
import { useGroupMemberships, useGroupSearch, useSuggestedGroups, useGroupJoin } from '../hooks/useGroups'
import GroupCard from '../components/groups/GroupCard'
import Modal from '../components/shared/Modal'

const CATEGORIES = [
  { value: null,          label: 'filter_all' },
  { value: 'parish',      label: 'category_parish' },
  { value: 'young_adults',label: 'category_young_adults' },
  { value: 'mens',        label: 'category_mens' },
  { value: 'womens',      label: 'category_womens' },
  { value: 'families',    label: 'category_families' },
  { value: 'rcia',        label: 'category_rcia' },
  { value: 'diocese',     label: 'category_diocese' },
  { value: 'interest',    label: 'category_interest' },
  { value: 'vocation',    label: 'category_vocation' },
  { value: 'other',       label: 'category_other' },
]

function GroupCardSkeleton() {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4 mb-3 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="w-12 h-12 bg-gray-200 rounded-xl flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-40 bg-gray-200 rounded" />
          <div className="h-3 w-24 bg-gray-100 rounded" />
          <div className="h-3 w-full bg-gray-100 rounded" />
        </div>
      </div>
    </div>
  )
}

export default function GroupsPage() {
  const { t } = useTranslation('groups')
  const navigate = useNavigate()

  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState(null)
  const [leaveTarget, setLeaveTarget] = useState(null)
  // Joins/leaves made here; the search list isn't refetched, so its member
  // counts are adjusted locally to match the other cards
  const [countDelta, setCountDelta] = useState({})
  const bumpCount = (groupId, by) =>
    setCountDelta(prev => ({ ...prev, [groupId]: (prev[groupId] ?? 0) + by }))
  const withCount = (g) => countDelta[g.id]
    ? { ...g, member_count: Math.max(0, (g.member_count ?? 0) + countDelta[g.id]) }
    : g

  const { memberships, memberGroupIds, adminGroupIds, refresh } = useGroupMemberships()
  const { suggested, loading: suggestedLoading } = useSuggestedGroups()
  const { groups, loading: searchLoading } = useGroupSearch(searchQuery, activeCategory)
  const { joinGroup, leaveGroup, requestToJoin, hasRequested } = useGroupJoin()

  useEffect(() => { document.title = `${t('title')} | inFold` }, [t])

  const isSearching = searchQuery.trim().length > 0 || activeCategory !== null

  async function handleJoin(group) {
    await joinGroup(group.id, () => { refresh(); bumpCount(group.id, 1) })
  }

  async function handleLeave(group) {
    setLeaveTarget(group)
  }

  async function confirmLeave() {
    if (!leaveTarget) return
    const leftId = leaveTarget.id
    await leaveGroup(leftId, adminGroupIds, () => {
      refresh()
      bumpCount(leftId, -1)
      setLeaveTarget(null)
    })
    setLeaveTarget(null)
  }

  async function handleRequest(group) {
    await requestToJoin(group.id, group.name)
  }

  function groupActions(group) {
    return {
      isMember: memberGroupIds.has(group.id),
      isAdmin: adminGroupIds.has(group.id),
      hasRequested: hasRequested(group.id),
      onJoin: () => handleJoin(group),
      onLeave: () => handleLeave(group),
      onRequest: () => handleRequest(group),
    }
  }

  return (
    <div className="min-h-screen bg-cream md:pl-60 pb-24">

      {/* ── Header ── */}
      <TopBar variant="navy" title={t('title')} actions={
        <button
          onClick={() => navigate('/groups/new')}
          className="flex items-center gap-1.5 bg-gold text-navy text-sm font-bold px-3 min-h-[40px] rounded-xl mr-1"
        >
          <PlusIcon className="w-4 h-4" />
          {t('create')}
        </button>
      } />
      <div className="bg-navy px-4 pb-5">
        <p className="text-gray-500 text-sm px-2">{t('subtitle')}</p>

        {/* Search */}
        <div className="relative mt-4">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={t('search_placeholder')}
            className="w-full bg-white pl-9 pr-9 py-2.5 rounded-xl text-sm text-navy placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gold"
          />
          {searchQuery && (
            <button aria-label={tx('Clear search')}
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-600"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* ── Category filter ── */}
      <div className="flex gap-2 overflow-x-auto py-2.5 px-4 mt-1" style={{ scrollbarWidth: 'none' }}>
        {CATEGORIES.map(({ value, label }) => (
          <button
            key={String(value)}
            onClick={() => setActiveCategory(value)}
            aria-pressed={activeCategory === value}
            className={`tap-target flex-shrink-0 text-sm font-semibold px-3.5 min-h-[36px] rounded-full transition-colors ${
              activeCategory === value
                ? 'bg-gold text-navy'
                : 'bg-white text-gray-500 border border-gray-200 hover:border-navy'
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      <div className="px-4 pt-4 space-y-6">

        {/* ── My Groups ── */}
        {!isSearching && memberships.length > 0 && (
          <section>
            <p className="text-xs font-bold text-gold uppercase tracking-widest mb-3">{t('my_groups')}</p>
            <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
              {memberships.map(({ group }) => (
                <GroupCard
                  key={group.id}
                  group={group}
                  compact
                  {...groupActions(group)}
                />
              ))}
            </div>
          </section>
        )}

        {/* ── Suggested ── */}
        {!isSearching && (
          <section>
            <p className="text-xs font-bold text-gold uppercase tracking-widest mb-3">{t('suggested')}</p>
            {suggestedLoading ? (
              <>{[1,2,3].map(i => <GroupCardSkeleton key={i} />)}</>
            ) : (
              suggested
                .filter(g => !memberGroupIds.has(g.id))
                .slice(0, 4)
                .map(group => (
                  <GroupCard key={group.id} group={withCount(group)} {...groupActions(group)} />
                ))
            )}
          </section>
        )}

        {/* ── All / Search results ── */}
        <section>
          <p className="text-xs font-bold text-gold uppercase tracking-widest mb-3">
            {isSearching ? t('search_results') : t('all')}
          </p>

          {searchLoading ? (
            <>{[1,2,3].map(i => <GroupCardSkeleton key={i} />)}</>
          ) : groups.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-100 p-8 text-center">
              <UserGroupIcon className="w-10 h-10 text-gray-200 mx-auto mb-3" />
              <p className="font-semibold text-navy text-sm">{t('empty')}</p>
              <p className="text-gray-500 text-xs mt-1 max-w-xs mx-auto">
                {isSearching
                  ? t('empty_search', 'No groups in your parishes or organizations match that search.')
                  : t('empty_start', 'There are no groups in your parishes yet. Start one: a Bible study, a rosary group, a young adults group…')}
              </p>
              {!isSearching && (
                <button
                  onClick={() => navigate('/groups/new')}
                  className="mt-4 inline-flex items-center gap-1.5 bg-navy text-white text-sm font-semibold rounded-xl px-4 min-h-[44px]"
                >
                  <PlusIcon className="w-4 h-4" />
                  {t('start_first_group', 'Start the first group')}
                </button>
              )}
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="mt-3 text-sm text-navy font-semibold hover:underline"
                >
                  {tx('Clear search')}
                </button>
              )}
            </div>
          ) : (
            groups.map(group => (
              <GroupCard key={group.id} group={withCount(group)} {...groupActions(group)} />
            ))
          )}
        </section>
      </div>

      {/* ── Leave confirmation modal ── */}
      <Modal
        isOpen={!!leaveTarget}
        onClose={() => setLeaveTarget(null)}
        title={t('leave')}
        size="sm"
      >
        <p className="text-sm text-gray-600 mb-5">
          {t('leave_confirm', { name: leaveTarget?.name })}
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => setLeaveTarget(null)}
            className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50"
          >
            {tx('Cancel')}
          </button>
          <button
            onClick={confirmLeave}
            className="flex-1 py-2.5 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-600"
          >
            {t('leave')}
          </button>
        </div>
      </Modal>
    </div>
  )
}
