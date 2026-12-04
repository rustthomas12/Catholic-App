import { tx } from '../utils/tx'
import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import TopBar from '../components/shared/TopBar'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth.jsx'
import { POST_SELECT, normalisePost, onlyMyLike } from '../hooks/useFeed'
import PostCard from '../components/feed/PostCard'
import { PostCardSkeleton } from '../components/shared/skeletons'

// Single post — the target of shared post links (/post/:id)
export default function PostPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [post, setPost] = useState(null)
  const [status, setStatus] = useState('loading') // loading | ready | missing

  useEffect(() => { document.title = 'Post | inFold' }, [])

  useEffect(() => {
    let cancelled = false
    onlyMyLike(supabase.from('posts').select(POST_SELECT), user?.id)
      .eq('id', id)
      .is('deleted_at', null)
      .eq('is_removed', false)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return
        if (data) {
          setPost(normalisePost(data, user?.id))
          setStatus('ready')
        } else {
          setStatus('missing')
        }
      })
    return () => { cancelled = true }
  }, [id, user?.id])

  return (
    <div className="min-h-screen bg-cream md:pl-60">
      <div className="max-w-2xl mx-auto pb-24">
        <TopBar title={tx('Post')} back />

        <div className="pt-3">
          {status === 'loading' && <PostCardSkeleton />}
          {status === 'ready' && (
            <PostCard post={post} openComments onDelete={() => navigate('/', { replace: true })} />
          )}
          {status === 'missing' && (
            <div className="mx-4 mt-6 bg-white rounded-xl border border-gray-100 shadow-sm p-6 text-center">
              <p className="text-navy font-semibold mb-1">{tx("This post isn't available")}</p>
              <p className="text-sm text-gray-500 mb-4">
                {tx("It may have been deleted, or it was shared in a group you're not part of.")}
              </p>
              <Link to="/" className="text-sm font-semibold text-navy underline">{tx('Go to your feed')}</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
