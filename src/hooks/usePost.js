import { useState, useEffect, useRef, useCallback } from 'react'
import { postImagePath } from '../utils/storage'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth.jsx'
import { createNotification } from '../lib/notifications'
import { watchPost, isHiddenRow } from '../lib/postLive'

const COMMENT_SELECT = `
  *,
  author:profiles!author_id(
    id, full_name, avatar_url, is_verified_clergy
  )
`

/**
 * usePost — powers individual post actions (like, comment, delete, report).
 *
 * @param {string} postId
 * @param {object} initialPost  — normalised post object from useFeed
 */
export function usePost(postId, initialPost) {
  const { user, profile } = useAuth()

  const [post, setPost] = useState(initialPost)
  const [comments, setComments] = useState([])
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentsExpanded, setCommentsExpanded] = useState(false)
  // Deleted or removed elsewhere (by its author or a moderator) while on screen
  const [gone, setGone] = useState(false)

  const commentsFetchedRef = useRef(false)
  const commentChannelRef = useRef(null)

  // Keep local post in sync if the parent feed updates the prop
  useEffect(() => {
    setPost(initialPost)
  }, [initialPost])

  // ── Live counts / edits / removal ──────────────────────────
  // like_count and comment_count are kept on the row by DB triggers, so the
  // row's UPDATE carries the real totals; is_liked_by_me isn't on the row and
  // stays as it is locally.
  useEffect(() => {
    return watchPost(postId, (row) => {
      if (isHiddenRow(row)) { setGone(true); return }
      setPost((p) => ({
        ...p,
        like_count:    row.like_count    ?? p.like_count,
        comment_count: row.comment_count ?? p.comment_count,
        content:       row.content       ?? p.content,
        image_url:     row.image_url !== undefined ? row.image_url : p.image_url,
        featured_at:   row.featured_at !== undefined ? row.featured_at : p.featured_at,
      }))
    })
  }, [postId])

  // ── Clean up comment subscription on unmount ───────────────
  useEffect(() => {
    return () => {
      if (commentChannelRef.current) {
        supabase.removeChannel(commentChannelRef.current)
        commentChannelRef.current = null
      }
    }
  }, [])

  // ── Fetch comments ─────────────────────────────────────────
  const fetchComments = useCallback(async () => {
    setCommentsLoading(true)
    const { data, error } = await supabase
      .from('comments')
      .select(COMMENT_SELECT)
      .eq('post_id', postId)
      .eq('is_removed', false)
      .order('created_at', { ascending: true })

    if (!error && data) {
      setComments(data)
      commentsFetchedRef.current = true
    }
    setCommentsLoading(false)
  }, [postId])

  // ── Subscribe to real-time comments ───────────────────────
  const subscribeToComments = useCallback(() => {
    if (commentChannelRef.current) return // already subscribed

    const channel = supabase
      .channel(`comments-${postId}_${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments', filter: `post_id=eq.${postId}` },
        async (payload) => {
          const { data } = await supabase
            .from('comments')
            .select(COMMENT_SELECT)
            .eq('id', payload.new.id)
            .single()

          if (!data) return

          setComments((prev) => {
            if (prev.some((c) => c.id === data.id)) return prev
            // Our own comment still waiting for its insert response
            if (prev.some((c) => c.pending && c.author_id === data.author_id && c.content === data.content)) return prev
            return [...prev, data]
          })
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'comments', filter: `post_id=eq.${postId}` },
        (payload) => {
          if (payload.new?.is_removed) {
            setComments((prev) => prev.filter((c) => c.id !== payload.new.id))
          }
        }
      )
      .subscribe()

    commentChannelRef.current = channel
  }, [postId])

  // ── toggleComments ─────────────────────────────────────────
  const toggleComments = useCallback(async () => {
    const expanding = !commentsExpanded
    setCommentsExpanded(expanding)

    if (expanding && !commentsFetchedRef.current) {
      await fetchComments()
      subscribeToComments()
    } else if (expanding) {
      subscribeToComments()
    }
  }, [commentsExpanded, fetchComments, subscribeToComments])

  // ── toggleLike ─────────────────────────────────────────────
  // posts.like_count / comment_count are kept by DB triggers (migration 038)
  const toggleLike = useCallback(async () => {
    if (!user) return
    if (profile?.suspended_at) return

    const wasLiked = post.is_liked_by_me
    const newCount = wasLiked ? post.like_count - 1 : post.like_count + 1

    // Optimistic update
    setPost((p) => ({
      ...p,
      is_liked_by_me: !wasLiked,
      like_count: newCount,
    }))

    let supabaseError = null

    if (wasLiked) {
      const { error } = await supabase
        .from('likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', user.id)
      supabaseError = error
    } else {
      const { error } = await supabase
        .from('likes')
        .insert({ post_id: postId, user_id: user.id })
      supabaseError = error
    }

    if (supabaseError) {
      // Revert on failure
      setPost((p) => ({
        ...p,
        is_liked_by_me: wasLiked,
        like_count: post.like_count,
      }))
      return { error: supabaseError.message }
    }

    // Notify post author (not self)
    if (!wasLiked && post.author?.id && post.author.id !== user.id) {
      const actorName = profile?.full_name || user.user_metadata?.full_name || 'Someone'
      createNotification({
        userId: post.author.id,
        type: 'like',
        referenceId: postId,
        message: post.is_prayer_request
          ? `${actorName} is praying for your intention`
          : `${actorName} liked your post`,
        actorId: user.id,
      })
    }

    return { error: null }
  }, [user, profile?.full_name, profile?.suspended_at, post, postId])

  // ── addComment ─────────────────────────────────────────────
  const addComment = useCallback(
    async (content) => {
      if (!user) return { error: 'Not authenticated' }
      if (profile?.suspended_at) return { error: 'Your account is under review. Contact us if you have questions.' }
      const trimmed = content?.trim()
      if (!trimmed) return { error: 'Comment cannot be empty' }

      const countBefore = post.comment_count

      // Show it straight away; the saved row replaces it when it comes back
      const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`
      setComments((prev) => [...prev, {
        id: tempId,
        post_id: postId,
        author_id: user.id,
        content: trimmed,
        created_at: new Date().toISOString(),
        is_removed: false,
        pending: true,
        author: {
          id: user.id,
          full_name: profile?.full_name ?? null,
          avatar_url: profile?.avatar_url ?? null,
          is_verified_clergy: profile?.is_verified_clergy ?? false,
        },
      }])
      setPost((p) => ({ ...p, comment_count: Math.max(p.comment_count, countBefore + 1) }))

      const { data, error } = await supabase
        .from('comments')
        .insert({
          post_id: postId,
          author_id: user.id,
          content: trimmed,
        })
        .select(COMMENT_SELECT)
        .single()

      if (error) {
        setComments((prev) => prev.filter((c) => c.id !== tempId))
        setPost((p) => ({ ...p, comment_count: p.comment_count === countBefore + 1 ? countBefore : p.comment_count }))
        return { error: error.message, userFacing: error.code === 'P0001' }
      }

      // The realtime INSERT/UPDATE can land before this response does, so
      // neither the list nor the count may assume they haven't seen it yet
      setComments((prev) => {
        if (prev.some((c) => c.id === data.id)) return prev.filter((c) => c.id !== tempId)
        return prev.map((c) => (c.id === tempId ? data : c))
      })

      // Update last_active_at
      supabase
        .from('profiles')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', user.id)
        .then(() => {})

      // Notify post author (not self)
      if (post.author?.id && post.author.id !== user.id) {
        const actorName = profile?.full_name || user.user_metadata?.full_name || 'Someone'
        const preview = trimmed.slice(0, 50)
        createNotification({
          userId: post.author.id,
          type: 'comment',
          referenceId: postId,
          message: `${actorName} commented on your post: ${preview}`,
          actorId: user.id,
        })
      }

      return { error: null }
    },
    [user, profile?.full_name, profile?.avatar_url, profile?.is_verified_clergy, profile?.suspended_at, postId, post]
  )

  // ── deleteComment ──────────────────────────────────────────
  const deleteComment = useCallback(
    async (commentId) => {
      if (!user) return { error: 'Not authenticated' }

      const countBefore = post.comment_count
      const { error } = await supabase
        .from('comments')
        .update({ is_removed: true })
        .eq('id', commentId)
        .eq('author_id', user.id) // security: own only

      if (error) return { error: error.message }

      setComments((prev) => prev.filter((c) => c.id !== commentId))
      setPost((p) => ({ ...p, comment_count: Math.max(0, Math.min(p.comment_count, countBefore - 1)) }))

      return { error: null }
    },
    [user, postId, post]
  )

  // ── Moderation (parish moderators, migration 099) ──────────
  // Hiding sets is_removed through a SECURITY DEFINER function; other open
  // feeds drop the post or comment live through Realtime.
  const moderatePost = useCallback(async () => {
    const { error } = await supabase.rpc('moderate_post', { p_post_id: postId, p_action: 'hide' })
    if (error) return { error: error.code === '42501' ? error.message : 'Could not hide the post' }
    setGone(true)
    return { error: null }
  }, [postId])

  const moderateComment = useCallback(async (commentId) => {
    const { error } = await supabase.rpc('moderate_comment', { p_comment_id: commentId, p_action: 'hide' })
    if (error) return { error: error.code === '42501' ? error.message : 'Could not hide the comment' }
    setComments((prev) => prev.filter((c) => c.id !== commentId))
    setPost((p) => ({ ...p, comment_count: Math.max(0, p.comment_count - 1) }))
    return { error: null }
  }, [])

  // ── featurePost (parish team, migration 101) ───────────────
  const featurePost = useCallback(async (on) => {
    const { error } = await supabase.rpc('feature_post', { p_post_id: postId, p_on: on })
    if (error) return { error: ['42501', 'P0001'].includes(error.code) ? error.message : 'Could not update the post' }
    setPost((p) => ({ ...p, featured_at: on ? new Date().toISOString() : null }))
    return { error: null }
  }, [postId])

  // ── deletePost ─────────────────────────────────────────────
  const deletePost = useCallback(async () => {
    if (!user) return { error: 'Not authenticated' }

    const { data: deleted, error } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('author_id', user.id) // security: own only
      .select('image_url')

    if (error) return { error: error.message }
    // Remove the photo too, so it isn't left in storage (best effort)
    const path = postImagePath(deleted?.[0]?.image_url)
    if (path) supabase.storage.from('posts').remove([path]).catch(() => {})
    return { error: null }
  }, [user, postId])

  // ── editPost ───────────────────────────────────────────────
  const editPost = useCallback(async (content) => {
    if (!user) return { error: 'Not authenticated' }
    const trimmed = content.trim()
    if (!trimmed) return { error: 'Post cannot be empty' }

    const { data, error } = await supabase
      .from('posts')
      .update({ content: trimmed, updated_at: new Date().toISOString() })
      .eq('id', postId)
      .eq('author_id', user.id) // security: own only
      .select('id, edited_at')

    // code lets the caller show the word filter's own message (P0001)
    if (error) return { error: error.message, code: error.code }
    if (!data?.length) return { error: 'Post not found' }
    setPost((p) => ({ ...p, content: trimmed, edited_at: data[0].edited_at ?? new Date().toISOString() }))
    return { error: null }
  }, [user, postId])

  // ── reportPost ─────────────────────────────────────────────
  const reportPost = useCallback(
    async (reason, notes) => {
      if (!user) return { error: 'Not authenticated' }

      const { error } = await supabase.from('post_flags').upsert({
        post_id: postId,
        user_id: user.id,
        reason,
        notes: notes || null,
      }, { onConflict: 'post_id,user_id', ignoreDuplicates: true })

      if (error) return { error: error.message }

      // Fire-and-forget: notify all platform admins
      ;(async () => {
        const { data: admins } = await supabase
          .from('profiles')
          .select('id')
          .eq('is_admin', true)
          .neq('id', user.id)
        if (admins?.length) {
          await supabase.from('notifications').insert(
            admins.map(a => ({
              user_id: a.id,
              type: 'post_flagged',
              reference_id: postId,
              message: `A post was reported: ${reason}`,
              actor_id: user.id,
              is_read: false,
            }))
          )
        }
      })()

      return { error: null }
    },
    [user, postId]
  )

  return {
    post,
    gone,
    comments,
    commentsLoading,
    commentsExpanded,
    toggleLike,
    toggleComments,
    addComment,
    deleteComment,
    deletePost,
    editPost,
    reportPost,
    moderatePost,
    moderateComment,
    featurePost,
  }
}
