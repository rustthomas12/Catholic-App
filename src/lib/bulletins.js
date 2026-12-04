import { tx } from '../utils/tx'
import { supabase } from './supabase'

// Weekly bulletin PDFs (migration 118): files in the public 'bulletins'
// bucket at <parish_id>/<timestamp>.pdf, listed in parish_bulletins.

export const BULLETIN_MAX_BYTES = 15 * 1024 * 1024

export function bulletinUrl(filePath) {
  return supabase.storage.from('bulletins').getPublicUrl(filePath).data.publicUrl
}

export async function listBulletins(parishId, limit = 12) {
  const { data, error } = await supabase.from('parish_bulletins')
    .select('id, title, file_path, published_on, created_at')
    .eq('parish_id', parishId)
    .order('published_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)
  return { bulletins: data ?? [], error }
}

/** Uploads the PDF and records it. Returns { bulletin, error } (error is a message). */
export async function uploadBulletin({ parishId, userId, file, title, publishedOn }) {
  if (!file || file.type !== 'application/pdf') return { error: tx('Please choose a PDF file.') }
  if (file.size > BULLETIN_MAX_BYTES) return { error: tx('The PDF must be smaller than 15 MB.') }
  const path = `${parishId}/${Date.now()}.pdf`
  const { error: upErr } = await supabase.storage.from('bulletins').upload(path, file, { contentType: 'application/pdf' })
  if (upErr) return { error: upErr.message }
  const { data, error } = await supabase.from('parish_bulletins')
    .insert({ parish_id: parishId, created_by: userId, file_path: path, title: title.trim(), published_on: publishedOn })
    .select('id, title, file_path, published_on, created_at')
    .single()
  if (error) {
    await supabase.storage.from('bulletins').remove([path]) // don't leave an orphan file
    return { error: error.message }
  }
  return { bulletin: data }
}

export async function deleteBulletin(bulletin) {
  const { data, error } = await supabase.from('parish_bulletins').delete().eq('id', bulletin.id).select('id')
  if (error || !data?.length) return { error: error?.message || tx('Could not delete the bulletin.') }
  await supabase.storage.from('bulletins').remove([bulletin.file_path])
  return { error: null }
}
